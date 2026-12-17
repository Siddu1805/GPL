-- =============================================================================
-- GPL — GIBBARS PREMIER LEAGUE
-- Migration 001: Core Database Schema, Foreign Keys, Triggers, and Realtime
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. user_profiles
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('owner', 'captain', 'player')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. player_registrations
CREATE TABLE IF NOT EXISTS public.player_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_initial_review' CHECK (
    status IN (
      'pending_initial_review',
      'profile_completion_required',
      'pending_final_review',
      'approved',
      'rejected',
      'sold',
      'unsold'
    )
  ),
  admin_notes TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. player_profiles
CREATE TABLE IF NOT EXISTS public.player_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL UNIQUE REFERENCES public.player_registrations(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  age INTEGER NOT NULL CHECK (age >= 14 AND age <= 65),
  playing_role TEXT NOT NULL CHECK (
    playing_role IN ('Batsman', 'Bowler', 'Wicket-Keeper', 'All-Rounder')
  ),
  photo_url TEXT NOT NULL,
  photo_path TEXT,
  base_price BIGINT NOT NULL DEFAULT 0 CHECK (base_price >= 0),
  status TEXT NOT NULL DEFAULT 'pending_final_review' CHECK (
    status IN (
      'pending_final_review',
      'approved',
      'rejected',
      'sold',
      'unsold'
    )
  ),
  approved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. auction_rooms
CREATE TABLE IF NOT EXISTS public.auction_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  edition TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'setup_pending', 'ready', 'live', 'paused', 'completed')
  ),
  team_budget BIGINT NOT NULL CHECK (team_budget > 0),
  bid_increments BIGINT[] NOT NULL DEFAULT ARRAY[50000::BIGINT, 100000::BIGINT, 200000::BIGINT, 500000::BIGINT],
  min_squad_size INTEGER NOT NULL CHECK (min_squad_size >= 1),
  max_squad_size INTEGER NOT NULL CHECK (max_squad_size >= min_squad_size),
  selection_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  ordering_mode TEXT NOT NULL DEFAULT 'manual' CHECK (ordering_mode IN ('manual', 'random')),
  timer_duration_seconds INTEGER NOT NULL DEFAULT 30 CHECK (timer_duration_seconds >= 5 AND timer_duration_seconds <= 300),
  timer_ends_at TIMESTAMPTZ,
  timer_paused_remaining_seconds INTEGER,
  current_participant_id UUID,
  current_highest_bid BIGINT NOT NULL DEFAULT 0,
  current_leading_team_id UUID,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. teams (strictly two teams per auction room: slot_number 1 and 2)
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_room_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  captain_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  slot_number INTEGER NOT NULL CHECK (slot_number IN (1, 2)),
  name TEXT,
  logo_url TEXT,
  logo_path TEXT,
  setup_completed BOOLEAN NOT NULL DEFAULT false,
  approved_by_owner BOOLEAN NOT NULL DEFAULT false,
  total_budget BIGINT NOT NULL CHECK (total_budget > 0),
  remaining_budget BIGINT NOT NULL CHECK (remaining_budget >= 0),
  players_count INTEGER NOT NULL DEFAULT 0 CHECK (players_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (auction_room_id, slot_number),
  UNIQUE (auction_room_id, captain_user_id),
  UNIQUE (auction_room_id, name)
);

-- 6. auction_participants
CREATE TABLE IF NOT EXISTS public.auction_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_room_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  player_profile_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  auction_order INTEGER NOT NULL CHECK (auction_order >= 1),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'on_block', 'sold', 'unsold')
  ),
  base_price BIGINT NOT NULL CHECK (base_price >= 0),
  sold_price BIGINT CHECK (sold_price IS NULL OR sold_price >= 0),
  sold_to_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  sold_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (auction_room_id, player_profile_id)
);

-- Add deferred FKs on auction_rooms now that teams and auction_participants exist
ALTER TABLE public.auction_rooms
  ADD CONSTRAINT fk_auction_rooms_current_participant
  FOREIGN KEY (current_participant_id) REFERENCES public.auction_participants(id) ON DELETE SET NULL;

ALTER TABLE public.auction_rooms
  ADD CONSTRAINT fk_auction_rooms_leading_team
  FOREIGN KEY (current_leading_team_id) REFERENCES public.teams(id) ON DELETE SET NULL;

-- 7. team_members
CREATE TABLE IF NOT EXISTS public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  auction_room_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  player_profile_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  purchase_price BIGINT NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  is_captain BOOLEAN NOT NULL DEFAULT false,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (auction_room_id, player_profile_id)
);

-- 8. auction_bids
CREATE TABLE IF NOT EXISTS public.auction_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_room_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.auction_participants(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  captain_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  amount BIGINT NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. auction_events
CREATE TABLE IF NOT EXISTS public.auction_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_room_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  participant_id UUID REFERENCES public.auction_participants(id) ON DELETE SET NULL,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. email_notifications
CREATE TABLE IF NOT EXISTS public.email_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  event_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'sent', 'in_app_only', 'failed')
  ),
  error_message TEXT,
  read_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful indexes for performance
CREATE INDEX IF NOT EXISTS idx_player_registrations_status ON public.player_registrations(status);
CREATE INDEX IF NOT EXISTS idx_player_profiles_status ON public.player_profiles(status);
CREATE INDEX IF NOT EXISTS idx_auction_participants_room_order ON public.auction_participants(auction_room_id, auction_order);
CREATE INDEX IF NOT EXISTS idx_auction_bids_room_participant ON public.auction_bids(auction_room_id, participant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auction_events_room ON public.auction_events(auction_room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_notifications_recipient ON public.email_notifications(recipient_user_id, created_at DESC);

-- Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_user_profiles_updated_at BEFORE UPDATE ON public.user_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_player_registrations_updated_at BEFORE UPDATE ON public.player_registrations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_player_profiles_updated_at BEFORE UPDATE ON public.player_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_auction_rooms_updated_at BEFORE UPDATE ON public.auction_rooms FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_teams_updated_at BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_auction_participants_updated_at BEFORE UPDATE ON public.auction_participants FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create user_profiles & player_registrations on auth.users signup
-- Strict security: role is always 'player' on signup; owner is promoted via secure DB admin SQL.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
BEGIN
  v_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1));

  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (NEW.id, NEW.email, v_full_name, 'player')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.player_registrations (user_id, full_name, email, status)
  VALUES (NEW.id, v_full_name, NEW.email, 'pending_initial_review')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.email_notifications (
    recipient_user_id,
    recipient_email,
    event_type,
    subject,
    body_text,
    status
  )
  VALUES (
    NEW.id,
    NEW.email,
    'initial_registration_received',
    'GPL Registration Received — Under Review',
    'Welcome to the Gibbars Premier League (GPL). Your initial registration has been received and is currently under administrator review.',
    'queued'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Enable Supabase Realtime on live tables
ALTER PUBLICATION supabase_realtime ADD TABLE
  public.player_registrations,
  public.player_profiles,
  public.auction_rooms,
  public.teams,
  public.auction_participants,
  public.team_members,
  public.auction_bids,
  public.auction_events,
  public.email_notifications;
