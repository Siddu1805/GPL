-- =============================================================================
-- GPL — GIBBARS PREMIER LEAGUE
-- Migration 004: Stage 2 Storage Update Policy, Team Setup Guards, & Role Sync
-- =============================================================================

-- 1. Ensure user_profiles is in Realtime publication so role promotion (player -> captain)
-- updates live in active user sessions
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'user_profiles'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_profiles;
  END IF;
END $$;

-- 2. Add missing UPDATE policy on storage.objects for team-logos (required for upsert uploads)
DROP POLICY IF EXISTS "captain_or_owner_update_team_logo" ON storage.objects;
CREATE POLICY "captain_or_owner_update_team_logo"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'team-logos'
    AND auth.role() = 'authenticated'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_owner()
    )
  );

-- 3. Harden submit_team_setup:
--    - Blocks changes once auction is live, paused, or completed
--    - Resets room status from 'ready' back to 'setup_pending' if a captain edits identity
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
  v_room public.auction_rooms;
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

  SELECT * INTO v_room
  FROM public.auction_rooms
  WHERE id = v_team.auction_room_id
  FOR UPDATE;

  IF v_room.status IN ('live', 'paused', 'completed') THEN
    RAISE EXCEPTION 'Team identity cannot be modified after the auction has started.';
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

  -- If room was previously ready, revert to setup_pending until owner re-approves
  IF v_room.status = 'ready' THEN
    UPDATE public.auction_rooms
    SET status = 'setup_pending'
    WHERE id = v_room.id;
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
    'team_setup_submitted',
    format('Team Slot %s submitted identity "%s" for owner review.', v_team.slot_number, v_clean_name)
  );

  RETURN v_team;
END;
$$;

-- 4. Notify captain when owner approves or requests revision on team setup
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
  v_captain public.user_profiles;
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

  SELECT * INTO v_captain FROM public.user_profiles WHERE id = v_team.captain_user_id;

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

  IF v_captain.id IS NOT NULL THEN
    INSERT INTO public.email_notifications (
      recipient_user_id,
      recipient_email,
      event_type,
      subject,
      body_text,
      metadata
    )
    VALUES (
      v_captain.id,
      v_captain.email,
      CASE WHEN p_approved THEN 'team_approved' ELSE 'team_revision_requested' END,
      CASE WHEN p_approved
        THEN format('GPL Team Approved — %s', COALESCE(v_team.name, 'Your Team'))
        ELSE format('GPL Team Revision Requested — %s', COALESCE(v_team.name, 'Your Team'))
      END,
      CASE WHEN p_approved
        THEN format('Your franchise identity "%s" has been approved by the GPL Owner.', COALESCE(v_team.name, 'Your Team'))
        ELSE format('The GPL Owner requested changes to your franchise identity "%s". Please update your team name or logo.', COALESCE(v_team.name, 'Your Team'))
      END,
      jsonb_build_object('auction_room_id', v_team.auction_room_id, 'team_id', v_team.id)
    );
  END IF;

  RETURN v_team;
END;
$$;
