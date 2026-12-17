# GPL — Supabase Backend Setup

## 1. Run Database Migrations
Execute the SQL files in order inside your Supabase Dashboard **SQL Editor** (or via Supabase CLI):

1. `supabase/migrations/001_initial_schema.sql` — Creates all 10 tables, triggers, indexes, and Realtime publication.
2. `supabase/migrations/002_rls_and_storage.sql` — Enables Row Level Security (RLS), role helper functions, and creates `player-photos` & `team-logos` Storage buckets.
3. `supabase/migrations/003_auction_rpcs.sql` — Creates atomic server-side RPCs (`create_auction_room_with_setup`, `submit_team_setup`, `approve_team_identity`, `place_bid`, `finalize_current_player`, `advance_to_next_player`, `start_or_resume_auction`, `pause_auction`, `reset_auction_timer`, `end_auction`, `admin_review_registration`, `admin_finalize_player_profile`).
4. `supabase/migrations/004_stage2_enhancements.sql` — Adds Realtime publication for `user_profiles`, `team-logos` UPDATE storage policy, team setup modification guards, and team approval notifications.
5. `supabase/migrations/005_stage3_auction_hardening.sql` — Defaults timer to 15s, enforces configured bid increments and server deadlines inside `place_bid`, adds `resolve_expired_lot` for server-authoritative countdown expiry, and presents new lots in reveal state before owner opens bidding.
6. `supabase/migrations/006_stage4_completion.sql` — Hardens `end_auction` to verify no player is left on the block, finalizes remaining queued players as unsold, and logs final tournament spend statistics.
7. `supabase/migrations/007_stage5_security_and_templates.sql` — Adds team budget bounds constraint, role-escalation trigger guard, profile submission notification trigger, and `send_profile_completion_reminder` RPC.

## 2. Promote the Central Administrator (Owner)
For security, every new signup starts with the `player` role. After registering your administrator account through the GPL Sign-Up page, promote that user to `owner` in the Supabase SQL Editor:

```sql
UPDATE public.user_profiles
SET role = 'owner'
WHERE email = 'your-admin-email@example.com';
```

## 3. Configure Frontend Environment
Copy `.env.example` to `.env.local` in the project root and set:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

## 4. Optional Email Delivery (Edge Function)
Deploy the `send-email` Edge Function and set secrets if you want real SMTP/Resend email delivery:

```bash
supabase functions deploy send-email
supabase secrets set RESEND_API_KEY=re_xxxxxxxxx GPL_EMAIL_FROM="GPL <noreply@yourdomain.com>"
```

If `RESEND_API_KEY` is not set, all 8 notification events are still persisted in `email_notifications` and displayed in the in-app Notification Center.
