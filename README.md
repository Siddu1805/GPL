# GPL — Gibbars Premier League

A production-ready cricket player registration, franchise management, and real-time IPL-style player auction platform built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, and **Supabase**.

---

## Architecture & Key Capabilities

- **Three Strict Server-Enforced Roles** (`owner`, `captain`, `player`):
  - **Owner / Central Administrator**: Two-stage player review (initial clearance + portrait/role verification + base price assignment), dynamic auction room creation, appointment of exactly two captains, team identity approval, live auctioneer console (start/reveal/pause/resume/close/unsold/next/end), final analytics, and CSV exports.
  - **Captains (2 Franchises)**: Unique team name & optional logo setup, live bidding console with configured bid increments, automatic purse & mandatory squad reserve enforcement, and squad composition view.
  - **Players & Public Spectators**: Guided registration (`"YOUR GPL JOURNEY STARTS HERE."`), profile photo upload with client-side compression, view-only live auction stream, dedicated Franchise Profiles, Team Comparison, and Complete Auction Results with search & filters.
- **Atomic PostgreSQL Auction Engine**:
  - Row-locked (`FOR UPDATE`) server-side RPCs (`place_bid`, `resolve_expired_lot`, `finalize_current_player`, `end_auction`) guarantee atomic player sale + purse deduction + squad assignment, prevent duplicate sales, reject expired bids, and enforce configured bid increments.
- **Server-Side Email + In-App Notification Center**:
  - Authenticated Supabase Edge Function (`send-email`) renders branded HTML + plain-text emails via Resend when `RESEND_API_KEY` is configured, and gracefully logs `in_app_only` notifications when email delivery is not configured.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, Lucide Icons
- **Backend & Realtime**: Supabase (Auth, PostgreSQL, Row Level Security, Storage, Realtime `postgres_changes`, Deno Edge Functions)
- **Testing & Linting**: Vitest, Oxlint

---

## Local Installation

```bash
npm install
cp .env.example .env.local
```

Populate `.env.local` with your Supabase project credentials:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
VITE_PUBLIC_SITE_URL=http://localhost:5173
```

> **Security Note:** Never place `SUPABASE_SERVICE_ROLE_KEY` or `RESEND_API_KEY` in `.env.local` or any `VITE_*` frontend variable.

Run locally:

```bash
npm run dev
```

Run checks:

```bash
npm run lint
npx vitest run
npm run build
```

---

## Supabase Setup & Database Migrations

Execute the SQL migration files **in exact numerical order** inside your Supabase Dashboard **SQL Editor** (or via `supabase db push`):

1. `supabase/migrations/001_initial_schema.sql` — 10 core tables (`user_profiles`, `player_registrations`, `player_profiles`, `auction_rooms`, `teams`, `auction_participants`, `team_members`, `auction_bids`, `auction_events`, `email_notifications`), triggers, and Realtime publication.
2. `supabase/migrations/002_rls_and_storage.sql` — Row Level Security policies across all 10 tables plus `player-photos` and `team-logos` storage buckets and policies.
3. `supabase/migrations/003_auction_rpcs.sql` — Core atomic RPCs for team setup, room creation, bidding, sales, and admin reviews.
4. `supabase/migrations/004_stage2_enhancements.sql` — `user_profiles` Realtime role sync, `team-logos` UPDATE storage policy, and team setup state guards.
5. `supabase/migrations/005_stage3_auction_hardening.sql` — 15s default countdown, exact configured bid increment enforcement, server-authoritative `resolve_expired_lot`, and stage reveal before bidding starts.
6. `supabase/migrations/006_stage4_completion.sql` — Atomic `end_auction` guard ensuring no active lot remains on the block and logging final spend statistics.
7. `supabase/migrations/007_stage5_security_and_templates.sql` — Budget bounds constraint, role-escalation trigger guard, profile submission notification trigger, and profile completion reminder RPC.

---

## Authentication Redirect URLs

In **Supabase Dashboard → Authentication → URL Configuration**:

- **Site URL**: `https://your-vercel-domain.vercel.app` (or `http://localhost:5173` for dev)
- **Additional Redirect URLs**:
  - `http://localhost:5173/auth`
  - `https://your-vercel-domain.vercel.app/auth`

---

## Admin (Owner) Account Setup

For security, all public registrations via `/auth` receive the `player` role. To appoint your central administrator:

1. Register an account via `/auth` in the application.
2. Run this SQL in the Supabase SQL Editor:

```sql
UPDATE public.user_profiles
SET role = 'owner'
WHERE email = 'your-admin-email@example.com';
```

3. Sign out and sign back in (or wait for the live profile update) to access `/admin`.

---

## Email Delivery Setup (Optional)

Deploy the authenticated Edge Function and configure Resend secrets on Supabase:

```bash
supabase functions deploy send-email
supabase secrets set RESEND_API_KEY=re_xxxxxxxxx GPL_EMAIL_FROM="GPL <noreply@yourdomain.com>"
```

If `RESEND_API_KEY` is omitted, notifications are preserved in `email_notifications` with status `in_app_only` and displayed in `/notifications`.

---

## Vercel Deployment

1. Push the repository to GitHub/GitLab/Bitbucket and import it into **Vercel**.
2. Framework Preset: **Vite** (`npm run build`, output directory `dist`).
3. Configure Environment Variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_PUBLIC_SITE_URL` (`https://your-vercel-domain.vercel.app`)
4. `vercel.json` is included with SPA route rewrites (`/(.*) -> /index.html`) and security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`).
