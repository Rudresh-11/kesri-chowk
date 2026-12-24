# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Marketing site plus QR table ordering for "Kesari Chowk Pure Veg", a Maharashtrian restaurant (repo name: `sonchafa`). Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + framer-motion + Supabase. Deployed on Vercel (project `kesri-chowk`, functions pinned to `dub1` in `vercel.json`, next to the eu-west-1 database). The home page `/` is ISR (rebuilt at most every 120 s from the database); `/order`, `/kitchen`, `/login`, `/admin` and `/api/*` are server-rendered.

## Commands

```bash
pnpm install
pnpm dev         # http://localhost:3000
pnpm build
pnpm lint        # eslint (next/core-web-vitals + next/typescript)
pnpm typecheck   # tsc --noEmit
pnpm test        # vitest: tests/**/*.test.ts (DB concurrency tests hit the project in .env.local)
pnpm test:db     # pgTAP: supabase/tests/database (add --remote --yes for the hosted project)
```

Use pnpm (node_modules was installed with it; `package-lock.json` is stale). The Supabase CLI is a standalone binary (v3.x) on PATH, not an npm dependency.

## QR table ordering (Supabase)

Built in phases: (1) schema/RLS/DB tests, (2) guest `/order?t=<token>`, (3) `/login` + `/kitchen`, (4) `/admin` (Today, Orders, Bookings, Reviews, Menu, Tables & QR, Sales) — all done. The home page no longer takes orders: it shows the live menu, most-ordered dishes, approved reviews and real bookings.

- Guest flows use the secret-key client (`src/lib/supabase/admin.ts`, server-only). Staff pages use `@supabase/ssr` (`src/lib/supabase/server.ts` / `browser.ts`) so RLS applies; `src/middleware.ts` refreshes the session only for `/kitchen`, `/admin`, `/login`.
- Admin changes are server actions in `src/app/admin/actions.ts` (admin check + the user's RLS client). Order activity comes from `public.order_events` (one row per placement/status change, written only by a trigger on `orders`; `/admin/orders` falls back to `created_at`/`updated_at` if the table is missing). Sales come from `public.sales_report(restaurant, from, to)` (SECURITY INVOKER, admins only, served orders only). Reviews: once an order is served the guest page (`src/app/order/RateMeal.tsx`) posts to `/api/reviews` -> `public.submit_review(order_token, …)` (one per order, served only); they stay `pending` until an admin publishes them on `/admin/reviews` (admins may update `status` only). Bookings: `Reserve.tsx` -> `/api/bookings(/availability)` -> `public.create_booking` / `booking_availability` (next 14 days, 12:00–15:00 and 19:00–22:00 every 30 min, advisory lock per slot so seats never oversell, `restaurants.booking_seats_per_slot`, max 3 upcoming per phone); staff confirm/cancel on `/admin/bookings`. `public.most_served` counts served orders over 30 days. All three functions are `service_role` only; public-site loaders are in `src/lib/site/server.ts` and return empty data (sections hide) if a table or function is missing. QR codes are SVG from the `qrcode` package (`src/lib/admin/qr.ts`); their address is `NEXT_PUBLIC_SITE_URL` or the request host.
- Staff accounts: public sign-up is off; create them with `node --env-file=.env.local scripts/add-staff.mjs <email> <admin|kitchen>`.
- Kitchen board (`src/app/kitchen/KitchenBoard.tsx`): Realtime `postgres_changes` on `orders`, refetching on every event, on the channel's `system` ok (changes only stream after it, not at `SUBSCRIBED`), on reconnect/visibility, and every 60 s. One step: every open order shows with **Mark served** / Cancel (`closeOrder` in `src/lib/kitchen/orders.ts`); changes are optimistic and go straight to the DB. The trigger allows only open (`new`, or legacy `preparing`/`ready`) -> `served`/`cancelled` (migration `one_step_orders`); anything else raises `invalid_transition`. "Add order" (`src/app/kitchen/ManualOrder.tsx` + `actions.ts`) lets staff add counter/phone orders: the server checks the staff row, looks up the table in their restaurant and calls `place_order` with a secret-key client that sends `x-order-source: <role>`, which the `order_events` trigger records. Admins also get an Admin link on the board.

- **One restaurant only: Kesari Chowk.** The schema keeps `restaurant_id` for RLS, but the app has no multi-restaurant UI; the seed restaurant id is `5eed0000-0000-4000-8000-000000000001`.
- Hosted project: `kesari-chowk` (ref `gwiczqglzckxshmnkqcs`), linked via the CLI. CLI v3 targets the local stack by default; hosted commands need `--remote` (and `--yes` to apply). Work against the hosted DB, not a local Docker stack. Never run destructive commands on it.
- Schema lives in `supabase/migrations/`; create files with `supabase migration new <name>`, never edit an applied migration. Seed: `supabase/seed.sql` (12 starter dishes, tables T1–T5).
- Money is integer paise. Orders are created only by `public.place_order(...)` (executable by `service_role` only), called from Next.js server code with `SUPABASE_SECRET_KEY`. It reads prices from the DB, locks/decrements `daily_stock` (creating today's row from `daily_portions`), rate-limits per table, and is idempotent on `idempotency_key`. Errors are raised with stable messages (`sold_out`, `invalid_table`, `rate_limited`, …).
- Status rules and "only status may change" are enforced by triggers on `orders`; cancelling restores stock once. `business_date` uses the restaurant timezone (`private.business_date`).
- RLS: anon has no table access. Staff access goes through `private.staff_restaurants(roles)`; kitchen can read orders and update `status` only; admins manage menu, tables, stock and restaurant settings. Any update of `tables.qr_token` is replaced by a fresh random token (trigger).
- Env names are in `.env.example`; real values go in `.env.local` (git-ignored). Never expose `SUPABASE_SECRET_KEY` with a `NEXT_PUBLIC_` prefix.
- Run the advisors after schema changes: `supabase db advisors --remote`.

## Architecture

- **Single page.** `src/app/page.tsx` is a server component (`revalidate = 120`) that loads `getSiteData()` (live menu, published reviews, most served) and renders the client `src/app/HomeView.tsx`, which composes `Nav`, `Hero`, `Story`, `MostOrdered`, `Menu`, `Reviews`, `Reserve`, `Gallery`, `Visit`/`Footer`. There is no cart: guests order only through table QR codes. Sections are anchored by `id` (`#top`, `#story`, `#menu`, `#reviews`, `#reserve`, `#gallery`, `#visit`) and navigation is in-page scrolling. `MostOrdered` and `Reviews` render nothing when empty. Never present invented reviews as real: `scripts/sample-reviews.mjs` adds 20 `[SAMPLE] …` reviews for previewing (the section then shows a "sample reviews" note) and `--remove` deletes them.
- **Data.** `src/data/site.ts` (`SITE`) is the single source for name, contact, address, hours, socials. Phone/email/address/hours are **placeholders** to be replaced before launch. The home menu is the live database menu (the same one guests order from); `scripts/attach-food-photos.mjs` put the `public/media` food photos on matching dishes (only where empty).
- **Hero.** `src/components/Hero.tsx` is a scroll-scrubbed video: one 24 s film (`public/media/kc-journey.mp4`, `kc-journey-m.mp4` on mobile) split into `CHAPTERS`, each owning a time slice of the film and a band of scroll height (`scroll` = viewport heights). On portrait screens it draws WebP frames on a `<canvas>` instead (`public/media/hero-m/f-000…241.webp`, 10 fps, centre 3:4 crop, loaded coarse-to-fine) because phones show a play button on `<video>`; regenerate them with `scripts/extract-hero-frames.cjs` (plays the film in Chrome and captures frames: headless seeks don't decode). Respects `prefers-reduced-motion` and falls back to chapter poster images.
- **Styling.** Design tokens are defined in `src/app/globals.css` under Tailwind v4 `@theme` (colors `teak`, `laterite`, `kesar`, `lime`, `cane`, `dusk`; fonts `display` = Fraunces, `sans` = Manrope, `mr` = Tiro Devanagari Marathi, all self-hosted via `@fontsource`). Utility classes `.display`, `.mr`, `.grain` live there too. There is no `tailwind.config` file.

## Conventions and gotchas

- **Asset paths are relative** (`"media/thali.jpg"`, not `"/media/..."`) so the static build can be hosted under a sub-path. Keep new asset references relative.
- Images use plain `<img>` (`images.unoptimized` in `next.config.ts`).
- `@/*` maps to `src/*`.
- The README's "Where things live" section mentions `src/scene/` and React Three Fiber; those no longer exist (the 3D scene was replaced by the video hero). `useWebGL` in `src/lib/hooks.ts` is currently unused.
