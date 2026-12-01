import { isSameOriginRequest } from '@freebuff/auth'
import type { FreebuffUser } from '@freebuff/auth'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { EASY_WALK_ID, PROGRAM } from '../shared/program.js'
import { FOUNDATION_STAGE, JOURNEY_DAYS, MINIMUM_WORKOUT, completedPrescription, nextProgrammeStage } from '../shared/journey.js'
import { buildJourney, loadStageReview } from './journey.js'
import { SKILLS, exerciseById } from '../shared/catalog.js'
import { levelForXp, sessionXp } from '../shared/xp.js'
import { defaultTargetsFor } from '../shared/progression.js'
import type {
  Bootstrap,
  ProgrammeStage,
  SessionSummary,
  WorkoutSession,
} from '../shared/types.js'
import { appOrigin, currentUser, isLocalPreview, type Env } from './auth.js'
import type { Database } from './database.js'
import {
  ensureSchema,
  ensureUser,
  JOURNEY_WORKOUTS,
  mapJournal,
  mapSession,
  mapSet,
  parseSchedule,
  type SessionRow,
} from './db.js'
import {
  buildAnalytics,
  buildCalendar,
  buildDashboard,
  journalViews,
  loadContext,
  localKey,
  measurementViews,
  recoveryAdvice,
  settleAchievements,
  skillViews,
  validateTodayKey,
  weeklyChallengeView,
} from './metrics.js'

type AppContext = {
  Bindings: Env
  Variables: { user: FreebuffUser; db: Database }
}
type Authenticate = (request: Request, env: Env) => Promise<FreebuffUser | null>

const sessionWithJourney = `SELECT s.*, j.kind AS journey_kind, j.workout_json AS journey_workout_json,
  j.counted AS journey_counted, j.log_version AS journey_log_version, j.storage AS journey_storage FROM sessions s
  LEFT JOIN ${JOURNEY_WORKOUTS} j ON j.session_id = s.id AND j.owner_sub = s.owner_sub`

const currentStage = `COALESCE((SELECT to_stage FROM journey_stage_transitions
  WHERE owner_sub = ? ORDER BY entered_at DESC LIMIT 1), 'foundation')`

function workoutTable(storage: SessionRow['journey_storage']) {
  return storage === 'stage' ? 'journey_stage_sessions' : 'journey_sessions'
}

function lockWorkoutWrites(db: Database, sub: string) {
  // This row is created during authentication. Lock it before checking mutable workout state.
  return db.prepare('UPDATE settings SET updated_at = updated_at WHERE owner_sub = ?').bind(sub)
}

function updateWorkoutLogVersion(db: Database, sessionId: string, sub: string, storage: SessionRow['journey_storage']) {
  return db.prepare(`UPDATE ${workoutTable(storage)} SET log_version = log_version + 1
    WHERE session_id = ? AND owner_sub = ?
    AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND owner_sub = ? AND status = 'active')`)
    .bind(sessionId, sub, sessionId, sub)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function int(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const rounded = Math.round(value)
  return rounded >= min && rounded <= max ? rounded : null
}

function optionalFloat(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value >= min && value <= max ? Math.round(value * 10) / 10 : null
}

function todayUtcKey(): string {
  // Workers run in UTC; never fall back to the host's local day.
  return new Date().toISOString().slice(0, 10)
}

function clientDate(c: { req: { query: (key: string) => string | undefined } }): {
  tzOffset: number
  today: string
} {
  const tzRaw = Number(c.req.query('tz') ?? 0)
  const tzOffset = Number.isFinite(tzRaw) ? Math.max(-840, Math.min(840, Math.round(tzRaw))) : 0
  const today = validateTodayKey(c.req.query('today')) ?? todayUtcKey()
  return { tzOffset, today }
}

/** Tests can inject identities; production always uses the Freebuff SDK. */
export function createApp(authenticate: Authenticate = currentUser) {
  const app = new Hono<AppContext>()

  app.get('/api/health', (c) => c.json({ ok: true }))

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    await next()
  })
  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 950_000,
      onError: (c) => c.json({ error: 'Request is too large.' }, 413),
    }),
  )

  app.get('/api/session', async (c) =>
    c.json({
      user: await authenticate(c.req.raw, c.env),
      mode: c.env.MANAGED_AUTH
        ? 'neon'
        : isLocalPreview(c.req.raw, c.env)
        ? 'local'
        : c.env.FREEBUFF_CLIENT_ID && c.env.APP_ORIGIN
          ? 'freebuff'
          : 'setup',
      database: Boolean(c.env.DB),
    }),
  )

  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/session') return next()
    const user = await authenticate(c.req.raw, c.env)
    if (!user) return c.json({ error: 'Sign in required.' }, 401)
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      const origin = appOrigin(c.req.raw, c.env)
      if (!origin || !isSameOriginRequest(c.req.raw, origin))
        return c.json({ error: 'Cross-origin request refused.' }, 403)
    }
    if (!c.env.DB)
      return c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      )
    await ensureSchema(c.env.DB)
    await ensureUser(c.env.DB, user)
    c.set('user', user)
    c.set('db', c.env.DB)
    return next()
  })

  async function bootstrap(c: Context<AppContext>): Promise<Bootstrap> {
    const db = c.get('db')
    const user = c.get('user')
    const { tzOffset, today } = clientDate(c)
    const now = Date.now()
    const ctx = await loadContext(db, user.sub, now, tzOffset, today)
    const settled = await settleAchievements(db, ctx)
    if (settled.xpEarned) {
      ctx.xp += settled.xpEarned
      for (const achievement of settled.newAchievements)
        if (achievement.unlockedAt) ctx.unlocked.set(achievement.id, achievement.unlockedAt)
    }
    const journey = buildJourney(ctx)
    if (journey.stage.total !== null && journey.stage.completed === journey.stage.total)
      journey.review = await loadStageReview(db, ctx, journey.stage)
    const dashboard = buildDashboard(ctx, journey)
    let activeSession: WorkoutSession | null = null
    if (ctx.activeSession) {
      const rows = await db
        .prepare(
          'SELECT id, session_id, exercise_id, set_index, reps, hold_seconds, difficulty, form, created_at FROM set_logs WHERE session_id = ? AND owner_sub = ? ORDER BY exercise_id, set_index',
        )
        .bind(ctx.activeSession.id, user.sub)
        .all<Parameters<typeof mapSet>[0]>()
      activeSession = { ...ctx.activeSession, sets: rows.results.map(mapSet) }
    }
    return {
      dashboard,
      plan: {
        days: JOURNEY_DAYS,
        schedule: ctx.schedule,
        weeklyGoal: ctx.weeklyGoal,
      },
      skills: skillViews(ctx),
      activeSession,
      journal: journalViews(ctx),
      measurements: measurementViews(ctx),
      journey,
    }
  }

  app.get('/api/bootstrap', async (c) => c.json(await bootstrap(c)))

  app.get('/api/analytics', async (c) => {
    const { tzOffset, today } = clientDate(c)
    const ctx = await loadContext(c.get('db'), c.get('user').sub, Date.now(), tzOffset, today)
    return c.json(buildAnalytics(ctx))
  })

  app.get('/api/calendar', async (c) => {
    const month = c.req.query('month')
    if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      return c.json({ error: 'Select a valid month.' }, 400)
    const { tzOffset } = clientDate(c)
    return c.json(await buildCalendar(c.get('db'), c.get('user').sub, month, tzOffset))
  })

  app.get('/api/exercises/:id/history', async (c) => {
    const exercise = exerciseById(c.req.param('id'))
    if (!exercise) return c.json({ error: 'Exercise not found.' }, 404)
    const rows = await c
      .get('db')
      .prepare(
        `SELECT l.id, l.session_id, l.exercise_id, l.set_index, l.reps, l.hold_seconds,
                l.difficulty, l.form, l.created_at, s.started_at AS session_started_at
         FROM set_logs l JOIN sessions s ON s.id = l.session_id AND s.owner_sub = l.owner_sub
         WHERE l.owner_sub = ? AND l.exercise_id = ? AND s.status = 'completed'
         ORDER BY s.started_at DESC LIMIT 400`,
      )
      .bind(c.get('user').sub, exercise.id)
      .all<Parameters<typeof mapSet>[0] & { session_started_at: number }>()
    const grouped = new Map<string, typeof rows.results>()
    for (const row of rows.results) {
      const list = grouped.get(row.session_id) ?? []
      list.push(row)
      grouped.set(row.session_id, list)
    }
    const points = [...grouped.values()].map((sets) => {
      const rated = sets.filter((set) => set.difficulty !== null && set.form !== null)
      return {
        date: sets[0]!.session_started_at,
        sessionId: sets[0]!.session_id,
        bestReps: Math.max(...sets.map((set) => set.reps), 0),
        bestHold: Math.max(...sets.map((set) => set.hold_seconds), 0),
        sets: sets.length,
        difficulty: rated.length
          ? Math.round(
              rated.reduce((total, set) => total + (set.difficulty ?? 0), 0) /
                rated.length,
            )
          : null,
        form: rated.length
          ? Math.round(
              rated.reduce((total, set) => total + (set.form ?? 0), 0) / rated.length,
            )
          : null,
      }
    })
    return c.json({ exercise, points })
  })

  app.post('/api/sessions', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body))
      return c.json({ error: 'Choose a workout.' }, 400)
    const kind = body.kind
    if (kind !== undefined && kind !== 'programme' && kind !== 'minimum' && kind !== 'skill' && kind !== 'repeat')
      return c.json({ error: 'Choose a workout.' }, 400)
    const db = c.get('db')
    const sub = c.get('user').sub
    const findActive = () => db.prepare(
      `${sessionWithJourney} WHERE s.owner_sub = ? AND s.status = 'active' ORDER BY s.started_at DESC LIMIT 1`,
    ).bind(sub).first<SessionRow>()
    async function resume(existing: SessionRow) {
      const rows = await db.prepare('SELECT * FROM set_logs WHERE session_id = ? AND owner_sub = ?')
        .bind(existing.id, sub).all<Parameters<typeof mapSet>[0]>()
      return c.json({ session: { ...mapSession(existing), sets: rows.results.map(mapSet) }, resumed: true })
    }

    const existing = await findActive()
    if (existing) return resume(existing)

    const now = Date.now()
    const { tzOffset } = clientDate(c)
    const today = localKey(now, tzOffset)
    const dayStart = Date.parse(`${today}T00:00:00Z`) + tzOffset * 60_000
    const dayEnd = dayStart + 86_400_000
    // The legacy request body remains supported for older clients and does not earn journey credit.
    let day = PROGRAM.find((entry) => entry.index === body.dayIndex)
    let stage: ProgrammeStage = FOUNDATION_STAGE
    if (kind) {
      const context = await loadContext(db, sub, now, tzOffset, today)
      const journey = buildJourney(context)
      stage = journey.stage
      if (journey.workedOutToday) return c.json({ error: 'You’ve already trained today. Your next workout will be ready tomorrow.' }, 409)
      if (journey.recommendation.kind === 'recovery' && body.overrideRecovery !== true)
        return c.json({ error: 'Today is recommended for recovery. Choose to train anyway to continue.' }, 409)
      if (kind === 'programme' && (!journey.nextDay || journey.nextDay.index !== body.dayIndex))
        return c.json({ error: 'Your next programme day has changed. Refresh to see your progress.' }, 409)
      if (kind === 'skill') {
        const skill = SKILLS.find((entry) => entry.id === body.skillId)
        const state = context.states.find((entry) => entry.skillId === skill?.id)
        const exercise = state && exerciseById(state.currentExerciseId)
        if (!skill || !state || !exercise) return c.json({ error: 'Skill not found.' }, 404)
        day = {
          index: 0,
          name: `Skill practice — ${exercise.name}`,
          focus: [skill.pathway],
          warmupMinutes: 2,
          exerciseMinutes: Math.max(3, Math.ceil(2 + state.targetSets * ((state.targetHold ?? 30) + 30) / 60)),
          items: [
            { exerciseId: 'full-body-warmup', sets: 1, hold: 120 },
            { exerciseId: exercise.id, sets: state.targetSets, reps: state.targetReps ?? undefined, hold: state.targetHold ?? undefined },
          ],
        }
      } else if (kind === 'repeat') {
        day = journey.repeatDay ?? undefined
      } else {
        day = kind === 'minimum' ? MINIMUM_WORKOUT : journey.nextDay ?? undefined
      }
    }
    if (!day) return c.json({ error: 'Workout day not found.' }, 400)

    const id = crypto.randomUUID()
    const useStageStorage = kind === 'repeat' || (kind === 'programme' && stage.id !== FOUNDATION_STAGE.id)
    const insert = db.prepare(
      `INSERT INTO sessions (id, owner_sub, day_index, day_name, status, started_at, created_at)
       SELECT ?, ?, ?, ?, 'active', ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM sessions WHERE owner_sub = ? AND status = 'active')
       AND (? = 0 OR NOT EXISTS (
         SELECT 1 FROM sessions s JOIN ${JOURNEY_WORKOUTS} j ON j.session_id = s.id
         WHERE s.owner_sub = ? AND s.status = 'completed' AND s.completed_at >= ? AND s.completed_at < ?
       ))
       AND (? <> 'programme' OR ? = (
         SELECT COUNT(*) + 1 FROM ${JOURNEY_WORKOUTS} j WHERE owner_sub = ? AND counted = 1
       ))
       AND (? = 0 OR ${currentStage} = ?) RETURNING *`,
    ).bind(id, sub, day.index, day.name, now, now, sub, kind ? 1 : 0, sub, dayStart, dayEnd, kind ?? 'legacy', day.index, sub,
      useStageStorage ? 1 : 0, sub, stage.id)
    const statements = [lockWorkoutWrites(db, sub), insert]
    if (kind && useStageStorage) statements.push(db.prepare(
      `INSERT INTO journey_stage_sessions (session_id, owner_sub, stage_id, kind, programme_day, workout_json)
       SELECT id, owner_sub, ?, ?, ?, ? FROM sessions WHERE id = ? AND owner_sub = ?`,
    ).bind(stage.id, kind, kind === 'programme' ? day.index : null, JSON.stringify(day), id, sub))
    else if (kind) statements.push(db.prepare(
      `INSERT INTO journey_sessions (session_id, owner_sub, kind, programme_day, workout_json)
       SELECT id, owner_sub, ?, ?, ? FROM sessions WHERE id = ? AND owner_sub = ?`,
    ).bind(kind, kind === 'programme' ? day.index : null, JSON.stringify(day), id, sub))
    const [, created] = await db.batch(statements)
    const row = created?.results[0] as SessionRow | undefined
    if (!row) {
      const active = await findActive()
      if (active) return resume(active)
      return c.json({ error: 'Your workout status has changed. Refresh to see your progress.' }, 409)
    }
    return c.json({ session: { ...mapSession({ ...row, journey_kind: kind, journey_workout_json: kind ? JSON.stringify(day) : null }), sets: [] } }, 201)
  })

  app.post('/api/journey/stages/advance', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body) || typeof body.fromStage !== 'string' || typeof body.toStage !== 'string')
      return c.json({ error: 'Choose the programme stage to start.' }, 400)
    const { fromStage, toStage } = body
    const db = c.get('db')
    const sub = c.get('user').sub
    const now = Date.now()
    const { tzOffset } = clientDate(c)
    const stage = buildJourney(await loadContext(db, sub, now, tzOffset, localKey(now, tzOffset))).stage
    const alreadyApplied = () => db.prepare(`SELECT to_stage FROM journey_stage_transitions
      WHERE owner_sub = ? AND from_stage = ? AND to_stage = ?`)
      .bind(sub, fromStage, toStage).first()
    if (stage.id !== fromStage && await alreadyApplied()) return c.json({ ok: true })
    const next = nextProgrammeStage(stage.id)
    if (stage.id !== fromStage || next?.id !== toStage || stage.lastDay === null || stage.completed !== stage.total)
      return c.json({ error: 'Complete this stage before moving on.' }, 409)
    const [, applied] = await db.batch([
      lockWorkoutWrites(db, sub),
      db.prepare(`INSERT INTO journey_stage_transitions (owner_sub, from_stage, to_stage, entered_at)
        SELECT ?, ?, ?, ? WHERE ${currentStage} = ?
        AND NOT EXISTS (SELECT 1 FROM sessions WHERE owner_sub = ? AND status = 'active')
        AND ? = (SELECT COUNT(*) FROM ${JOURNEY_WORKOUTS} j WHERE owner_sub = ? AND counted = 1)
        ON CONFLICT DO NOTHING RETURNING to_stage`)
        .bind(sub, stage.id, next.id, now, sub, stage.id, sub, stage.lastDay, sub),
    ])
    if (applied?.results.length || await alreadyApplied()) return c.json({ ok: true })
    return c.json({ error: 'Finish or cancel the active workout before moving on.' }, 409)
  })

  app.post('/api/journey/recovery', async (c) => {
    const { tzOffset } = clientDate(c)
    const today = localKey(Date.now(), tzOffset)
    await c.get('db').prepare('INSERT INTO journey_recovery_days (owner_sub, day_key) VALUES (?, ?) ON CONFLICT DO NOTHING')
      .bind(c.get('user').sub, today).run()
    return c.json({ ok: true })
  })

  app.post('/api/sessions/:id/sets', async (c) => {
    const db = c.get('db')
    const sub = c.get('user').sub
    const sessionId = c.req.param('id')
    const session = await db
      .prepare(`${sessionWithJourney} WHERE s.id = ? AND s.owner_sub = ?`)
      .bind(sessionId, sub)
      .first<Parameters<typeof mapSession>[0]>()
    if (!session) return c.json({ error: 'Workout session not found.' }, 404)
    if (session.status !== 'active')
      return c.json({ error: 'This workout is no longer active.' }, 409)

    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body)) return c.json({ error: 'Invalid set data.' }, 400)
    const exerciseId = typeof body.exerciseId === 'string' ? body.exerciseId : ''
    const exercise = exerciseById(exerciseId)
    if (!exercise) return c.json({ error: 'Exercise not found.' }, 400)
    const setIndex = int(body.setIndex, 1, 20)
    const reps = int(body.reps ?? 0, 0, 500)
    const holdSeconds = int(body.holdSeconds ?? 0, 0, 3600)
    const difficulty = body.difficulty === undefined || body.difficulty === null ? null : int(body.difficulty, 1, 5)
    const form = body.form === undefined || body.form === null ? null : int(body.form, 1, 5)
    if (!setIndex || reps === null || holdSeconds === null)
      return c.json({ error: 'Enter valid reps, hold time and set number.' }, 400)
    if (reps === 0 && holdSeconds === 0)
      return c.json({ error: 'Log a repetition or a hold time.' }, 400)
    if (body.difficulty !== undefined && body.difficulty !== null && difficulty === null)
      return c.json({ error: 'Difficulty must be between 1 and 5.' }, 400)
    if (body.form !== undefined && body.form !== null && form === null)
      return c.json({ error: 'Form rating must be between 1 and 5.' }, 400)
    const workout = mapSession(session).journey?.day
    const item = workout?.items.find((entry) => entry.exerciseId === exerciseId)
    if (workout && (!item || setIndex > item.sets || (item.hold ? holdSeconds === 0 : reps === 0)))
      return c.json({ error: 'Log a set that matches an exercise in this workout.' }, 400)

    const id = crypto.randomUUID()
    const now = Date.now()
    const skill = SKILLS.find((entry) => entry.chain.includes(exercise.id))
    const statements = [
      lockWorkoutWrites(db, sub),
      db.prepare(
        `INSERT INTO set_logs (id, owner_sub, session_id, exercise_id, set_index, reps, hold_seconds, difficulty, form, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM sessions WHERE id = ? AND owner_sub = ? AND status = 'active'
         ON CONFLICT (session_id, exercise_id, set_index)
         DO UPDATE SET reps = excluded.reps, hold_seconds = excluded.hold_seconds,
           difficulty = excluded.difficulty, form = excluded.form, created_at = excluded.created_at
         RETURNING *`,
      ).bind(id, sub, sessionId, exercise.id, setIndex, reps, holdSeconds, difficulty, form, now, sessionId, sub),
      updateWorkoutLogVersion(db, sessionId, sub, session.journey_storage),
    ]
    if (skill) {
      statements.push(db.prepare(
          `UPDATE skill_states
             SET best_reps = CASE WHEN best_reps >= ? THEN best_reps ELSE ? END,
                 best_hold = CASE WHEN best_hold >= ? THEN best_hold ELSE ? END,
                 difficulty_rating = ?, form_rating = ?, updated_at = ?
           WHERE owner_sub = ? AND skill_id = ?
           AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND owner_sub = ? AND status = 'active')`,
        ).bind(reps, reps, holdSeconds, holdSeconds, difficulty, form, now, sub, skill.id, sessionId, sub))
    }
    const [, saved] = await db.batch(statements)
    const row = saved?.results[0] as Parameters<typeof mapSet>[0] | undefined
    if (!row) return c.json({ error: 'This workout is no longer active.' }, 409)
    return c.json({ set: mapSet(row), skillId: skill?.id ?? null }, 201)
  })

  app.delete('/api/sessions/:id/sets/:setId', async (c) => {
    const db = c.get('db')
    const sub = c.get('user').sub
    const sessionId = c.req.param('id')
    const [, removed] = await db.batch([
      lockWorkoutWrites(db, sub),
      db.prepare(`DELETE FROM set_logs WHERE id = ? AND session_id = ? AND owner_sub = ?
        AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND owner_sub = ? AND status = 'active') RETURNING id`)
        .bind(c.req.param('setId'), sessionId, sub, sessionId, sub),
      updateWorkoutLogVersion(db, sessionId, sub, 'original'),
      updateWorkoutLogVersion(db, sessionId, sub, 'stage'),
    ])
    return removed?.results.length ? c.json({ ok: true }) : c.json({ error: 'Active set not found.' }, 404)
  })

  app.post('/api/sessions/:id/complete', async (c) => {
    const db = c.get('db')
    const sub = c.get('user').sub
    const sessionId = c.req.param('id')
    const findSession = () => db
      .prepare(`${sessionWithJourney} WHERE s.id = ? AND s.owner_sub = ?`)
      .bind(sessionId, sub)
      .first<SessionRow>()
    const row = await findSession()
    const repeatCompletion = (completed: SessionRow) => c.json({
      summary: JSON.parse(completed.summary_json!) as SessionSummary,
      session: mapSession(completed),
      alreadyCompleted: true,
    })
    if (!row) return c.json({ error: 'Workout session not found.' }, 404)
    if (row.status === 'cancelled')
      return c.json({ error: 'This workout was cancelled.' }, 409)
    if (row.status === 'completed' && row.summary_json) return repeatCompletion(row)

    const body: unknown = await c.req.json().catch(() => ({}))
    const payload = isRecord(body) ? body : {}
    const sessionDifficulty = payload.difficulty === undefined ? null : int(payload.difficulty, 1, 5)
    const energy = payload.energy === undefined ? null : int(payload.energy, 1, 5)
    const soreness = payload.soreness === undefined ? null : int(payload.soreness, 1, 5)
    if (
      (payload.difficulty !== undefined && sessionDifficulty === null) ||
      (payload.energy !== undefined && energy === null) ||
      (payload.soreness !== undefined && soreness === null)
    )
      return c.json({ error: 'Ratings must be between 1 and 5.' }, 400)
    const notes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 2000) : ''

    const setRows = await db
      .prepare(
        'SELECT id, session_id, exercise_id, set_index, reps, hold_seconds, difficulty, form, created_at FROM set_logs WHERE session_id = ? AND owner_sub = ?',
      )
      .bind(sessionId, sub)
      .all<Parameters<typeof mapSet>[0]>()
    const sets = setRows.results.map(mapSet)
    if (!sets.length)
      return c.json({ error: 'Log at least one set before finishing.' }, 400)

    const byExercise = new Map<string, typeof sets>()
    for (const set of sets) {
      const list = byExercise.get(set.exerciseId) ?? []
      list.push(set)
      byExercise.set(set.exerciseId, list)
    }

    const exerciseIds = [...byExercise.keys()]
    const placeholders = exerciseIds.map(() => '?').join(',')
    const previous = await db
      .prepare(
        `SELECT exercise_id, MAX(reps) AS best_reps, MAX(hold_seconds) AS best_hold
         FROM set_logs WHERE owner_sub = ? AND session_id != ? AND exercise_id IN (${placeholders})
         GROUP BY exercise_id`,
      )
      .bind(sub, sessionId, ...exerciseIds)
      .all<{ exercise_id: string; best_reps: number; best_hold: number }>()
    const previousMap = new Map(
      previous.results.map((entry) => [entry.exercise_id, entry]),
    )

    const personalRecords: SessionSummary['personalRecords'] = []
    for (const [exerciseId, list] of byExercise) {
      if (exerciseId === EASY_WALK_ID) continue
      const bestReps = Math.max(...list.map((set) => set.reps))
      const bestHold = Math.max(...list.map((set) => set.holdSeconds))
      const before = previousMap.get(exerciseId)
      if (bestReps > (before?.best_reps ?? 0))
        personalRecords.push({ exerciseId, label: `${bestReps} reps` })
      else if (bestHold > (before?.best_hold ?? 0))
        personalRecords.push({ exerciseId, label: `${bestHold} seconds` })
    }

    const now = Date.now()
    const durationSeconds = Math.max(
      0,
      Math.min(4 * 3600, Math.round((now - row.started_at) / 1000)),
    )
    const xpBeforeRow = await db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM xp_events WHERE owner_sub = ?')
      .bind(sub)
      .first<{ total: number }>()
    const xpBefore = Number(xpBeforeRow?.total) || 0

    const sessionXpAmount = sessionXp({
      sets: [...byExercise.values()].map((list) => ({
        sets: list.length,
        difficulty: list.find((set) => set.difficulty !== null)?.difficulty ?? null,
      })),
      exercisesCompleted: byExercise.size,
    })
    const totalReps = sets.reduce((total, set) => total + set.reps, 0)
    const walkSeconds = (byExercise.get(EASY_WALK_ID) ?? []).reduce((total, set) => total + set.holdSeconds, 0)
    const totalHoldSeconds = sets.reduce((total, set) => total + set.holdSeconds, 0) - walkSeconds

    const averageDifficulty = sets.filter((set) => set.difficulty !== null).length
      ? sets
          .filter((set) => set.difficulty !== null)
          .reduce((total, set) => total + (set.difficulty ?? 0), 0) /
        sets.filter((set) => set.difficulty !== null).length
      : null

    const summary: SessionSummary = {
      durationSeconds,
      exercisesCompleted: byExercise.size,
      setsCompleted: sets.length,
      totalReps,
      totalHoldSeconds,
      walkSeconds,
      personalRecords,
      xpEarned: sessionXpAmount,
      recovery: recoveryAdvice({
        difficulty: sessionDifficulty ?? averageDifficulty,
        soreness,
        sleep: null,
        energy,
      }),
      achievements: [],
    }

    const journey = mapSession(row).journey
    const countsForJourney = journey?.kind === 'programme' && completedPrescription(journey.day, sets)
    const logVersion = row.journey_log_version ?? 0
    const table = workoutTable(row.journey_storage)
    const currentLogVersion = `COALESCE((SELECT log_version FROM ${table} WHERE session_id = ? AND owner_sub = ?), 0) = ?`
    const [, credited, , completed] = await db.batch([
      lockWorkoutWrites(db, sub),
      db.prepare(`UPDATE ${table} SET counted = 1 WHERE session_id = ? AND owner_sub = ? AND ? = 1 AND log_version = ?
        AND programme_day = (SELECT COUNT(*) + 1 FROM ${JOURNEY_WORKOUTS} j WHERE owner_sub = ? AND counted = 1)
        AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND owner_sub = ? AND status = 'active') RETURNING session_id`)
        .bind(sessionId, sub, countsForJourney ? 1 : 0, logVersion, sub, sessionId, sub),
      db
        .prepare(
          `INSERT INTO xp_events (id, owner_sub, amount, reason, ref, created_at)
           SELECT ?, ?, ?, ?, ?, ? FROM sessions WHERE id = ? AND owner_sub = ? AND status = 'active'
           AND ${currentLogVersion}
           ON CONFLICT DO NOTHING`,
        )
        .bind(
          crypto.randomUUID(),
          sub,
          sessionXpAmount,
          `Workout: ${row.day_name}`,
          `session:${sessionId}`,
          now,
          sessionId,
          sub,
          sessionId,
          sub,
          logVersion,
        ),
      db.prepare(`UPDATE sessions SET status = 'completed', completed_at = ?, duration_seconds = ?, xp_awarded = ?, summary_json = ?
        WHERE id = ? AND owner_sub = ? AND status = 'active' AND ${currentLogVersion} RETURNING id`)
        .bind(now, durationSeconds, sessionXpAmount, JSON.stringify(summary), sessionId, sub, sessionId, sub, logVersion),
    ])
    if (!completed?.results.length) {
      const latest = await findSession()
      if (latest?.status === 'completed' && latest.summary_json) return repeatCompletion(latest)
      if (latest?.status === 'active') return c.json({ error: 'The workout log changed. Refresh the workout before finishing.' }, 409)
      return c.json({ error: 'This workout is no longer active.' }, 409)
    }

    if (sessionDifficulty || energy || soreness || notes) {
      const { tzOffset, today } = clientDate(c)
      await db
        .prepare(
          `INSERT INTO journal (id, owner_sub, entry_date, energy, sleep, soreness, difficulty, notes, created_at)
           VALUES (?, ?, ?, ?, 3, ?, ?, ?, ?)
           ON CONFLICT (owner_sub, entry_date) DO UPDATE SET
             energy = excluded.energy, soreness = excluded.soreness,
             difficulty = excluded.difficulty,
             notes = CASE WHEN excluded.notes = '' THEN journal.notes ELSE excluded.notes END`,
        )
        .bind(
          crypto.randomUUID(),
          sub,
          today,
          energy ?? 3,
          soreness ?? 3,
          sessionDifficulty ?? 3,
          notes,
          now,
        )
        .run()
      void tzOffset
    }

    const { tzOffset, today } = clientDate(c)
    const ctx = await loadContext(db, sub, now, tzOffset, today)
    const settled = await settleAchievements(db, ctx)
    let xpEarned = sessionXpAmount + settled.xpEarned

    const challenge = weeklyChallengeView(ctx)
    if (!challenge.claimed && challenge.progress >= challenge.target) {
      await db
        .prepare(
          'INSERT INTO xp_events (id, owner_sub, amount, reason, ref, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
        )
        .bind(
          crypto.randomUUID(),
          sub,
          challenge.xp,
          `Weekly challenge: ${challenge.name}`,
          `challenge:${challenge.key}`,
          now,
        )
        .run()
      xpEarned += challenge.xp
    }

    summary.xpEarned = xpEarned
    summary.achievements = settled.newAchievements
    await db
      .prepare('UPDATE sessions SET summary_json = ?, xp_awarded = ? WHERE id = ? AND owner_sub = ?')
      .bind(JSON.stringify(summary), xpEarned, sessionId, sub)
      .run()

    const before = levelForXp(xpBefore)
    const after = levelForXp(xpBefore + xpEarned)
    return c.json({
      summary,
      session: mapSession({
        ...row,
        status: 'completed',
        completed_at: now,
        duration_seconds: durationSeconds,
        xp_awarded: xpEarned,
        journey_counted: credited?.results.length ? 1 : row.journey_counted,
      }),
      levelUp: after.level > before.level ? { from: before, to: after } : null,
    })
  })

  app.post('/api/sessions/:id/cancel', async (c) => {
    const db = c.get('db')
    const sub = c.get('user').sub
    const [, removed] = await db.batch([
      lockWorkoutWrites(db, sub),
      db.prepare(
        "UPDATE sessions SET status = 'cancelled', completed_at = ? WHERE id = ? AND owner_sub = ? AND status = 'active' RETURNING id",
      )
      .bind(Date.now(), c.req.param('id'), sub),
    ])
    return removed?.results.length ? c.json({ ok: true }) : c.json({ error: 'Active workout not found.' }, 404)
  })

  app.post('/api/skills/:id/progress', async (c) => {
    const db = c.get('db')
    const sub = c.get('user').sub
    const skill = SKILLS.find((entry) => entry.id === c.req.param('id'))
    if (!skill) return c.json({ error: 'Skill not found.' }, 404)
    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body) || typeof body.action !== 'string')
      return c.json({ error: 'Choose a progression action.' }, 400)
    const action = body.action

    const row = await db
      .prepare('SELECT * FROM skill_states WHERE owner_sub = ? AND skill_id = ?')
      .bind(sub, skill.id)
      .first<{
        current_exercise_id: string
        target_sets: number
        target_reps: number | null
        target_hold: number | null
      }>()
    if (!row) return c.json({ error: 'Skill state not found.' }, 404)

    const index = Math.max(0, skill.chain.indexOf(row.current_exercise_id))
    let nextIndex = index
    let targetSets = row.target_sets
    let targetReps = row.target_reps
    let targetHold = row.target_hold
    let note = ''

    switch (action) {
      case 'accept': {
        if (index < skill.chain.length - 1) nextIndex = index + 1
        break
      }
      case 'stay':
        break
      case 'repeat-previous':
      case 'choose-easier': {
        nextIndex = Math.max(0, index - 1)
        break
      }
      case 'discomfort': {
        targetSets = Math.max(1, row.target_sets - 1)
        targetReps = row.target_reps ? Math.max(1, Math.round(row.target_reps * 0.75)) : null
        targetHold = row.target_hold ? Math.max(5, Math.round(row.target_hold * 0.75)) : null
        note = 'Discomfort reported: load reduced and a full recovery day suggested.'
        break
      }
      case 'adjust-targets': {
        const targets = isRecord(body.targets) ? body.targets : null
        const exerciseId = typeof body.exerciseId === 'string' ? body.exerciseId : null
        if (exerciseId) {
          const nextPosition = skill.chain.indexOf(exerciseId)
          if (nextPosition < 0)
            return c.json({ error: 'That variation is not part of this skill.' }, 400)
          nextIndex = nextPosition
        }
        if (targets) {
          if (targets.sets !== undefined) {
            const sets = int(targets.sets, 1, 10)
            if (sets === null)
              return c.json({ error: 'Sets must be a whole number from 1 to 10.' }, 400)
            targetSets = sets
          }
          if (targets.reps !== undefined && targets.reps !== null) {
            const reps = int(targets.reps, 1, 500)
            if (reps === null)
              return c.json({ error: 'Repetitions must be a whole number from 1 to 500.' }, 400)
            targetReps = reps
          }
          if (targets.hold !== undefined && targets.hold !== null) {
            const hold = int(targets.hold, 1, 3600)
            if (hold === null)
              return c.json({ error: 'Hold time must be between 1 and 3600 seconds.' }, 400)
            targetHold = hold
          }
        }
        break
      }
      default:
        return c.json({ error: 'Unknown progression action.' }, 400)
    }

    const nextExerciseId = skill.chain[nextIndex]!
    if (nextIndex !== index) {
      const nextExercise = exerciseById(nextExerciseId)
      if (nextExercise) {
        const defaults = defaultTargetsFor(nextExercise)
        targetSets = defaults.sets
        targetReps = defaults.reps
        targetHold = defaults.hold
      }
    }
    const now = Date.now()
    await db.batch([
      db
        .prepare(
          `UPDATE skill_states SET current_exercise_id = ?, target_sets = ?, target_reps = ?, target_hold = ?, updated_at = ?
           WHERE owner_sub = ? AND skill_id = ?`,
        )
        .bind(nextExerciseId, targetSets, targetReps, targetHold, now, sub, skill.id),
      db
        .prepare(
          `INSERT INTO progression_events (id, owner_sub, skill_id, action, from_exercise_id, to_exercise_id, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          sub,
          skill.id,
          action,
          row.current_exercise_id,
          nextExerciseId,
          typeof body.note === 'string' ? body.note.slice(0, 500) : note,
          now,
        ),
    ])

    return c.json({
      skillId: skill.id,
      currentExerciseId: nextExerciseId,
      targets: { sets: targetSets, reps: targetReps, hold: targetHold },
    })
  })

  app.put('/api/plan/schedule', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body) || !isRecord(body.schedule))
      return c.json({ error: 'Provide a weekly schedule.' }, 400)
    const currentRow = await c
      .get('db')
      .prepare('SELECT schedule_json, weekly_goal FROM settings WHERE owner_sub = ?')
      .bind(c.get('user').sub)
      .first<{ schedule_json: string; weekly_goal: number }>()
    const schedule = parseSchedule(currentRow?.schedule_json ?? '{}')
    let trainingDays = 0
    for (const [key, value] of Object.entries(body.schedule)) {
      if (!['1', '2', '3', '4', '5', '6', '7'].includes(key))
        return c.json({ error: 'Schedule keys must be weekdays 1-7.' }, 400)
      const day = int(value, 0, 5)
      if (day === null) return c.json({ error: 'Choose a training day or rest.' }, 400)
      schedule[key] = day
      if (day) trainingDays += 1
    }
    if (trainingDays === 0)
      return c.json({ error: 'Keep at least one training day in the week.' }, 400)
    let weeklyGoal = currentRow?.weekly_goal ?? 5
    if (body.weeklyGoal !== undefined) {
      const goal = int(body.weeklyGoal, 1, 7)
      if (goal === null) return c.json({ error: 'Weekly goal must be 1-7 days.' }, 400)
      weeklyGoal = goal
    }
    await c
      .get('db')
      .prepare('UPDATE settings SET schedule_json = ?, weekly_goal = ?, updated_at = ? WHERE owner_sub = ?')
      .bind(JSON.stringify(schedule), weeklyGoal, Date.now(), c.get('user').sub)
      .run()
    return c.json({ schedule, weeklyGoal })
  })

  app.put('/api/profile', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body)) return c.json({ error: 'Invalid profile data.' }, 400)
    const displayName =
      typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 80) : null
    if (body.displayName !== undefined && (!displayName || displayName.length < 1))
      return c.json({ error: 'Enter a display name.' }, 400)
    if (displayName)
      await c
        .get('db')
        .prepare('UPDATE profiles SET display_name = ?, updated_at = ? WHERE owner_sub = ?')
        .bind(displayName, Date.now(), c.get('user').sub)
        .run()
    if (body.weeklyGoal !== undefined) {
      const goal = int(body.weeklyGoal, 1, 7)
      if (goal === null) return c.json({ error: 'Weekly goal must be 1-7 days.' }, 400)
      await c
        .get('db')
        .prepare('UPDATE settings SET weekly_goal = ?, updated_at = ? WHERE owner_sub = ?')
        .bind(goal, Date.now(), c.get('user').sub)
        .run()
    }
    return c.json({ ok: true })
  })

  app.post('/api/journal', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body)) return c.json({ error: 'Invalid journal entry.' }, 400)
    const entryDate =
      typeof body.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.entryDate)
        ? body.entryDate
        : null
    const energy = int(body.energy, 1, 5)
    const sleep = int(body.sleep, 1, 5)
    const soreness = int(body.soreness, 1, 5)
    const difficulty = int(body.difficulty, 1, 5)
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 2000) : ''
    if (!entryDate || !energy || !sleep || !soreness || !difficulty)
      return c.json({ error: 'Rate energy, sleep, soreness and difficulty from 1 to 5.' }, 400)
    const now = Date.now()
    await c
      .get('db')
      .prepare(
        `INSERT INTO journal (id, owner_sub, entry_date, energy, sleep, soreness, difficulty, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (owner_sub, entry_date) DO UPDATE SET
           energy = excluded.energy, sleep = excluded.sleep, soreness = excluded.soreness,
           difficulty = excluded.difficulty, notes = excluded.notes`,
      )
      .bind(crypto.randomUUID(), c.get('user').sub, entryDate, energy, sleep, soreness, difficulty, notes, now)
      .run()
    const row = await c
      .get('db')
      .prepare('SELECT * FROM journal WHERE owner_sub = ? AND entry_date = ?')
      .bind(c.get('user').sub, entryDate)
      .first<Parameters<typeof mapJournal>[0]>()
    return c.json(
      {
        entry: row ? mapJournal(row) : null,
        recovery: recoveryAdvice({ difficulty, soreness, sleep, energy }),
      },
      row ? 200 : 500,
    )
  })

  app.delete('/api/journal/:id', async (c) => {
    const removed = await c
      .get('db')
      .prepare('DELETE FROM journal WHERE id = ? AND owner_sub = ? RETURNING id')
      .bind(c.req.param('id'), c.get('user').sub)
      .first()
    return removed ? c.json({ ok: true }) : c.json({ error: 'Entry not found.' }, 404)
  })

  app.post('/api/measurements', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    if (!isRecord(body)) return c.json({ error: 'Invalid measurement.' }, 400)
    const measuredAt =
      typeof body.measuredAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.measuredAt)
        ? body.measuredAt
        : todayUtcKey()
    const weightKg = optionalFloat(body.weightKg, 25, 400)
    const waistCm = optionalFloat(body.waistCm, 30, 250)
    const chestCm = optionalFloat(body.chestCm, 30, 250)
    const armCm = optionalFloat(body.armCm, 10, 100)
    const thighCm = optionalFloat(body.thighCm, 20, 150)
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : ''
    if (!weightKg && !waistCm && !chestCm && !armCm && !thighCm)
      return c.json({ error: 'Add at least one measurement.' }, 400)
    const id = crypto.randomUUID()
    await c
      .get('db')
      .prepare(
        `INSERT INTO measurements (id, owner_sub, measured_at, weight_kg, waist_cm, chest_cm, arm_cm, thigh_cm, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        c.get('user').sub,
        measuredAt,
        weightKg,
        waistCm,
        chestCm,
        armCm,
        thighCm,
        notes,
        Date.now(),
      )
      .run()
    return c.json(
      {
        measurement: {
          id,
          measuredAt,
          weightKg,
          waistCm,
          chestCm,
          armCm,
          thighCm,
          notes,
        },
      },
      201,
    )
  })

  app.delete('/api/measurements/:id', async (c) => {
    const removed = await c
      .get('db')
      .prepare('DELETE FROM measurements WHERE id = ? AND owner_sub = ? RETURNING id')
      .bind(c.req.param('id'), c.get('user').sub)
      .first()
    return removed ? c.json({ ok: true }) : c.json({ error: 'Measurement not found.' }, 404)
  })

  app.get('/api/export', async (c) => {
    const db = c.get('db')
    const sub = c.get('user').sub
    const [profile, settings, sessions, sets, skills, progression, achievements, journal, measurements, xp, journeySessions, recoveryDays, stageSessions, stageTransitions] =
      await Promise.all([
        db.prepare('SELECT * FROM profiles WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM settings WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM sessions WHERE owner_sub = ? ORDER BY started_at').bind(sub).all(),
        db.prepare('SELECT * FROM set_logs WHERE owner_sub = ? ORDER BY created_at').bind(sub).all(),
        db.prepare('SELECT * FROM skill_states WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM progression_events WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM achievements WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM journal WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM measurements WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM xp_events WHERE owner_sub = ? ORDER BY created_at').bind(sub).all(),
        db.prepare('SELECT * FROM journey_sessions WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT day_key FROM journey_recovery_days WHERE owner_sub = ? ORDER BY day_key').bind(sub).all(),
        db.prepare('SELECT * FROM journey_stage_sessions WHERE owner_sub = ?').bind(sub).all(),
        db.prepare('SELECT * FROM journey_stage_transitions WHERE owner_sub = ? ORDER BY entered_at').bind(sub).all(),
      ])
          c.header('Content-Disposition', 'attachment; filename="solo-leveling-export.json"')
    return c.json({
      exportedAt: new Date().toISOString(),
      profile: profile.results,
      settings: settings.results,
      sessions: sessions.results,
      sets: sets.results,
      skills: skills.results,
      progression: progression.results,
      achievements: achievements.results,
      journal: journal.results,
      measurements: measurements.results,
      xp: xp.results,
      journeySessions: journeySessions.results,
      recoveryDays: recoveryDays.results,
      stageSessions: stageSessions.results,
      stageTransitions: stageTransitions.results,
    })
  })

  app.notFound((c) =>
    c.req.path === '/api' || c.req.path.startsWith('/api/')
      ? c.json({ error: 'Endpoint not found.' }, 404)
      : c.env.ASSETS?.fetch(c.req.raw) ?? c.text('Not found', 404),
  )
  app.onError((error, c) => {
    console.error('Fitweb API error', error)
    return c.json({ error: 'Something went wrong. Please try again.' }, 500)
  })
  return app
}
