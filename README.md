# Kesari Chowk Pure Veg — website and QR table ordering

Next.js 15 (App Router) + TypeScript + Tailwind v4 + Supabase (Postgres, Auth, Realtime, Storage). Hosted on Vercel.

| Page | Who | What |
| --- | --- | --- |
| `/` | Everyone | The restaurant's website (scroll-driven video hero, menu, story, visit). |
| `/order?t=<token>` | Guests, from a table's QR code | Menu, cart, place an order, live status. No login. Pay at the counter. |
| `/kitchen` | Kitchen staff and admins | Live board: New, Preparing, Ready. |
| `/admin` | Admins | Today (pause ordering, portions), Menu, Tables & QR codes, Sales. |
| `/login` | Staff | Email and password. There is no public sign-up. |

## Run it locally

```bash
pnpm install
cp .env.example .env.local   # then fill in the three values (see below)
pnpm dev                     # http://localhost:3000
```

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test` (unit, API, Realtime and concurrency tests against the database in `.env.local`), `pnpm test:db --remote --yes` (database tests on the hosted project; needs Docker).

## Supabase setup

One Supabase project holds everything. Install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), then:

1. **Link the project:** `supabase login`, then `supabase link --project-ref <project-ref>`.
2. **Create the schema:** `supabase db push --remote --yes` applies `supabase/migrations/` (tables, row-level security, `place_order`, the sales report, Realtime, the `menu-images` storage bucket).
3. **Seed it once:** paste `supabase/seed.sql` into the dashboard's SQL editor and run it. It creates Kesari Chowk, tables T1 to T5 and 12 dishes marked `[SAMPLE]`. Replace the sample dishes from `/admin/menu`.
4. **Turn off public sign-up:** Dashboard → Authentication → Sign In / Providers → switch off "Allow new users to sign up". Staff accounts are created with the script below.
5. **Get the keys:** Dashboard → Project Settings → API Keys. Put them in `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`: the project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the publishable key (`sb_publishable_…`), safe in the browser
   - `SUPABASE_SECRET_KEY`: the secret key (`sb_secret_…`). Server only: never give it a `NEXT_PUBLIC_` name and never commit it.
6. After any schema change, run `supabase db advisors --remote` and fix what it reports.

## The first admin

Sign-up is off, so create staff accounts from your machine:

```bash
node --env-file=.env.local scripts/add-staff.mjs owner@example.com admin
node --env-file=.env.local scripts/add-staff.mjs cook@example.com kitchen
```

The script prints a random password once; hand it over in person. Running it again for an existing email only changes the role; add `--reset-password` to issue a new password.

- **Admins** can do everything: menu, portions, pausing orders, tables and QR codes, sales, and the kitchen board.
- **Kitchen staff** can only see orders and move them along (or cancel them).

## Deploying to Vercel

1. Import the GitHub repository in Vercel (framework: Next.js, no other settings).
2. Add the three environment variables above for Production and Preview.
3. Optional: `NEXT_PUBLIC_SITE_URL` (for example `https://order.kesarichowk.in`) fixes the address printed in QR codes. Without it, QR codes use the address the admin page was opened on, so open `/admin/tables` on the final domain before printing.
4. `vercel.json` runs the server code in `dub1` (Dublin), next to a Supabase project in eu-west-1. If the Supabase project is in another region, change it to the nearest Vercel region.
5. Every push to `main` deploys to production.

## Day to day

1. **Before opening:** on `/admin`, check "Taking orders" is on and set today's portions for anything limited.
2. **In the kitchen:** open `/kitchen` on the tablet, sign in, tap **Start shift** (turns on the sound and keeps the screen awake). New orders ring and appear in New.
3. **Guests** scan the QR code on their table, order, and watch the status on their phone. They pay at the counter.
4. **A QR code is lost or copied:** `/admin/tables` → **New QR code** on that table, then print and replace it. The old code stops working at once.
5. **After closing:** `/admin/sales` shows the day's served orders, GST and best sellers.

## Where things live

- `src/app/order`, `src/app/api/orders`: guest ordering (server code uses the secret key; prices always come from the database).
- `src/app/kitchen`, `src/app/admin`, `src/app/login`: staff pages (signed-in Supabase client, so row-level security applies).
- `src/lib/qr`, `src/lib/kitchen`, `src/lib/admin`, `src/lib/supabase`: shared logic and Supabase clients. `src/middleware.ts` keeps staff sessions fresh.
- `supabase/migrations`: the database. `supabase/tests/database`: pgTAP tests. `tests/`: Vitest tests.
- `src/data/site.ts`: name, phone, address, hours for the website (**placeholders, replace before launch**). `src/data/menu.ts`: the website's menu section (separate from the ordering menu in the database).
- `src/components/Hero.tsx`: the scroll-scrubbed video hero (`public/media/kc-journey*.mp4`).
- `src/lib/api.ts`: mock functions behind the website's own cart and reservation form (not the QR ordering).
