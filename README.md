# ⚡ PulseGrid Daily — Optical Circuit Puzzle for Reddit (Devvit Web)

**PulseGrid** is a bite-sized, zero-friction daily optical circuit puzzle built natively for Reddit with **Devvit Web** (`@devvit/web`, React 19, Hono, Redis, Tailwind CSS v4).

Every day at **00:00 UTC**, every Redditor gets the exact same 6×6 optical circuit board—mathematically verified via an exact bitmask BFS solver so every daily puzzle has a proven optimal **Par** (`3–6` flips), an active prism beam split, 2–3 target cores, and 1–2 overload hazards.

## Features
- **Instant Inline Feed Splash (`splash.tsx`)**: Displays today's live miniature optical circuit, Day `#NNN`, Par badge, live Redis solver count, and your daily streak (`🔥`) right inside the Reddit feed before launching full-screen (`requestExpandedMode`).
- **Tactile 6×6 Optical Ray-Traced Board**: Tap mirrors (`/` ↔ `\`) for smooth animated reflections, split beams perpendicularly through purple prisms (`💎`), energize all green target cores (`🟩`) simultaneously, and avoid red overload hazards (`🟥`).
- **Exact Bitmask BFS Par & Hint Engine (`src/shared/engine.ts`)**: Deterministic Mulberry32 daily puzzle generator verified across 100+ consecutive days with zero duplicates, exact minimum-flip Par, and optimal 1-step BFS hints.
- **Anti-Cheat Server Verification & Redis Community Layer (`src/server/routes/api.ts`)**:
  - Re-runs `traceBeams()` server-side on `POST /api/submit` before recording any score.
  - Persists daily Top-10 Leaderboard (fewest flips, tie-broken by fastest seconds), community flip distribution histogram, exact daily percentile, and consecutive-day user streaks in Redis.
- **1-Click Spoiler-Free Comment Sharing**: Posts a crisp spoiler-free emoji energy heatmap (`⚡ PulseGrid #NNN`) directly into the post's Reddit comments via `reddit.submitComment()`, rate-limited to once per day per user.
- **14-Day Daily Archive**: Play today's board or catch up on any of the past 14 daily circuits.

## Local Verification

```bash
npm install
npm run test:unit   # 100-day uniqueness, exact BFS Par, hint & share verification
npm run test:types  # Strict TypeScript build check
npm run lint        # ESLint check
npm run build       # Devvit Web client + server production build
```

## Deploy to Reddit Devvit

```bash
npx devvit login
npx devvit upload
```

## License

MIT — built by Otofu Dev (`@oppo2357` / `u/Offcanon_art`).
