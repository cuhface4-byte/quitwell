# QuitWell · Addiction Recovery App

## Problem Statement
"i want to make an app that helps people quit their addictions for both pc and phone"

## User Choices
- General addictions (user-defined: smoking, alcohol, drugs, social media, gambling, etc.)
- All features included
- Optional auth — guests can use everything, signed-in users earn bonus points
- AI coach: Claude Sonnet 4.5 via Emergent LLM key (universal key)
- Design: calm, voxel/Minecraft-inspired blocky aesthetic with earthy palette, fully original (no copyrighted assets)

## Architecture
- **Backend**: FastAPI + MongoDB (motor). All routes under `/api`.
- **Auth**: JWT (HS256, 30-day exp). Optional — anonymous guests use `X-Guest-Id` header. Resources scoped by `owner_id` ("guest:<uuid>" or user UUID).
- **AI Coach**: emergentintegrations LlmChat → anthropic claude-sonnet-4-5-20250929, session=`coach-<owner_id>`, history persisted in `coach_messages` collection.
- **Frontend**: React 19 + react-router 7 + shadcn/ui + Tailwind. Custom voxel theme via CSS vars in `index.css`. CSS-only voxel grass texture (no images).
- **Fonts**: Azeret Mono (display), IBM Plex Sans (body), JetBrains Mono (mono).

## User Personas
- **Recovering user (any addiction)** — wants daily structure, a quick panic button, judgement-free coach
- **First-time visitor** — can try fully as guest, sign up later without losing data

## Core Requirements (static)
- Track multiple custom addictions with quit date, daily cost, units/day
- Realtime streak counter (days/hours/min/sec) + money-saved
- Daily check-ins with mood (1–5) and clean/slip
- Cravings log with intensity (1–10), trigger, coping strategy, resisted/slipped
- Emergency panic button → 4-7-8 breathing overlay
- AI coach chat with persistent history
- Anonymous community feed with cheers
- Achievements (9 milestones from 1 day to 1 year)
- 14-day mood bar chart (recharts)
- Optional JWT auth; guest→user data migration on signup; +50 signup bonus

## Implemented (2026-02)
- ✅ Backend: all endpoints (auth, addictions CRUD + reset, check-ins, cravings, community + cheer, AI coach + history). 19/19 backend tests pass.
- ✅ Frontend: Dashboard, Coach, Community, Login, Register pages. Nav, StreakHero, AddictionForm, BreathingOverlay, CravingDialog, CheckInDialog, Achievements, MoodChart components.
- ✅ Voxel-blocky theme with CSS-only grass pattern; responsive (mobile + desktop).
- ✅ Guest mode auto-issues `X-Guest-Id` in localStorage; signup migrates guest data.

## Iteration 2 (2026-02, 6 enhancements)
- ✅ **Rate-limit /coach/chat**: 20 msgs/hr per owner (in-memory sliding window), 429 with retry-in.
- ✅ **Per-user cheer dedupe**: `db.cheers` collection with unique compound index (post_id, owner_id). UI disables heart once cheered & fills it. `/api/community/cheered` returns user's cheered post-ids.
- ✅ **Health-recovery milestones**: `/api/health-milestones/{aid}` returns category-specific timeline (nicotine, alcohol, substances, social media, porn, gambling, sugar, other) with unlocked/locked state + minutes-until next. Frontend `HealthMilestones` component.
- ✅ **Shareable streak card**: client-side canvas → 1080×1080 PNG. Download + native Web Share API. `ShareCard` component on Dashboard.
- ✅ **PWA**: `/public/manifest.json` + `/public/sw.js` (cache-first shell, network-first API). Installable on mobile + desktop.
- ✅ **Daily reminders**:
  - Browser: `Notification API` + `setTimeout` daily schedule, stored in localStorage. Available to guests + users.
  - Email (signed-in only): Resend integration, `/api/reminders/prefs` GET/PUT + `/api/reminders/test`. Background `_reminder_loop` runs every 10min sending due reminders honoring user's timezone offset + dedupes by local day. `ReminderSettings` component with hour picker, toggles, test button.

Tests: 27/27 backend tests pass (19 iter_1 + 8 iter_2). Resend integration verified — free-tier verified-domain restriction handled gracefully.

## Iteration 3 (2026-02 · Minimalist B&W Redesign)
- Full theme rebuild: pure white surfaces, near-black foreground, 1px hairline borders, no chunky shadows.
- Fonts swapped: Bricolage Grotesque (display + body) + JetBrains Mono (numbers/labels). Dropped Azeret Mono + IBM Plex Sans + voxel grass.
- Two sparing accent colors: lime `#84CC16` for success/streak indicators, coral `#EF4444` only for the panic button + slip states. Everything else monochrome.
- Replaced all `voxel-grass` placeholders with a flat `logo-mark` (black square w/ inset white square).
- Rewrote `.blocky` utility class to be minimalist (1px border, no shadow). All shadcn components inherit via CSS vars — no data-testid changes, all tests still valid.
- Streak hero redesigned: single massive black `days` numeral, smaller hr/min/sec row below a hairline divider, animated pulse "dot" status indicator.
- All dialogs (AddictionForm, CravingDialog, CheckInDialog, BreathingOverlay) now use rounded rectangles + hairline borders + minimal active-state inversion.
- ShareCard PNG export redesigned to match: white canvas, black hairline frame, massive mono numeral, lime accent dot.
- PWA theme_color + apple-status-bar updated to `#121212`.

## Iteration 4 (2026-02 · Security + Background Push)
- ✅ **JWT_SECRET rotated** to a freshly-generated 48-byte URL-safe random value. All previously-issued tokens are invalidated; users on the old secret will be auto-logged-out.
- ✅ **Coach rate-limit moved to MongoDB** (`db.coach_hits` collection, TTL index on `created_at` with `expireAfterSeconds=3600`). Survives worker restarts and is enforced consistently across replicas.
- ✅ **AsyncIOMotorClient configured with `tz_aware=True, tzinfo=timezone.utc`** — all Mongo datetimes now read back as tz-aware to prevent naive/aware arithmetic crashes.
- ✅ **Web Push (VAPID)** — keys auto-generated (ECDSA P-256) on first startup and persisted in `db.app_config`; same key reused across restarts. New endpoints:
  - `GET  /api/push/vapid-public-key` (public)
  - `POST /api/push/subscribe` `{endpoint, keys:{auth,p256dh}}` — works for guests + users
  - `POST /api/push/unsubscribe` `{endpoint}`
  - `POST /api/push/test` (auth required) — sends a test notification
  - Integrated into `_reminder_loop` so daily reminders also fire via web push when `push_enabled=true`
- ✅ **`push_enabled` field added to `/api/reminders/prefs`** (GET + PUT).
- ✅ **Service worker (`/public/sw.js`) handles `push` + `notificationclick` events** with payload + deep-link URL support.
- ✅ **ReminderSettings UI**: new "Background push" toggle alongside the email toggle, with permission flow + test-push button.
- ✅ **ShareCard theme picker**: 5 themes (Mono, Paper, Midnight, Lime, Coral) chosen via Popover. PNG render adapts background, ink, accent, and saved-strip colors per theme.

Tests: **40/40 backend tests pass** (19 iter_1 + 7 iter_2 fast + 14 iter_4). One fast iter_2 LLM test was replaced by an equivalent 1s Mongo-seeded test in iter_4. Coach 429 message verified to render correctly post timezone-bug fix.

## Iteration 5 (2026-02 · Pro + Meditate + Steps + Dark Mode)
- ✅ **QuitWell Pro** — Stripe one-time $4.99 = 30 days Pro. Days stack on repeat purchase. `is_pro` and `pro_until` exposed on `/auth/me`. Pro page at `/pro` with feature grid + Stripe Checkout flow + polling on return. Resilient grant path: webhook writes `payment_status` from event payload directly (no callback to Stripe), polling endpoint wraps Stripe fetch in try/except and falls back to cached txn state. Idempotent via `granted_at` flag in `payment_transactions`.
- ✅ **Free-tier gates** (bypassed for Pro): 3 streaks max (HTTP 402 on 4th), 20 coach messages/hour (HTTP 429). Coach rate-limit checks `_user_is_pro` and skips entirely.
- ✅ **Dark mode** — `ThemeProvider` reads `prefers-color-scheme` or localStorage override; toggle button in Nav (sun/moon icon); dark palette defined via `.dark` class on root with semantic CSS vars adjusted for legibility.
- ✅ **/meditate** — 5 free patterns: 4·7·8, Box breathing (4-4-4-4), Coherent (5-5), Urge surf (4-phase 90s wave), Body scan (5×60s). Pure CSS animation, play/pause/reset controls. All free (no Pro gate).
- ✅ **/steps** — Phone accelerometer step counter via `DeviceMotion` (peak detection on magnitude > 1.4 with 300ms debounce); iOS-style permission flow. Desktop falls back to manual entry. Daily goal slider (2k–20k), 14-day bar chart with goal line, localStorage + server sync via `POST /api/steps` (upsert by `(owner_id, date)`).
- ✅ **ShareCard themes gated**: free users get Mono only; lock icon + Pro upsell link on other 4 themes.

Tests: **59/59 backend tests pass**. The previously-blocking billing-status 500 is fixed (now 200 with graceful degradation when upstream Stripe proxy fails to retrieve).

## Iteration 6 (2026-02 · Points · Ranks · Leaderboard)
- ✅ **Points system** with audit log (`db.points_events`): `_award_points` is the single source of truth. Atomic `$inc` on `users.bonus_points` + one event row per call. Guests are not awarded (no leaderboard for anonymous users).
- ✅ **Point events wired in:**
  - +10 daily check-in (stayed clean) · -15 (slipped)
  - +5 craving resisted · -10 caved
  - +25 daily step goal hit (idempotent per day via `db.steps.goal_awarded` flag)
  - +50 signup (existing)
- ✅ **8 ranks** Iron → Challenger with breakpoints 100/250/500/1000/2000/4000/8000. Iron min is -10000 to absorb negative balances gracefully. Each rank has its own color.
- ✅ **GET /api/me/rank** — current rank + position + next rank + progress_pct + to_next.
- ✅ **GET /api/me/points-history** — newest-first event log, default 30, max 200.
- ✅ **GET /api/leaderboard?limit=N** — top N users by points (max 200), sorted DESC, returns position + display_name + rank info.
- ✅ **`/leaderboard` page** with hero rank card, top-100 list (highlights "you"), rank-color bars + progress, points-rules legend.
- ✅ **`RankCard`** widget on Dashboard with progress + last 5 point events.
- ✅ **`/steps` updated** to send `goal` in POST and surface "+25 points · goal hit" toast.

Tests: **81/81 backend tests pass** (19 baseline + 7 iter2 fast + 14 iter4 + 19 iter5 + 22 iter6).

## Iteration 7 (2026-02 · Streak Milestones · Filters · Rank-Up Overlay)
- ✅ **Streak milestones**: +100 pts at 7, 30, 90, and 365 days clean per addiction. Idempotent via `db.streak_milestones` (unique compound index on `user_id+addiction_id+days`). Awarded on `POST /checkins` (stayed_clean=true) AND on lazy backfill via `POST /addictions/{aid}/check-milestones`. Dashboard auto-calls backfill whenever active addiction changes.
- ✅ **Leaderboard filters**: `?period=all|week|month` (week/month aggregate from `db.points_events` deltas in window) + `?rank=<key>` (filters by user's CURRENT lifetime rank tier). `points_events.created_at` migrated from ISO string → tz-aware datetime to enable Mongo aggregation. `/leaderboard` page now has period tabs + rank-color tier chips.
- ✅ **Animated rank-up overlay** (`RankUpWatcher`): tracks rank key across renders/focus events via `localStorage`. When the user crosses a tier boundary, fires a celebratory portal-rendered overlay with:
  - Confetti (24 colored squares, falling animation)
  - Big animated rank badge (pop + rotate keyframe)
  - Gradient shine on rank label text
  - Backdrop blur + dismiss button
- ✅ **Indexes** added: `streak_milestones.uniq_user_addiction_days`, `points_events.points_events_created`.

Tests: **92/92 backend tests pass** (19 + 7 + 14 + 19 + 22 + 11).

## Iteration 8 (2026-02 · Rank Divisions)
- ✅ **LoL-style divisions** (V → I) per tier. Lowest in tier is `V`, highest is `I`. "Challenger" renamed to "Enlightenment".
- ✅ Backend `rank_for_points` returns `division`, `label_full` ("Iron V", "Gold II", etc.); frontend `Rank`, `RankCard`, `Nav` pill, `Leaderboard`, `RankUpWatcher` render divisions.

## Iteration 9 (2026-02 · Sound, Music, Settings, Missed Check-in Penalty)
- ✅ **Missed check-in penalty**: -20 pts per missed day (cap 7 days). New `_apply_inactivity_penalty(user)` runs on every `/api/auth/me` call. Tracks `user.last_penalty_eval_date` for idempotency. Skips users with 0 addictions. Today is grace (not penalised). Returns `penalty_applied` + `penalty_days` in `UserOut` for UI toast.
- ✅ **Sound effects** via Web Audio API (zero-asset, no copyright): subtle button-click delegate on all `<button>` elements; check-in `ding`; craving-resisted `success` chime; craving-slipped soft `sad` descent; rank-up `fanfare` arpeggio. SFX gain governed by `master_volume` × `sfx_volume`.
- ✅ **Chill BGM** — 4 procedural royalty-free tracks generated in browser: `lofi` (slow arpeggio + bass), `ambient` (slow drones), `forest` (wind, pad, random bird chirps), `rain` (filtered pink noise). Toggleable, music volume slider. Track picker shows on enable.
- ✅ **`/settings` page** with sections: Audio, Appearance (theme toggle), Privacy (display-name privacy toggle → leaderboard renders "Anonymous"), Daily reminders (re-uses ReminderSettings), Account (change password, export-as-JSON, delete-account).
- ✅ **New backend endpoints**:
  - `GET/PUT /api/me/settings` (display_name_private, sfx_*, music_*, master_volume, music_track).
  - `POST /api/auth/change-password` (validates old, min-6 new).
  - `GET /api/me/export` (full user data JSON download).
  - `POST /api/auth/delete-account` (password-confirmed, wipes 14 collections).
- ✅ **Leaderboard privacy**: when `user_settings.display_name_private=true`, `display_name` is set to "Anonymous" and `is_anonymous: true`.
- ✅ Tests: **iteration_9** 14/14 new backend tests pass; frontend Playwright smoke verifies all settings testids + music tracks reveal + SFX previews fire with 0 JS errors.

## Backlog / Next Tasks
- **P1**: Verify a Resend sender domain so daily emails reach any user.
- **P2**: Refactor `/app/backend/server.py` (now ~1500 lines) into routers (auth, billing, leaderboard, recovery, push, settings).
- **P2**: Migrate `checkins.created_at` from ISO string → datetime (matches points_events) so `_apply_inactivity_penalty` can use `$gte/$lt` instead of `$regex`.
- **P2**: Make `/me/settings` PUT accept partial updates (Optional fields) for clean PATCH semantics.
- **P3**: Legacy data migration to ensure all users get points_events backfilled for week/month leaderboards.
- **P3**: Pre-existing iter6 rank tests need updating to use "enlightenment" instead of "challenger".
