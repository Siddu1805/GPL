-- =============================================================================
-- GPL — GIBBARS PREMIER LEAGUE
-- Migration 005: Stage 3 Live Auction Hardening, Authoritative Timer & Increments
-- =============================================================================

-- Default bidding countdown to 15 seconds for new auction rooms
ALTER TABLE public.auction_rooms
  ALTER COLUMN timer_duration_seconds SET DEFAULT 15;

-- 1. Hardened place_bid:
--    - Enforces server-authoritative deadline (cannot bid after timer_ends_at)
--    - Prevents bidding on players already assigned to a team
--    - Validates exact owner-configured bid_increments
--    - Resets countdown to full timer_duration_seconds on every valid bid
CREATE OR REPLACE FUNCTION public.place_bid(
  p_room_id UUID,
  p_bid_amount BIGINT
)
RETURNS public.auction_bids
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
  v_participant public.auction_participants;
  v_team public.teams;
  v_bid public.auction_bids;
  v_slots_needed_after INTEGER;
  v_min_queued_base BIGINT;
  v_required_reserve BIGINT;
  v_new_timer TIMESTAMPTZ;
  v_already_owned BOOLEAN;
BEGIN
  -- Lock room row first for strict serialization of concurrent bids
  SELECT * INTO v_room
  FROM public.auction_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction room not found.';
  END IF;

  IF v_room.status <> 'live' THEN
    RAISE EXCEPTION 'Bidding is only permitted while the auction is LIVE.';
  END IF;

  IF v_room.current_participant_id IS NULL THEN
    RAISE EXCEPTION 'No player is currently on the auction block.';
  END IF;

  IF v_room.timer_ends_at IS NOT NULL AND now() > v_room.timer_ends_at THEN
    RAISE EXCEPTION 'Bidding clock has expired for this player.';
  END IF;

  -- Verify caller is one of the two assigned captains in this room
  SELECT * INTO v_team
  FROM public.teams
  WHERE auction_room_id = p_room_id
    AND captain_user_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: only the two assigned team captains can place bids.';
  END IF;

  SELECT * INTO v_participant
  FROM public.auction_participants
  WHERE id = v_room.current_participant_id
  FOR UPDATE;

  IF NOT FOUND OR v_participant.status <> 'on_block' THEN
    RAISE EXCEPTION 'This player is no longer open for bidding.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE auction_room_id = p_room_id
      AND player_profile_id = v_participant.player_profile_id
  ) INTO v_already_owned;

  IF v_already_owned THEN
    RAISE EXCEPTION 'This player is already assigned to a franchise.';
  END IF;

  -- Validate exact owner-configured bid progression
  IF v_room.current_leading_team_id IS NULL THEN
    IF p_bid_amount <> v_participant.base_price
       AND NOT (p_bid_amount > v_participant.base_price AND (p_bid_amount - v_participant.base_price) = ANY(v_room.bid_increments)) THEN
      RAISE EXCEPTION 'Opening bid must equal base price or base price plus a configured increment.';
    END IF;
  ELSE
    IF v_room.current_leading_team_id = v_team.id THEN
      RAISE EXCEPTION 'Your team already holds the highest bid.';
    END IF;
    IF p_bid_amount <= v_room.current_highest_bid
       OR NOT ((p_bid_amount - v_room.current_highest_bid) = ANY(v_room.bid_increments)) THEN
      RAISE EXCEPTION 'Bid must match a configured auction increment above the current highest bid.';
    END IF;
  END IF;

  -- Enforce max squad size
  IF v_team.players_count >= v_room.max_squad_size THEN
    RAISE EXCEPTION 'Your squad has reached the maximum allowed size (% players).', v_room.max_squad_size;
  END IF;

  -- Enforce remaining purse
  IF p_bid_amount > v_team.remaining_budget THEN
    RAISE EXCEPTION 'Insufficient remaining purse for this bid.';
  END IF;

  -- Enforce minimum reserve budget so minimum squad size remains achievable
  v_slots_needed_after := GREATEST(0, v_room.min_squad_size - (v_team.players_count + 1));
  IF v_slots_needed_after > 0 THEN
    SELECT COALESCE(MIN(base_price), 0) INTO v_min_queued_base
    FROM public.auction_participants
    WHERE auction_room_id = p_room_id
      AND status = 'queued'
      AND id <> v_participant.id;

    v_required_reserve := v_slots_needed_after * v_min_queued_base;
    IF (v_team.remaining_budget - p_bid_amount) < v_required_reserve THEN
      RAISE EXCEPTION 'Bid blocked: you must reserve at least ₹% to complete your remaining % mandatory squad slot(s).',
        v_required_reserve, v_slots_needed_after;
    END IF;
  END IF;

  -- Record bid
  INSERT INTO public.auction_bids (
    auction_room_id,
    participant_id,
    team_id,
    captain_user_id,
    amount
  )
  VALUES (
    p_room_id,
    v_participant.id,
    v_team.id,
    auth.uid(),
    p_bid_amount
  )
  RETURNING * INTO v_bid;

  -- Reset auction countdown on every valid bid
  v_new_timer := now() + make_interval(secs => v_room.timer_duration_seconds);

  UPDATE public.auction_rooms
  SET
    current_highest_bid = p_bid_amount,
    current_leading_team_id = v_team.id,
    timer_ends_at = v_new_timer
  WHERE id = p_room_id;

  INSERT INTO public.auction_events (
    auction_room_id,
    participant_id,
    team_id,
    actor_user_id,
    event_type,
    summary,
    metadata
  )
  VALUES (
    p_room_id,
    v_participant.id,
    v_team.id,
    auth.uid(),
    'bid_placed',
    format('%s bid ₹%s', COALESCE(v_team.name, 'Team ' || v_team.slot_number), p_bid_amount),
    jsonb_build_object('amount', p_bid_amount, 'team_name', v_team.name)
  );

  RETURN v_bid;
END;
$$;

-- 2. Shared internal atomic finalizer helper used by both owner hammer & server timer expiry
CREATE OR REPLACE FUNCTION public._finalize_lot_internal(
  p_room_id UUID,
  p_force_unsold BOOLEAN,
  p_actor_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
  v_participant public.auction_participants;
  v_player public.player_profiles;
  v_team public.teams;
  v_player_user public.user_profiles;
  v_outcome TEXT;
BEGIN
  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.current_participant_id IS NULL THEN
    RAISE EXCEPTION 'No active player on the auction block.';
  END IF;

  SELECT * INTO v_participant
  FROM public.auction_participants
  WHERE id = v_room.current_participant_id
  FOR UPDATE;

  IF NOT FOUND OR v_participant.status <> 'on_block' THEN
    RAISE EXCEPTION 'Current participant is already finalized.';
  END IF;

  SELECT * INTO v_player FROM public.player_profiles WHERE id = v_participant.player_profile_id FOR UPDATE;
  SELECT * INTO v_player_user FROM public.user_profiles WHERE id = v_player.user_id;

  IF v_room.current_leading_team_id IS NOT NULL AND NOT p_force_unsold THEN
    SELECT * INTO v_team
    FROM public.teams
    WHERE id = v_room.current_leading_team_id
    FOR UPDATE;

    IF v_team.remaining_budget < v_room.current_highest_bid THEN
      RAISE EXCEPTION 'Winning team has insufficient budget.';
    END IF;
    IF v_team.players_count >= v_room.max_squad_size THEN
      RAISE EXCEPTION 'Winning team has reached maximum squad capacity.';
    END IF;

    UPDATE public.teams
    SET
      remaining_budget = remaining_budget - v_room.current_highest_bid,
      players_count = players_count + 1
    WHERE id = v_team.id;

    INSERT INTO public.team_members (
      team_id,
      auction_room_id,
      player_profile_id,
      purchase_price,
      is_captain
    )
    VALUES (
      v_team.id,
      p_room_id,
      v_player.id,
      v_room.current_highest_bid,
      false
    );

    UPDATE public.auction_participants
    SET
      status = 'sold',
      sold_price = v_room.current_highest_bid,
      sold_to_team_id = v_team.id,
      sold_at = now()
    WHERE id = v_participant.id;

    UPDATE public.player_profiles SET status = 'sold' WHERE id = v_player.id;
    UPDATE public.player_registrations SET status = 'sold' WHERE id = v_player.registration_id;

    INSERT INTO public.auction_events (
      auction_room_id, participant_id, team_id, actor_user_id, event_type, summary, metadata
    )
    VALUES (
      p_room_id,
      v_participant.id,
      v_team.id,
      p_actor_id,
      'player_sold',
      format('SOLD! %s acquired by %s for ₹%s', v_player.full_name, COALESCE(v_team.name, 'Team ' || v_team.slot_number), v_room.current_highest_bid),
      jsonb_build_object(
        'player_name', v_player.full_name,
        'team_name', v_team.name,
        'base_price', v_participant.base_price,
        'final_bid', v_room.current_highest_bid
      )
    );

    INSERT INTO public.email_notifications (
      recipient_user_id, recipient_email, event_type, subject, body_text, metadata
    )
    VALUES (
      v_player_user.id,
      v_player_user.email,
      'player_sold',
      format('SOLD in GPL! Welcome to %s', COALESCE(v_team.name, 'Team ' || v_team.slot_number)),
      format('Congratulations %s! You have been SOLD to %s for ₹%s in the Gibbars Premier League auction.', v_player.full_name, COALESCE(v_team.name, 'Team ' || v_team.slot_number), v_room.current_highest_bid),
      jsonb_build_object('auction_room_id', p_room_id, 'team_id', v_team.id, 'final_bid', v_room.current_highest_bid)
    );

    v_outcome := 'sold';
  ELSE
    UPDATE public.auction_participants
    SET status = 'unsold'
    WHERE id = v_participant.id;

    UPDATE public.player_profiles SET status = 'unsold' WHERE id = v_player.id;
    UPDATE public.player_registrations SET status = 'unsold' WHERE id = v_player.registration_id;

    INSERT INTO public.auction_events (
      auction_room_id, participant_id, actor_user_id, event_type, summary, metadata
    )
    VALUES (
      p_room_id,
      v_participant.id,
      p_actor_id,
      'player_unsold',
      format('UNSOLD: %s (Base ₹%s) received no winning bid.', v_player.full_name, v_participant.base_price),
      jsonb_build_object(
        'player_name', v_player.full_name,
        'base_price', v_participant.base_price
      )
    );

    v_outcome := 'unsold';
  END IF;

  UPDATE public.auction_rooms
  SET
    current_participant_id = NULL,
    current_highest_bid = 0,
    current_leading_team_id = NULL,
    timer_ends_at = NULL,
    timer_paused_remaining_seconds = NULL
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'resolved', true,
    'outcome', v_outcome,
    'player_name', v_player.full_name,
    'team_name', v_team.name,
    'base_price', v_participant.base_price,
    'final_bid', v_room.current_highest_bid
  );
END;
$$;

-- Owner manual close / hammer SOLD or mark UNSOLD
CREATE OR REPLACE FUNCTION public.finalize_current_player(
  p_room_id UUID,
  p_force_unsold BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can manually finalize player sales.';
  END IF;

  RETURN public._finalize_lot_internal(p_room_id, p_force_unsold, auth.uid());
END;
$$;

-- 3. Server-authoritative timer expiry finalization
--    Only succeeds when database clock now() >= timer_ends_at while room is LIVE.
CREATE OR REPLACE FUNCTION public.resolve_expired_lot(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND
     OR v_room.status <> 'live'
     OR v_room.current_participant_id IS NULL
     OR v_room.timer_ends_at IS NULL
     OR now() < v_room.timer_ends_at THEN
    RETURN jsonb_build_object('resolved', false);
  END IF;

  RETURN public._finalize_lot_internal(p_room_id, false, auth.uid());
END;
$$;

-- 4. Owner brings next queued player onto the stage (ready for reveal before starting bidding)
CREATE OR REPLACE FUNCTION public.advance_to_next_player(p_room_id UUID)
RETURNS public.auction_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
  v_next public.auction_participants;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can advance the auction.';
  END IF;

  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction room not found.';
  END IF;

  IF v_room.current_participant_id IS NOT NULL THEN
    RAISE EXCEPTION 'Finalize or close the current player before advancing to the next player.';
  END IF;

  SELECT * INTO v_next
  FROM public.auction_participants
  WHERE auction_room_id = p_room_id AND status = 'queued'
  ORDER BY auction_order ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    UPDATE public.auction_rooms
    SET
      status = 'completed',
      ended_at = now(),
      timer_ends_at = NULL,
      timer_paused_remaining_seconds = NULL
    WHERE id = p_room_id
    RETURNING * INTO v_room;

    INSERT INTO public.auction_events (auction_room_id, actor_user_id, event_type, summary)
    VALUES (p_room_id, auth.uid(), 'auction_completed', 'All players processed. The GPL Auction is complete.');

    RETURN v_room;
  END IF;

  UPDATE public.auction_participants
  SET status = 'on_block'
  WHERE id = v_next.id;

  -- Stage player on block in paused reveal state until owner clicks Start Bidding
  UPDATE public.auction_rooms
  SET
    status = 'paused',
    current_participant_id = v_next.id,
    current_highest_bid = 0,
    current_leading_team_id = NULL,
    timer_ends_at = NULL,
    timer_paused_remaining_seconds = v_room.timer_duration_seconds
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  INSERT INTO public.auction_events (auction_room_id, participant_id, actor_user_id, event_type, summary)
  VALUES (p_room_id, v_next.id, auth.uid(), 'player_on_block', format('Lot #%s presented on stage — awaiting owner to start bidding.', v_next.auction_order));

  RETURN v_room;
END;
$$;
