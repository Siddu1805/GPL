-- =============================================================================
-- GPL — GIBBARS PREMIER LEAGUE
-- Migration 003: Atomic Server-Side RPCs for Team Setup, Bidding, & Sales
-- =============================================================================

-- 1. Captain submits or updates unique team identity
CREATE OR REPLACE FUNCTION public.submit_team_setup(
  p_team_id UUID,
  p_name TEXT,
  p_logo_url TEXT DEFAULT NULL,
  p_logo_path TEXT DEFAULT NULL
)
RETURNS public.teams
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team public.teams;
  v_clean_name TEXT;
  v_duplicate_count INTEGER;
BEGIN
  v_clean_name := trim(p_name);
  IF v_clean_name IS NULL OR length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Team name must be at least 2 characters.';
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE id = p_team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found.';
  END IF;

  IF v_team.captain_user_id <> auth.uid() AND NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: only the assigned captain can configure this team.';
  END IF;

  SELECT COUNT(*) INTO v_duplicate_count
  FROM public.teams
  WHERE auction_room_id = v_team.auction_room_id
    AND id <> p_team_id
    AND lower(trim(COALESCE(name, ''))) = lower(v_clean_name);

  IF v_duplicate_count > 0 THEN
    RAISE EXCEPTION 'Another team in this tournament already uses the name "%".', v_clean_name;
  END IF;

  UPDATE public.teams
  SET
    name = v_clean_name,
    logo_url = COALESCE(p_logo_url, logo_url),
    logo_path = COALESCE(p_logo_path, logo_path),
    setup_completed = true,
    approved_by_owner = false
  WHERE id = p_team_id
  RETURNING * INTO v_team;

  INSERT INTO public.auction_events (
    auction_room_id,
    team_id,
    actor_user_id,
    event_type,
    summary
  )
  VALUES (
    v_team.auction_room_id,
    v_team.id,
    auth.uid(),
    'team_setup_submitted',
    format('Team Slot %s submitted identity "%s" for owner review.', v_team.slot_number, v_clean_name)
  );

  RETURN v_team;
END;
$$;

-- 2. Owner approves/rejects a captain's team identity
CREATE OR REPLACE FUNCTION public.approve_team_identity(
  p_team_id UUID,
  p_approved BOOLEAN
)
RETURNS public.teams
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team public.teams;
  v_approved_count INTEGER;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can approve team identities.';
  END IF;

  UPDATE public.teams
  SET approved_by_owner = p_approved
  WHERE id = p_team_id
  RETURNING * INTO v_team;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found.';
  END IF;

  IF p_approved THEN
    SELECT COUNT(*) INTO v_approved_count
    FROM public.teams
    WHERE auction_room_id = v_team.auction_room_id
      AND setup_completed = true
      AND approved_by_owner = true;

    IF v_approved_count = 2 THEN
      UPDATE public.auction_rooms
      SET status = 'ready'
      WHERE id = v_team.auction_room_id
        AND status IN ('draft', 'setup_pending');
    END IF;
  ELSE
    UPDATE public.auction_rooms
    SET status = 'setup_pending'
    WHERE id = v_team.auction_room_id
      AND status = 'ready';
  END IF;

  INSERT INTO public.auction_events (
    auction_room_id,
    team_id,
    actor_user_id,
    event_type,
    summary
  )
  VALUES (
    v_team.auction_room_id,
    v_team.id,
    auth.uid(),
    CASE WHEN p_approved THEN 'team_approved' ELSE 'team_revision_requested' END,
    CASE WHEN p_approved
      THEN format('Owner approved team "%s".', COALESCE(v_team.name, 'Unnamed Team'))
      ELSE format('Owner requested changes to team "%s".', COALESCE(v_team.name, 'Unnamed Team'))
    END
  );

  RETURN v_team;
END;
$$;

-- 3. Owner creates an auction room, assigns exactly 2 captains, and loads participant pool
CREATE OR REPLACE FUNCTION public.create_auction_room_with_setup(
  p_title TEXT,
  p_edition TEXT,
  p_team_budget BIGINT,
  p_bid_increments BIGINT[],
  p_min_squad_size INTEGER,
  p_max_squad_size INTEGER,
  p_ordering_mode TEXT,
  p_timer_duration_seconds INTEGER,
  p_selection_rules JSONB,
  p_captain1_profile_id UUID,
  p_captain2_profile_id UUID,
  p_participant_profile_ids UUID[]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room_id UUID;
  v_cap1 public.player_profiles;
  v_cap2 public.player_profiles;
  v_team1_id UUID;
  v_team2_id UUID;
  v_pid UUID;
  v_order INTEGER := 1;
  v_pool_ids UUID[];
  v_profile public.player_profiles;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can create an auction room.';
  END IF;

  IF p_captain1_profile_id = p_captain2_profile_id THEN
    RAISE EXCEPTION 'Two distinct players must be selected as captains.';
  END IF;

  SELECT * INTO v_cap1 FROM public.player_profiles WHERE id = p_captain1_profile_id AND status = 'approved';
  SELECT * INTO v_cap2 FROM public.player_profiles WHERE id = p_captain2_profile_id AND status = 'approved';

  IF v_cap1.id IS NULL OR v_cap2.id IS NULL THEN
    RAISE EXCEPTION 'Both selected captains must be approved players.';
  END IF;

  IF p_min_squad_size < 1 OR p_max_squad_size < p_min_squad_size THEN
    RAISE EXCEPTION 'Invalid squad size bounds.';
  END IF;

  -- Create auction room in setup_pending state (waiting on captains' team names)
  INSERT INTO public.auction_rooms (
    title,
    edition,
    created_by,
    status,
    team_budget,
    bid_increments,
    min_squad_size,
    max_squad_size,
    selection_rules,
    ordering_mode,
    timer_duration_seconds
  )
  VALUES (
    trim(p_title),
    trim(p_edition),
    auth.uid(),
    'setup_pending',
    p_team_budget,
    p_bid_increments,
    p_min_squad_size,
    p_max_squad_size,
    COALESCE(p_selection_rules, '{}'::jsonb),
    p_ordering_mode,
    p_timer_duration_seconds
  )
  RETURNING id INTO v_room_id;

  -- Promote selected players to captain role (unless already owner)
  UPDATE public.user_profiles
  SET role = 'captain'
  WHERE id IN (v_cap1.user_id, v_cap2.user_id)
    AND role <> 'owner';

  -- Create Team 1 & Team 2
  INSERT INTO public.teams (auction_room_id, captain_user_id, slot_number, total_budget, remaining_budget, players_count)
  VALUES (v_room_id, v_cap1.user_id, 1, p_team_budget, p_team_budget, 1)
  RETURNING id INTO v_team1_id;

  INSERT INTO public.teams (auction_room_id, captain_user_id, slot_number, total_budget, remaining_budget, players_count)
  VALUES (v_room_id, v_cap2.user_id, 2, p_team_budget, p_team_budget, 1)
  RETURNING id INTO v_team2_id;

  -- Register captains as initial members of their respective teams
  INSERT INTO public.team_members (team_id, auction_room_id, player_profile_id, purchase_price, is_captain)
  VALUES
    (v_team1_id, v_room_id, v_cap1.id, 0, true),
    (v_team2_id, v_room_id, v_cap2.id, 0, true);

  -- Build auction participant pool excluding the two captains
  IF p_ordering_mode = 'random' THEN
    SELECT ARRAY(
      SELECT id FROM public.player_profiles
      WHERE id = ANY(p_participant_profile_ids)
        AND id NOT IN (v_cap1.id, v_cap2.id)
        AND status = 'approved'
      ORDER BY random()
    ) INTO v_pool_ids;
  ELSE
    SELECT ARRAY(
      SELECT pp.id
      FROM unnest(p_participant_profile_ids) WITH ORDINALITY AS u(pid, ord)
      JOIN public.player_profiles pp ON pp.id = u.pid
      WHERE pp.id NOT IN (v_cap1.id, v_cap2.id)
        AND pp.status = 'approved'
      ORDER BY u.ord
    ) INTO v_pool_ids;
  END IF;

  IF COALESCE(array_length(v_pool_ids, 1), 0) < (2 * (p_min_squad_size - 1)) THEN
    RAISE EXCEPTION 'Not enough approved players in the auction pool to satisfy the minimum squad size for both teams.';
  END IF;

  FOREACH v_pid IN ARRAY v_pool_ids LOOP
    SELECT * INTO v_profile FROM public.player_profiles WHERE id = v_pid;
    INSERT INTO public.auction_participants (
      auction_room_id,
      player_profile_id,
      auction_order,
      status,
      base_price
    )
    VALUES (
      v_room_id,
      v_pid,
      v_order,
      'queued',
      v_profile.base_price
    );
    v_order := v_order + 1;
  END LOOP;

  -- Log event & queue notifications for captains + participants
  INSERT INTO public.auction_events (auction_room_id, actor_user_id, event_type, summary)
  VALUES (
    v_room_id,
    auth.uid(),
    'room_created',
    format('Auction room "%s (%s)" created with %s players in the draft pool.', trim(p_title), trim(p_edition), v_order - 1)
  );

  INSERT INTO public.email_notifications (recipient_user_id, recipient_email, event_type, subject, body_text, metadata)
  SELECT up.id, up.email, 'captain_selected',
    format('You Are Selected as a GPL Captain — %s', trim(p_title)),
    format('Congratulations %s! You have been appointed Captain for %s (%s). Please log in to configure your team name and identity before the auction begins.', up.full_name, trim(p_title), trim(p_edition)),
    jsonb_build_object('auction_room_id', v_room_id)
  FROM public.user_profiles up
  WHERE up.id IN (v_cap1.user_id, v_cap2.user_id);

  INSERT INTO public.email_notifications (recipient_user_id, recipient_email, event_type, subject, body_text, metadata)
  SELECT up.id, up.email, 'auction_room_announcement',
    format('GPL Auction Announced — %s (%s)', trim(p_title), trim(p_edition)),
    format('The %s (%s) player auction room has been configured. You are listed in the official auction player pool.', trim(p_title), trim(p_edition)),
    jsonb_build_object('auction_room_id', v_room_id)
  FROM public.player_profiles pp
  JOIN public.user_profiles up ON up.id = pp.user_id
  WHERE pp.id = ANY(v_pool_ids);

  RETURN v_room_id;
END;
$$;

-- 4. Owner starts or resumes the auction
CREATE OR REPLACE FUNCTION public.start_or_resume_auction(p_room_id UUID)
RETURNS public.auction_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
  v_approved_teams INTEGER;
  v_next_participant public.auction_participants;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can start or resume the auction.';
  END IF;

  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction room not found.';
  END IF;

  IF v_room.status = 'completed' THEN
    RAISE EXCEPTION 'This auction has already completed.';
  END IF;

  SELECT COUNT(*) INTO v_approved_teams
  FROM public.teams
  WHERE auction_room_id = p_room_id
    AND setup_completed = true
    AND approved_by_owner = true;

  IF v_approved_teams < 2 THEN
    RAISE EXCEPTION 'Both captains must complete team setup and receive owner approval before starting.';
  END IF;

  IF v_room.status = 'paused' AND v_room.current_participant_id IS NOT NULL THEN
    UPDATE public.auction_rooms
    SET
      status = 'live',
      timer_ends_at = now() + make_interval(secs => COALESCE(v_room.timer_paused_remaining_seconds, v_room.timer_duration_seconds)),
      timer_paused_remaining_seconds = NULL
    WHERE id = p_room_id
    RETURNING * INTO v_room;

    INSERT INTO public.auction_events (auction_room_id, actor_user_id, event_type, summary)
    VALUES (p_room_id, auth.uid(), 'auction_resumed', 'Owner resumed the live auction.');
    RETURN v_room;
  END IF;

  IF v_room.current_participant_id IS NULL THEN
    SELECT * INTO v_next_participant
    FROM public.auction_participants
    WHERE auction_room_id = p_room_id AND status = 'queued'
    ORDER BY auction_order ASC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No queued players available to start the auction.';
    END IF;

    UPDATE public.auction_participants
    SET status = 'on_block'
    WHERE id = v_next_participant.id;

    UPDATE public.auction_rooms
    SET
      status = 'live',
      started_at = COALESCE(started_at, now()),
      current_participant_id = v_next_participant.id,
      current_highest_bid = 0,
      current_leading_team_id = NULL,
      timer_ends_at = now() + make_interval(secs => v_room.timer_duration_seconds),
      timer_paused_remaining_seconds = NULL
    WHERE id = p_room_id
    RETURNING * INTO v_room;

    INSERT INTO public.auction_events (auction_room_id, participant_id, actor_user_id, event_type, summary)
    VALUES (p_room_id, v_next_participant.id, auth.uid(), 'auction_started', 'GPL Live Auction is now underway.');
  ELSE
    UPDATE public.auction_rooms
    SET
      status = 'live',
      timer_ends_at = now() + make_interval(secs => v_room.timer_duration_seconds),
      timer_paused_remaining_seconds = NULL
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN v_room;
END;
$$;

-- 5. Owner pauses the auction
CREATE OR REPLACE FUNCTION public.pause_auction(p_room_id UUID)
RETURNS public.auction_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
  v_remaining INTEGER;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can pause the auction.';
  END IF;

  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.status <> 'live' THEN
    RAISE EXCEPTION 'Auction is not currently live.';
  END IF;

  v_remaining := GREATEST(
    1,
    COALESCE(CEIL(EXTRACT(EPOCH FROM (v_room.timer_ends_at - now())))::INTEGER, v_room.timer_duration_seconds)
  );

  UPDATE public.auction_rooms
  SET
    status = 'paused',
    timer_paused_remaining_seconds = v_remaining,
    timer_ends_at = NULL
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  INSERT INTO public.auction_events (auction_room_id, actor_user_id, event_type, summary)
  VALUES (p_room_id, auth.uid(), 'auction_paused', format('Auction paused with %ss remaining.', v_remaining));

  RETURN v_room;
END;
$$;

-- 6. Owner resets/extends timer
CREATE OR REPLACE FUNCTION public.reset_auction_timer(
  p_room_id UUID,
  p_seconds INTEGER DEFAULT NULL
)
RETURNS public.auction_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
  v_secs INTEGER;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can control the auction timer.';
  END IF;

  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction room not found.';
  END IF;

  v_secs := COALESCE(p_seconds, v_room.timer_duration_seconds);

  UPDATE public.auction_rooms
  SET
    timer_ends_at = CASE WHEN status = 'live' THEN now() + make_interval(secs => v_secs) ELSE NULL END,
    timer_paused_remaining_seconds = CASE WHEN status = 'paused' THEN v_secs ELSE NULL END
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- 7. Captain places a bid (atomic validation of budget, squad limits, & reserve rules)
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
BEGIN
  -- Lock room row first for strict serialization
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

  -- Validate bid progression
  IF v_room.current_leading_team_id IS NULL THEN
    IF p_bid_amount < v_participant.base_price THEN
      RAISE EXCEPTION 'Opening bid must be at least the player base price.';
    END IF;
  ELSE
    IF v_room.current_leading_team_id = v_team.id THEN
      RAISE EXCEPTION 'Your team already holds the highest bid.';
    END IF;
    IF p_bid_amount <= v_room.current_highest_bid THEN
      RAISE EXCEPTION 'Bid must exceed the current highest bid.';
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

  -- Anti-snipe timer reset: ensure at least 12 seconds (or full timer if shorter) remain
  v_new_timer := GREATEST(
    COALESCE(v_room.timer_ends_at, now()),
    now() + make_interval(secs => LEAST(v_room.timer_duration_seconds, 15))
  );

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
    jsonb_build_object('amount', p_bid_amount)
  );

  RETURN v_bid;
END;
$$;

-- 8. Owner finalizes current player (ATOMIC SOLD + BUDGET DEDUCTION or UNSOLD)
CREATE OR REPLACE FUNCTION public.finalize_current_player(
  p_room_id UUID,
  p_force_unsold BOOLEAN DEFAULT false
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
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can finalize player sales.';
  END IF;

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
    -- Lock winning team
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

    -- Atomic purse deduction & squad counter increment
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
      auth.uid(),
      'player_sold',
      format('SOLD! %s acquired by %s for ₹%s', v_player.full_name, COALESCE(v_team.name, 'Team ' || v_team.slot_number), v_room.current_highest_bid),
      jsonb_build_object(
        'player_name', v_player.full_name,
        'team_name', v_team.name,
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
      auth.uid(),
      'player_unsold',
      format('UNSOLD: %s received no winning bid.', v_player.full_name),
      jsonb_build_object('player_name', v_player.full_name)
    );

    v_outcome := 'unsold';
  END IF;

  -- Clear current block state (owner advances to next player when ready)
  UPDATE public.auction_rooms
  SET
    current_participant_id = NULL,
    current_highest_bid = 0,
    current_leading_team_id = NULL,
    timer_ends_at = NULL,
    timer_paused_remaining_seconds = NULL
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'outcome', v_outcome,
    'player_name', v_player.full_name,
    'team_name', v_team.name,
    'final_bid', v_room.current_highest_bid
  );
END;
$$;

-- 9. Owner advances to next queued player (or completes auction if pool exhausted)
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
    RAISE EXCEPTION 'Finalize the current player before advancing to the next player.';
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

  UPDATE public.auction_rooms
  SET
    status = 'live',
    current_participant_id = v_next.id,
    current_highest_bid = 0,
    current_leading_team_id = NULL,
    timer_ends_at = now() + make_interval(secs => v_room.timer_duration_seconds),
    timer_paused_remaining_seconds = NULL
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  INSERT INTO public.auction_events (auction_room_id, participant_id, actor_user_id, event_type, summary)
  VALUES (p_room_id, v_next.id, auth.uid(), 'player_on_block', format('Player #%s brought onto the auction block.', v_next.auction_order));

  RETURN v_room;
END;
$$;

-- 10. Owner ends the auction
CREATE OR REPLACE FUNCTION public.end_auction(p_room_id UUID)
RETURNS public.auction_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can end the auction.';
  END IF;

  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction room not found.';
  END IF;

  -- Any player currently left on block without finalization returns to unsold
  UPDATE public.auction_participants
  SET status = 'unsold'
  WHERE auction_room_id = p_room_id AND status = 'on_block';

  UPDATE public.auction_rooms
  SET
    status = 'completed',
    ended_at = now(),
    current_participant_id = NULL,
    current_highest_bid = 0,
    current_leading_team_id = NULL,
    timer_ends_at = NULL,
    timer_paused_remaining_seconds = NULL
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  INSERT INTO public.auction_events (auction_room_id, actor_user_id, event_type, summary)
  VALUES (p_room_id, auth.uid(), 'auction_ended', 'Owner closed the auction room. The squads are locked.');

  RETURN v_room;
END;
$$;

-- 11. Helper RPC for owner to promote or update player status cleanly
CREATE OR REPLACE FUNCTION public.admin_review_registration(
  p_registration_id UUID,
  p_approve BOOLEAN,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.player_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg public.player_registrations;
  v_new_status TEXT;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can review registrations.';
  END IF;

  v_new_status := CASE WHEN p_approve THEN 'profile_completion_required' ELSE 'rejected' END;

  UPDATE public.player_registrations
  SET
    status = v_new_status,
    admin_notes = COALESCE(p_notes, admin_notes),
    reviewed_by = auth.uid(),
    reviewed_at = now()
  WHERE id = p_registration_id
  RETURNING * INTO v_reg;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration record not found.';
  END IF;

  INSERT INTO public.email_notifications (
    recipient_user_id,
    recipient_email,
    event_type,
    subject,
    body_text
  )
  VALUES (
    v_reg.user_id,
    v_reg.email,
    CASE WHEN p_approve THEN 'initial_approval' ELSE 'registration_rejected' END,
    CASE WHEN p_approve
      THEN 'GPL Initial Registration Approved — Complete Your Profile'
      ELSE 'GPL Registration Update'
    END,
    CASE WHEN p_approve
      THEN format('Great news %s! Your initial GPL registration has been approved. Please sign in and upload your photograph and playing role to complete your profile.', v_reg.full_name)
      ELSE format('Hello %s, your GPL registration was not approved at this time.%s', v_reg.full_name, COALESCE(' Reason: ' || p_notes, ''))
    END
  );

  RETURN v_reg;
END;
$$;

-- 12. Helper RPC for owner final approval + base price assignment
CREATE OR REPLACE FUNCTION public.admin_finalize_player_profile(
  p_profile_id UUID,
  p_approve BOOLEAN,
  p_base_price BIGINT DEFAULT 0,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS public.player_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.player_profiles;
  v_user public.user_profiles;
  v_status TEXT;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can finalize player profiles.';
  END IF;

  IF p_approve AND (p_base_price IS NULL OR p_base_price <= 0) THEN
    RAISE EXCEPTION 'A valid positive base price is required for final approval.';
  END IF;

  v_status := CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;

  UPDATE public.player_profiles
  SET
    status = v_status,
    base_price = CASE WHEN p_approve THEN p_base_price ELSE base_price END,
    approved_by = auth.uid(),
    approved_at = now(),
    rejection_reason = CASE WHEN NOT p_approve THEN p_rejection_reason ELSE NULL END
  WHERE id = p_profile_id
  RETURNING * INTO v_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player profile not found.';
  END IF;

  UPDATE public.player_registrations
  SET status = v_status, reviewed_by = auth.uid(), reviewed_at = now()
  WHERE id = v_profile.registration_id;

  SELECT * INTO v_user FROM public.user_profiles WHERE id = v_profile.user_id;

  INSERT INTO public.email_notifications (
    recipient_user_id,
    recipient_email,
    event_type,
    subject,
    body_text,
    metadata
  )
  VALUES (
    v_user.id,
    v_user.email,
    CASE WHEN p_approve THEN 'final_registration_approval' ELSE 'registration_rejected' END,
    CASE WHEN p_approve
      THEN 'GPL Official Approval Confirmed — You Are In The Draft Pool!'
      ELSE 'GPL Profile Review Update'
    END,
    CASE WHEN p_approve
      THEN format('Congratulations %s! Your GPL player profile is officially APPROVED with a base price of ₹%s.', v_profile.full_name, p_base_price)
      ELSE format('Hello %s, your player profile was not approved.%s', v_profile.full_name, COALESCE(' Reason: ' || p_rejection_reason, ''))
    END,
    jsonb_build_object('base_price', p_base_price)
  );

  RETURN v_profile;
END;
$$;
