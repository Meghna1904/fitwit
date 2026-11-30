# Fitweb

A calm, beginner-friendly home training space. Short gentle sessions, five simple pathways, an
honest progression engine, a recovery journal and a quiet bit of levelling up. Everything is
bodyweight, needs no equipment beyond a wall, and starts at the easiest variation.

This is a separate site from the original dark "Solo Leveling" build: it has its own name, palette
and beginner programme, and it runs on its own ports (`5174` for the app, `8788` for the local API).

---

## What is inside

**Five gentle pathways** — upper body, legs & glutes, core, optional skills, and mobility / posture.
Each starts at the first variation (wall push-ups, doorway-assisted squats, knee planks) and only
suggests a step forward after three clean sessions.

**The restart programme** pairs a short exercise block with an easy walk. Three full-body strength days include shallow supported squats, calf raises, and glute bridges. Two easier days focus on balance and mobility.

| Day | Focus | Exercise including warm-up and breaks | Easy walk |
| --- | --- | --- | --- |
| 1 | Gentle full body | About 10 min | 10 min |
| 2 | Easy mobility | About 10 min | 10 min |
| 3 | Knees and full body | About 11 min | 11 min |
| 4 | Balance and mobility | About 11 min | 11 min |
| 5 | Full body and steady steps | About 12 min | 12 min |

Start with Day 1 on the Training page. Repeat a day as often as you need. The default schedule leaves weekends open for recovery.

**Progression engine** — rule based and deliberately slow: a new variation is only *suggested* after
three well-rated sessions that met every target across at least four days. Low form or high
difficulty blocks it; repeated strain suggests a gentler week instead. You can always accept, stay,
repeat, choose an easier variation, report discomfort or edit the targets.

**Workout mode** — one exercise per screen, technique guide, hold timer, rest timer, per-set logging,
pause, modify and skip. Every set saves immediately, and an interrupted workout resumes where it
stopped.

**Dashboard, calendar, journal, achievements** — today's gentle session, weekly consistency, streak,
pathway progress, a weekly challenge, recovery check-ins and a private record of everything you have
actually measured. Nothing is invented: no sessions means no progress.

---

## Stack

- React 19 + TypeScript (Vite) single-page client
- Hono API shared by the local Cloudflare Worker and the Vercel Function
- Neon Postgres on Vercel and D1 (SQLite) for the original Worker and local tests
- Neon Auth email and password on Vercel, with Freebuff sign-in on the original deployment
- Hand-built SVG charts and a small custom design system (light theme in `src/client/theme.css`)

```
src/shared/      domain types, exercise library, programme, progression engine, XP/achievements
src/worker/      auth seam, D1 schema + migrations, metrics/service layer, Hono API
src/client/      React app, pages, design system, charts, light theme layer
tests/           Miniflare + real D1 integration and engine tests
scripts/         dev runner, local API runtime, post-build cleanup
```

---

## Run locally

Install Node.js with npm. The project installs Bun locally as a development dependency.

```sh
npm ci
npm run dev        # http://127.0.0.1:5174
```

`npm run dev` starts two processes:

1. **Miniflare** (real `workerd`) on `127.0.0.1:8788` with a persisted local D1 database
   (`.wrangler/dev-state`), reloading on worker changes.
2. **Vite** on `127.0.0.1:5174`, proxying `/api` and `/auth` to the Worker so browser requests stay
   same-origin.

Other commands:

```sh
npm test           # Miniflare + D1 integration and progression-engine tests
npm run typecheck  # client, worker, and Vercel TypeScript projects
npm run build      # client + Worker bundle into dist/
```

---

## Data and security

All tables (profiles, settings, sessions, set logs, skill states, progression events, XP ledger,
achievements, journal, measurements) are scoped by `owner_sub`; every read and write binds the
authenticated subject. Every `/api/*` route except `/api/session` and `/api/health` requires
authentication, mutations check the request origin, and responses are `private, no-store`. The whole
account dataset can be exported as JSON from **Settings → Export all data**.

---

## Vercel

The Vercel project builds with `npm ci` and `npm run build:vercel` and serves the client from
`dist/client`. The function in `api/fitweb.ts` serves the API and the same-origin sign-in routes.

Set these server-side Vercel environment variables before deploying:

- `DATABASE_URL` is the pooled Neon Postgres connection string.
- `APP_ORIGIN` is the canonical Vercel site origin, with no trailing slash.
- `NEON_AUTH_BASE_URL` is the Neon Auth URL for the database branch.
- `NEON_AUTH_COOKIE_SECRET` is a cryptographically random secret of at least 32 characters.

Add `APP_ORIGIN` as a trusted domain in Neon Auth. Fitweb creates the training schema on the
first authenticated data request. The Vercel launch starts with an empty database and new accounts.
The earlier site can still be accessed at [Fitweb on Freebuff](https://fitweb-gje6do.freebuff.site).

---

## Safety

This is a training tool, not medical advice. Stop any movement that causes sharp pain, and never
train through pain to satisfy an app. If something hurts persistently, see a qualified professional.
