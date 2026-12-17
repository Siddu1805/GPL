-- =============================================================================
-- GPL — GIBBARS PREMIER LEAGUE
-- Migration 007: Stage 5 Production Security Guards & Email Notification Events
-- =============================================================================

-- 1. Enforce remaining_budget never exceeds total_budget or drops below 0
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_teams_budget_bounds'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT chk_teams_budget_bounds
      CHECK (remaining_budget >= 0 AND remaining_budget <= total_budget);
  END IF;
END $$;

-- 2. Defensive trigger: prevent non-owner JWT callers from escalating user_profiles.role
CREATE OR REPLACE FUNCTION public.guard_user_profile_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- Allow SQL Editor / service-role migrations (auth.uid() IS NULL) or verified Owner
    IF auth.uid() IS NOT NULL AND NOT public.is_owner() THEN
      RAISE EXCEPTION 'Unauthorized: role escalation is restricted to the tournament owner.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_profile_role ON public.user_profiles;
CREATE TRIGGER trg_guard_user_profile_role
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_role_change();

-- 3. Notify player when completed profile is submitted for final admin review
CREATE OR REPLACE FUNCTION public.notify_profile_submitted()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.user_profiles;
BEGIN
  SELECT * INTO v_user FROM public.user_profiles WHERE id = NEW.user_id;
  IF FOUND THEN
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
      'profile_submitted_for_review',
      'GPL Player Profile Submitted — Pending Final Approval',
      format('Thank you %s! Your portrait and playing role (%s) have been received and are awaiting final approval and base price assignment by the GPL Owner.', NEW.full_name, NEW.playing_role),
      jsonb_build_object('profile_id', NEW.id)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_player_profile_submitted_notification ON public.player_profiles;
CREATE TRIGGER trg_player_profile_submitted_notification
  AFTER INSERT ON public.player_profiles
  FOR EACH ROW EXECUTE FUNCTION public.notify_profile_submitted();

-- 4. Owner RPC to send profile completion reminder to initially approved players
CREATE OR REPLACE FUNCTION public.send_profile_completion_reminder(p_registration_id UUID)
RETURNS public.email_notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg public.player_registrations;
  v_notif public.email_notifications;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the tournament owner can send profile completion reminders.';
  END IF;

  SELECT * INTO v_reg FROM public.player_registrations WHERE id = p_registration_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration record not found.';
  END IF;

  IF v_reg.status <> 'profile_completion_required' THEN
    RAISE EXCEPTION 'Reminder can only be sent when profile completion is required.';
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
    'profile_completion_reminder',
    'Action Required: Complete Your GPL Player Profile',
    format('Hello %s, your initial GPL registration is approved! Please log in and upload your portrait photograph, age, and playing role to enter the Season 1 draft pool.', v_reg.full_name)
  )
  RETURNING * INTO v_notif;

  RETURN v_notif;
END;
$$;
