# Kesari Chowk Pure Veg — website

Next.js 15 + TypeScript + Tailwind v4 + React Three Fiber. Static export (`out/`).

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # static site in out/
```

## Where things live
- `src/scene/Restaurant.tsx` — the 3D restaurant, modelled from the reference videos (layout constants in `DIM`).
- `src/scene/Scenes.tsx` — hero scroll-dive camera and the Explore orbit/viewpoint rig. Stops are in `src/scene/viewpoints.ts`.
- `src/data/site.ts` — name, phone, address, hours (**placeholders, replace before launch**).
- `src/data/menu.ts` — menu and prices.
- `src/lib/api.ts` — mock service layer (`placeOrder`, `getAvailability`, `createReservation`). Swap these bodies for real API calls; the UI already awaits them.
- `public/media/` — Higgsfield renders (courtyard still + dolly video, food stills) and graded frames from the client videos.

## Backend later
Orders, reservations, payments and auth are UI-only. Add a route handler or external API, then replace the functions in `src/lib/api.ts`. Remove `output: "export"` from `next.config.ts` if you add server routes.

## Hosting the static build under a sub-path
`python3 scripts/relativize.py out`, then rename `out/_next` to `out/n` and replace `./_next/` with `./n/` in `out/index.html` and the webpack chunk (only needed for hosts that reserve `_`-prefixed paths). Normal hosting (Vercel, Netlify, Nginx) needs none of this.
