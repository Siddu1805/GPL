-- =============================================================================
-- GPL — GIBBARS PREMIER LEAGUE
-- Migration 002: Row Level Security (RLS), Role Helpers, and Storage Policies
-- =============================================================================

-- Helper functions to verify current authenticated user's role
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT role = 'owner' FROM public.user_profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_captain()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT role = 'captain' FROM public.user_profiles WHERE id = auth.uid()), false);
$$;

-- Enable RLS on all 10 tables
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_notifications ENABLE ROW LEVEL SECURITY;

-- 1. user_profiles policies
CREATE POLICY "user_profiles_select_own_or_owner"
  ON public.user_profiles FOR SELECT
  USING (auth.uid() = id OR public.is_owner());

CREATE POLICY "user_profiles_update_owner_only"
  ON public.user_profiles FOR UPDATE
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 2. player_registrations policies
CREATE POLICY "registrations_select_own_or_owner"
  ON public.player_registrations FOR SELECT
  USING (auth.uid() = user_id OR public.is_owner());

CREATE POLICY "registrations_update_owner_only"
  ON public.player_registrations FOR UPDATE
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 3. player_profiles policies
CREATE POLICY "player_profiles_select_public_approved_or_self_or_owner"
  ON public.player_profiles FOR SELECT
  USING (
    status IN ('approved', 'sold', 'unsold')
    OR auth.uid() = user_id
    OR public.is_owner()
  );

CREATE POLICY "player_profiles_insert_verified_player"
  ON public.player_profiles FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending_final_review'
    AND base_price = 0
    AND EXISTS (
      SELECT 1 FROM public.player_registrations pr
      WHERE pr.id = registration_id
        AND pr.user_id = auth.uid()
        AND pr.status = 'profile_completion_required'
    )
  );

CREATE POLICY "player_profiles_update_owner_only"
  ON public.player_profiles FOR UPDATE
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 4. auction_rooms policies
CREATE POLICY "auction_rooms_select_public"
  ON public.auction_rooms FOR SELECT
  USING (status <> 'draft' OR public.is_owner());

CREATE POLICY "auction_rooms_owner_manage"
  ON public.auction_rooms FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 5. teams policies
CREATE POLICY "teams_select_public_or_captain_or_owner"
  ON public.teams FOR SELECT
  USING (
    public.is_owner()
    OR auth.uid() = captain_user_id
    OR EXISTS (
      SELECT 1 FROM public.auction_rooms ar
      WHERE ar.id = auction_room_id AND ar.status <> 'draft'
    )
  );

CREATE POLICY "teams_owner_manage"
  ON public.teams FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 6. auction_participants policies
CREATE POLICY "auction_participants_select_public_non_draft"
  ON public.auction_participants FOR SELECT
  USING (
    public.is_owner()
    OR EXISTS (
      SELECT 1 FROM public.auction_rooms ar
      WHERE ar.id = auction_room_id AND ar.status <> 'draft'
    )
  );

CREATE POLICY "auction_participants_owner_manage"
  ON public.auction_participants FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 7. team_members policies
CREATE POLICY "team_members_select_public"
  ON public.team_members FOR SELECT
  USING (true);

CREATE POLICY "team_members_owner_manage"
  ON public.team_members FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 8. auction_bids policies (writes strictly via atomic place_bid RPC)
CREATE POLICY "auction_bids_select_public_non_draft"
  ON public.auction_bids FOR SELECT
  USING (
    public.is_owner()
    OR EXISTS (
      SELECT 1 FROM public.auction_rooms ar
      WHERE ar.id = auction_room_id AND ar.status <> 'draft'
    )
  );

-- 9. auction_events policies
CREATE POLICY "auction_events_select_public_non_draft"
  ON public.auction_events FOR SELECT
  USING (
    public.is_owner()
    OR EXISTS (
      SELECT 1 FROM public.auction_rooms ar
      WHERE ar.id = auction_room_id AND ar.status <> 'draft'
    )
  );

CREATE POLICY "auction_events_owner_insert"
  ON public.auction_events FOR INSERT
  WITH CHECK (public.is_owner());

-- 10. email_notifications policies
CREATE POLICY "email_notifications_select_own_or_owner"
  ON public.email_notifications FOR SELECT
  USING (auth.uid() = recipient_user_id OR public.is_owner());

CREATE POLICY "email_notifications_update_read_own_or_owner"
  ON public.email_notifications FOR UPDATE
  USING (auth.uid() = recipient_user_id OR public.is_owner())
  WITH CHECK (auth.uid() = recipient_user_id OR public.is_owner());

CREATE POLICY "email_notifications_owner_insert"
  ON public.email_notifications FOR INSERT
  WITH CHECK (public.is_owner());

-- =============================================================================
-- Storage Buckets & Policies
-- =============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('player-photos', 'player-photos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('team-logos', 'team-logos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO NOTHING;

-- Public read for player photos and team logos
CREATE POLICY "public_read_player_photos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'player-photos');

CREATE POLICY "authenticated_upload_own_player_photo"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'player-photos'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "authenticated_update_own_player_photo"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'player-photos'
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_owner())
  );

CREATE POLICY "public_read_team_logos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'team-logos');

CREATE POLICY "captain_or_owner_upload_team_logo"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'team-logos'
    AND auth.role() = 'authenticated'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_owner()
    )
  );
