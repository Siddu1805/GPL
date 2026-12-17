-- =============================================================================
-- GPL — GIBBARS PREMIER LEAGUE
-- Migration 006: Stage 4 Atomic Auction Completion & Final Statistics Guard
-- =============================================================================

CREATE OR REPLACE FUNCTION public.end_auction(p_room_id UUID)
RETURNS public.auction_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.auction_rooms;
  v_on_block_count INTEGER;
  v_sold_count INTEGER;
  v_unsold_count INTEGER;
  v_total_spend BIGINT;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can end the auction.';
  END IF;

  SELECT * INTO v_room FROM public.auction_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction room not found.';
  END IF;

  IF v_room.status = 'completed' THEN
    RETURN v_room;
  END IF;

  -- Confirm no player is currently active on the auction block
  SELECT COUNT(*) INTO v_on_block_count
  FROM public.auction_participants
  WHERE auction_room_id = p_room_id AND status = 'on_block';

  IF v_room.current_participant_id IS NOT NULL OR v_on_block_count > 0 THEN
    RAISE EXCEPTION 'Finalize or close the active player on the auction block before ending the auction.';
  END IF;

  -- Any remaining queued players that were not brought up are marked unsold
  UPDATE public.auction_participants
  SET status = 'unsold'
  WHERE auction_room_id = p_room_id AND status = 'queued';

  UPDATE public.player_profiles pp
  SET status = 'unsold'
  FROM public.auction_participants ap
  WHERE ap.auction_room_id = p_room_id
    AND ap.player_profile_id = pp.id
    AND ap.status = 'unsold'
    AND pp.status = 'approved';

  UPDATE public.player_registrations pr
  SET status = 'unsold'
  FROM public.player_profiles pp
  JOIN public.auction_participants ap ON ap.player_profile_id = pp.id
  WHERE ap.auction_room_id = p_room_id
    AND pp.registration_id = pr.id
    AND ap.status = 'unsold'
    AND pr.status = 'approved';

  SELECT
    COUNT(*) FILTER (WHERE status = 'sold'),
    COUNT(*) FILTER (WHERE status = 'unsold'),
    COALESCE(SUM(sold_price) FILTER (WHERE status = 'sold'), 0)
  INTO v_sold_count, v_unsold_count, v_total_spend
  FROM public.auction_participants
  WHERE auction_room_id = p_room_id;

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

  INSERT INTO public.auction_events (
    auction_room_id,
    actor_user_id,
    event_type,
    summary,
    metadata
  )
  VALUES (
    p_room_id,
    auth.uid(),
    'auction_ended',
    format('THE AUCTION IS COMPLETE. %s players sold, %s unsold. Total franchise spend: ₹%s.', v_sold_count, v_unsold_count, v_total_spend),
    jsonb_build_object(
      'sold_count', v_sold_count,
      'unsold_count', v_unsold_count,
      'total_spend', v_total_spend
    )
  );

  RETURN v_room;
END;
$$;
