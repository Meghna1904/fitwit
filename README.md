# Fitwit

A beginner-friendly home training space with a 28-workout journey, five skill pathways, a recovery
journal, and optional practice. The programme uses bodyweight movements with a sturdy chair and a wall.

This is a separate site from the original dark "Solo Leveling" build: it has its own name, palette
and beginner programme, and it runs on its own ports (`5174` for the app, `8788` for the local API).

---

## What is inside

**Five gentle pathways** — upper body, legs & glutes, core, optional skills, and mobility / posture.
Each starts at the first variation (wall push-ups, doorway-assisted squats, knee planks) and only
suggests a step forward after three clean sessions.

**The beginner journey** alternates whole-body strength with lighter mobility and balance sessions.
An easy walk is optional and separate from the workout.

| Workout days | Phase | Approximate duration |
| --- | --- | --- |
| 1–7 | Activation | 5–7 min |
| 8–14 | Foundation | 8–10 min |
| 15–21 | Strength | 12–15 min |
| 22–28 | Endurance | 15–20 min |

Start with Day 1 on any date. The next day unlocks after saving every prescribed set in the current
workout. You can reduce reps or hold times within a set. Partial workouts, the optional three-minute
minimum workout, and skill practice count towards weekly activity. The programme stays at its current
day until that day's prescribed session is complete.

Fitwit recommends a recovery day after three consecutive active days and on weekends after three
workouts in the current Monday-to-Sunday week. You can log recovery or choose to train anyway. An
optional daily check-in and recent training ratings can suggest an easier workout or recovery.

The programme roadmap adds Build (days 29–56, about 15–25 minutes), Advance (days 57–84, about
20–30 minutes), and Continuous training (day 85 onward). After Day 28, Fitwit reviews logged
workouts, duration, consistency, records, and exercise improvements. It recommends moving on,
extending the stage, or prioritising recovery. You choose when to start Build. Day 29 is a familiar
bridge workout. Later prescriptions and continuous workout generation are reserved for a future update,
with easier repeats and skill practice available in the meantime.

**Progression engine** — rule based and deliberately slow: a new variation is only *suggested* after
three well-rated sessions that met every target across at least four days. Low form or high
difficulty blocks it; repeated strain suggests a gentler week instead. You can always accept, stay,
repeat, choose an easier variation, report discomfort or edit the targets.

**Workout mode** — one exercise per screen, technique guide, hold timer, rest timer, per-set logging,
pause, modify and skip. Every set saves immediately, and an interrupted workout resumes where it
stopped.

**Status, calendar, journal, achievements** — the next workout, four-phase programme progress, weekly
consistency, actual workout and recovery dates, recovery check-ins, and separate records and rewards.
The sign-in screen and navigation include a browser-persisted dark mode toggle.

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

Development and build commands fetch the original Clash Display and Satoshi variable WOFF2 files
from Fontshare on first use and serve them locally. Fontshare's [ITF Free Font License](public/fonts/FFL.txt)
is included. The downloaded binaries are excluded from source control.

```sh
npm ci
npm run dev        # http://127.0.0.1:5174
```

Open `/dev/illustrations` on the Vite development server to inspect all beginner programme SVGs,
their key poses, and the movement controls in either theme.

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

Journey tracking adds `journey_sessions` and `journey_recovery_days` to the existing schema. Each new
workout stores its prescription so it can resume after interruption. Programme credit is recorded
atomically with completion, with one counted workout per account and programme day. Older workouts
remain in history, and older sessions already in progress can still be finished.

Stage transitions and post-foundation workouts use additive tables. The lifetime workout-day count
uses completed activity across all recorded stages and the older workouts. Stage progress counts
completed prescriptions independently from easier repeats, partial workouts, and recovery days.

---

## Vercel

The Vercel project builds with `npm ci` and `npm run build:vercel` and serves the client from
`dist/client`. The function in `api/fitweb.ts` serves the API and the same-origin sign-in routes.

Set these server-side Vercel environment variables before deploying:

- `DATABASE_URL` is the pooled Neon Postgres connection string.
- `APP_ORIGIN` is the canonical Vercel site origin, with no trailing slash.
- `NEON_AUTH_BASE_URL` is the Neon Auth URL for the database branch.
- `NEON_AUTH_COOKIE_SECRET` is a cryptographically random secret of at least 32 characters.

Add `APP_ORIGIN` as a trusted domain in Neon Auth. Fitwit creates the training schema on the
first authenticated data request. The Vercel launch starts with an empty database and new accounts.
The earlier site can still be accessed at [the original Freebuff site](https://fitweb-gje6do.freebuff.site).

---

## Safety

This is a training tool, not medical advice. Stop any movement that causes sharp pain, and never
train through pain to satisfy an app. If something hurts persistently, see a qualified professional.
