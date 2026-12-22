# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Marketing site plus QR table ordering for "Kesari Chowk Pure Veg", a Maharashtrian restaurant (repo name: `sonchafa`). Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + framer-motion + Supabase. Deployed on Vercel (project `kesri-chowk`, functions pinned to `dub1` in `vercel.json`, next to the eu-west-1 database). The home page `/` is still prerendered static; `/order`, `/kitchen`, `/login` and `/api/*` are server-rendered.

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

Built in phases: (1) schema/RLS/DB tests, (2) guest `/order?t=<token>`, (3) `/login` + `/kitchen`, (4) `/admin` (Today, Orders, Menu, Tables & QR, Sales) — all done.

- Guest flows use the secret-key client (`src/lib/supabase/admin.ts`, server-only). Staff pages use `@supabase/ssr` (`src/lib/supabase/server.ts` / `browser.ts`) so RLS applies; `src/middleware.ts` refreshes the session only for `/kitchen`, `/admin`, `/login`.
- Admin changes are server actions in `src/app/admin/actions.ts` (admin check + the user's RLS client). Order activity comes from `public.order_events` (one row per placement/status change, written only by a trigger on `orders`; `/admin/orders` falls back to `created_at`/`updated_at` if the table is missing). Sales come from `public.sales_report(restaurant, from, to)` (SECURITY INVOKER, admins only, served orders only). QR codes are SVG from the `qrcode` package (`src/lib/admin/qr.ts`); their address is `NEXT_PUBLIC_SITE_URL` or the request host.
- Staff accounts: public sign-up is off; create them with `node --env-file=.env.local scripts/add-staff.mjs <email> <admin|kitchen>`.
- Kitchen board (`src/app/kitchen/KitchenBoard.tsx`): Realtime `postgres_changes` on `orders`, refetching on every event, on the channel's `system` ok (changes only stream after it, not at `SUBSCRIBED`), on reconnect/visibility, and every 60 s. Status changes are optimistic and go straight to the DB (triggers reject bad transitions with `invalid_transition`). "Add order" (`src/app/kitchen/ManualOrder.tsx` + `actions.ts`) lets staff add counter/phone orders: the server checks the staff row, looks up the table in their restaurant and calls `place_order` with a secret-key client that sends `x-order-source: <role>`, which the `order_events` trigger records. Admins also get an Admin link on the board.

- **One restaurant only: Kesari Chowk.** The schema keeps `restaurant_id` for RLS, but the app has no multi-restaurant UI; the seed restaurant id is `5eed0000-0000-4000-8000-000000000001`.
- Hosted project: `kesari-chowk` (ref `gwiczqglzckxshmnkqcs`), linked via the CLI. CLI v3 targets the local stack by default; hosted commands need `--remote` (and `--yes` to apply). Work against the hosted DB, not a local Docker stack. Never run destructive commands on it.
- Schema lives in `supabase/migrations/`; create files with `supabase migration new <name>`, never edit an applied migration. Seed: `supabase/seed.sql` (12 `[SAMPLE]` items, tables T1–T5).
- Money is integer paise. Orders are created only by `public.place_order(...)` (executable by `service_role` only), called from Next.js server code with `SUPABASE_SECRET_KEY`. It reads prices from the DB, locks/decrements `daily_stock` (creating today's row from `daily_portions`), rate-limits per table, and is idempotent on `idempotency_key`. Errors are raised with stable messages (`sold_out`, `invalid_table`, `rate_limited`, …).
- Status rules and "only status may change" are enforced by triggers on `orders`; cancelling restores stock once. `business_date` uses the restaurant timezone (`private.business_date`).
- RLS: anon has no table access. Staff access goes through `private.staff_restaurants(roles)`; kitchen can read orders and update `status` only; admins manage menu, tables, stock and restaurant settings. Any update of `tables.qr_token` is replaced by a fresh random token (trigger).
- Env names are in `.env.example`; real values go in `.env.local` (git-ignored). Never expose `SUPABASE_SECRET_KEY` with a `NEXT_PUBLIC_` prefix.
- Run the advisors after schema changes: `supabase db advisors --remote`.

## Architecture

- **Single page.** `src/app/page.tsx` is a client component that composes every section (`Nav`, `Hero`, `Story`, `Menu`, `Reserve`, `Gallery`, `Visit`/`Footer`, `CartDrawer`) inside `CartProvider`. Sections are anchored by `id` (`#top`, `#story`, `#menu`, `#reserve`, `#gallery`, `#visit`) and navigation is in-page scrolling.
- **Data.** `src/data/site.ts` (`SITE`) is the single source for name, contact, address, hours, socials. Phone/email/address/hours are **placeholders** to be replaced before launch. `src/data/menu.ts` holds `CATEGORIES` and `MENU` (prices in INR; `Dish` type with optional Marathi name `nameMr`, `heat`, `jain`, `signature`, `image`).
- **Mock backend.** `src/lib/api.ts` is a mock service layer (`placeOrder`, `getAvailability`, `createReservation`, plus `totals()` with GST 5% and ₹40 delivery fee). The UI already `await`s these with real request/response types, so wiring a real backend means replacing only the function bodies. (This is the marketing page's cart; QR table ordering is separate and real, see below.)
- **Cart.** `src/lib/cart.tsx` is a React context storing `{ dishId: qty }` (capped at 20), persisted to `localStorage` under `kesari-chowk-cart-v1`; lines are derived by joining against `MENU`. `useCart()` throws outside the provider. Cart drawer open/close state also lives here.
- **Hero.** `src/components/Hero.tsx` is a scroll-scrubbed video: one 24 s film (`public/media/kc-journey.mp4`, `kc-journey-m.mp4` on mobile) split into `CHAPTERS`, each owning a time slice of the film and a band of scroll height (`scroll` = viewport heights). Respects `prefers-reduced-motion` and falls back to chapter poster images.
- **Styling.** Design tokens are defined in `src/app/globals.css` under Tailwind v4 `@theme` (colors `teak`, `laterite`, `kesar`, `lime`, `cane`, `dusk`; fonts `display` = Fraunces, `sans` = Manrope, `mr` = Tiro Devanagari Marathi, all self-hosted via `@fontsource`). Utility classes `.display`, `.mr`, `.grain` live there too. There is no `tailwind.config` file.

## Conventions and gotchas

- **Asset paths are relative** (`"media/thali.jpg"`, not `"/media/..."`) so the static build can be hosted under a sub-path. Keep new asset references relative.
- Images use plain `<img>` (`images.unoptimized` in `next.config.ts`).
- `@/*` maps to `src/*`.
- The README's "Where things live" section mentions `src/scene/` and React Three Fiber; those no longer exist (the 3D scene was replaced by the video hero). `useWebGL` in `src/lib/hooks.ts` is currently unused.
