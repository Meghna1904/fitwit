import { DEFAULT_SCHEDULE, prescribedItem } from '../shared/program.js'
import { defaultTargetsFor } from '../shared/progression.js'
import { SKILLS, exerciseById } from '../shared/catalog.js'
import type { FreebuffUser } from '@freebuff/auth'
import type { Database } from './database.js'
import type { JournalEntry, Measurement, Profile, Schedule, SetLog, SkillState, WorkoutSession } from '../shared/types.js'

/**
 * Fitwit schema. All tables are scoped by the authenticated user's `sub`.
 * Schema creation is idempotent; additive changes are appended deliberately.
 */
const schema = [
  `CREATE TABLE IF NOT EXISTS profiles (
    owner_sub TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    owner_sub TEXT PRIMARY KEY,
    schedule_json TEXT NOT NULL,
    weekly_goal INTEGER NOT NULL DEFAULT 5,
    updated_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS xp_events (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    UNIQUE (owner_sub, ref)
  )`,
  `CREATE INDEX IF NOT EXISTS xp_owner ON xp_events(owner_sub, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    day_index INTEGER NOT NULL,
    day_name TEXT NOT NULL,
    status TEXT NOT NULL,
    started_at BIGINT NOT NULL,
    completed_at BIGINT,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    xp_awarded INTEGER NOT NULL DEFAULT 0,
    summary_json TEXT,
    created_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_owner_started ON sessions(owner_sub, started_at DESC)`,
  `CREATE INDEX IF NOT EXISTS sessions_owner_status ON sessions(owner_sub, status)`,
  `CREATE TABLE IF NOT EXISTS set_logs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    session_id TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    set_index INTEGER NOT NULL,
    reps INTEGER NOT NULL DEFAULT 0,
    hold_seconds INTEGER NOT NULL DEFAULT 0,
    difficulty INTEGER,
    form INTEGER,
    created_at BIGINT NOT NULL,
    UNIQUE (session_id, exercise_id, set_index)
  )`,
  `CREATE INDEX IF NOT EXISTS set_logs_owner_exercise ON set_logs(owner_sub, exercise_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS set_logs_session ON set_logs(session_id)`,
  `CREATE TABLE IF NOT EXISTS skill_states (
    owner_sub TEXT NOT NULL,
    skill_id TEXT NOT NULL,
    current_exercise_id TEXT NOT NULL,
    target_sets INTEGER NOT NULL,
    target_reps INTEGER,
    target_hold INTEGER,
    difficulty_rating INTEGER,
    form_rating INTEGER,
    best_reps INTEGER NOT NULL DEFAULT 0,
    best_hold INTEGER NOT NULL DEFAULT 0,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (owner_sub, skill_id)
  )`,
  `CREATE TABLE IF NOT EXISTS progression_events (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    skill_id TEXT NOT NULL,
    action TEXT NOT NULL,
    from_exercise_id TEXT,
    to_exercise_id TEXT,
    note TEXT,
    created_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS progression_owner ON progression_events(owner_sub, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS achievements (
    owner_sub TEXT NOT NULL,
    achievement_id TEXT NOT NULL,
    unlocked_at BIGINT NOT NULL,
    PRIMARY KEY (owner_sub, achievement_id)
  )`,
  `CREATE TABLE IF NOT EXISTS journal (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    entry_date TEXT NOT NULL,
    energy INTEGER NOT NULL,
    sleep INTEGER NOT NULL,
    soreness INTEGER NOT NULL,
    difficulty INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL,
    UNIQUE (owner_sub, entry_date)
  )`,
  `CREATE INDEX IF NOT EXISTS journal_owner_date ON journal(owner_sub, entry_date DESC)`,
  `CREATE TABLE IF NOT EXISTS measurements (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    measured_at TEXT NOT NULL,
    weight_kg REAL,
    waist_cm REAL,
    chest_cm REAL,
    arm_cm REAL,
    thigh_cm REAL,
    notes TEXT NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS measurements_owner ON measurements(owner_sub, measured_at DESC)`,
  `CREATE TABLE IF NOT EXISTS journey_sessions (
    session_id TEXT PRIMARY KEY REFERENCES sessions(id),
    owner_sub TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('programme', 'minimum', 'skill')),
    programme_day INTEGER CHECK (programme_day BETWEEN 1 AND 28),
    workout_json TEXT NOT NULL,
    log_version INTEGER NOT NULL DEFAULT 0,
    counted INTEGER NOT NULL DEFAULT 0 CHECK (counted IN (0, 1)),
    CHECK (counted = 0 OR kind = 'programme'),
    CHECK ((kind = 'programme' AND programme_day IS NOT NULL) OR
           (kind IN ('minimum', 'skill') AND programme_day IS NULL))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS journey_counted_day
    ON journey_sessions(owner_sub, programme_day) WHERE counted = 1`,
  `CREATE TABLE IF NOT EXISTS journey_recovery_days (
    owner_sub TEXT NOT NULL,
    day_key TEXT NOT NULL,
    PRIMARY KEY (owner_sub, day_key)
  )`,
  `CREATE TABLE IF NOT EXISTS journey_stage_sessions (
    session_id TEXT PRIMARY KEY REFERENCES sessions(id),
    owner_sub TEXT NOT NULL,
    stage_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('programme', 'repeat')),
    programme_day INTEGER CHECK (programme_day > 28),
    workout_json TEXT NOT NULL,
    log_version INTEGER NOT NULL DEFAULT 0,
    counted INTEGER NOT NULL DEFAULT 0 CHECK (counted IN (0, 1)),
    CHECK (counted = 0 OR kind = 'programme'),
    CHECK ((kind = 'programme' AND programme_day IS NOT NULL) OR
           (kind = 'repeat' AND programme_day IS NULL))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS journey_stage_counted_day
    ON journey_stage_sessions(owner_sub, programme_day) WHERE counted = 1`,
  `CREATE INDEX IF NOT EXISTS journey_stage_owner ON journey_stage_sessions(owner_sub, stage_id)`,
  `CREATE TABLE IF NOT EXISTS journey_stage_transitions (
    owner_sub TEXT NOT NULL,
    from_stage TEXT NOT NULL,
    to_stage TEXT NOT NULL,
    entered_at BIGINT NOT NULL,
    PRIMARY KEY (owner_sub, from_stage),
    UNIQUE (owner_sub, to_stage)
  )`,
]

// The original Day 1–28 rows and any interrupted workouts remain where they were saved.
export const JOURNEY_WORKOUTS = `(
  SELECT session_id, owner_sub, kind, programme_day, workout_json, log_version, counted,
         CASE WHEN kind = 'programme' THEN 'foundation' END AS stage_id, 'original' AS storage
  FROM journey_sessions
  UNION ALL
  SELECT session_id, owner_sub, kind, programme_day, workout_json, log_version, counted, stage_id, 'stage' AS storage
  FROM journey_stage_sessions
)`

const ready = new WeakMap<Database, Promise<void>>()

export function ensureSchema(db: Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    const statements = schema.map((sql) => db.prepare(sql))
    pending = (db.initialize?.(statements) ?? db.batch(statements))
      .then(() => undefined)
      .catch((error) => {
        ready.delete(db)
        throw error
      })
    ready.set(db, pending)
  }
  return pending
}

export type ProfileRow = { display_name: string; created_at: number }
export type SettingsRow = { schedule_json: string; weekly_goal: number }

export const mapProfile = (sub: string, row: ProfileRow): Profile => ({
  sub,
  displayName: row.display_name,
  createdAt: row.created_at,
})

export function parseSchedule(json: string): Schedule {
  try {
    const parsed = JSON.parse(json) as Schedule
    const schedule: Schedule = { ...DEFAULT_SCHEDULE }
    for (const key of ['1', '2', '3', '4', '5', '6', '7'])
      if (parsed && typeof parsed[key] === 'number') schedule[key] = parsed[key]!
    return schedule
  } catch {
    return { ...DEFAULT_SCHEDULE }
  }
}

/** Create the profile, settings and skill starting points once per user. */
export async function ensureUser(
  db: Database,
  user: FreebuffUser,
  now = Date.now(),
): Promise<void> {
  const statements = [
    db
      .prepare(
        'INSERT INTO profiles (owner_sub, display_name, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .bind(
        user.sub,
        (user.name || user.email || 'Athlete').slice(0, 80),
        now,
        now,
      ),
    db
      .prepare(
        'INSERT INTO settings (owner_sub, schedule_json, weekly_goal, updated_at) VALUES (?, ?, 5, ?) ON CONFLICT DO NOTHING',
      )
      .bind(user.sub, JSON.stringify(DEFAULT_SCHEDULE), now),
  ]
  // Start every skill at the level the beginner programme already trains, with the
  // programme's own targets. Skills the programme does not use begin at their
  // easiest variation and its default targets.
  for (const skill of SKILLS) {
    const startId = [...skill.chain].reverse().find((id) => prescribedItem(id)) ?? skill.chain[0]
    const exercise = startId ? exerciseById(startId) : undefined
    if (!exercise) continue
    const prescribed = prescribedItem(exercise.id)
    const targets = prescribed
      ? {
          sets: prescribed.sets,
          reps: prescribed.reps ?? null,
          hold: prescribed.hold ?? null,
        }
      : defaultTargetsFor(exercise)
    statements.push(
      db
        .prepare(
          `INSERT INTO skill_states
            (owner_sub, skill_id, current_exercise_id, target_sets, target_reps, target_hold, best_reps, best_hold, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?) ON CONFLICT DO NOTHING`,
        )
        .bind(
          user.sub,
          skill.id,
          exercise.id,
          targets.sets,
          targets.reps,
          targets.hold,
          now,
        ),
    )
  }
  await db.batch(statements)
}

export type SessionRow = {
  id: string
  day_index: number
  day_name: string
  status: string
  started_at: number
  completed_at: number | null
  duration_seconds: number
  xp_awarded: number
  summary_json: string | null
  journey_kind?: NonNullable<WorkoutSession['journey']>['kind'] | null
  journey_workout_json?: string | null
  journey_counted?: number | null
  journey_log_version?: number | null
  journey_storage?: 'original' | 'stage' | null
}

export const mapSession = (row: SessionRow): WorkoutSession => ({
  id: row.id,
  dayIndex: row.day_index,
  dayName: row.day_name,
  status: row.status as WorkoutSession['status'],
  startedAt: Number(row.started_at),
  completedAt: row.completed_at === null ? null : Number(row.completed_at),
  durationSeconds: row.duration_seconds,
  xpAwarded: row.xp_awarded,
  ...(row.journey_kind && row.journey_workout_json ? {
    journey: {
      kind: row.journey_kind,
      day: JSON.parse(row.journey_workout_json) as NonNullable<WorkoutSession['journey']>['day'],
      counted: row.journey_counted === 1,
    },
  } : {}),
})

export type SetRow = {
  id: string
  session_id: string
  exercise_id: string
  set_index: number
  reps: number
  hold_seconds: number
  difficulty: number | null
  form: number | null
  created_at: number
}

export const mapSet = (row: SetRow): SetLog => ({
  id: row.id,
  sessionId: row.session_id,
  exerciseId: row.exercise_id,
  setIndex: row.set_index,
  reps: row.reps,
  holdSeconds: row.hold_seconds,
  difficulty: row.difficulty,
  form: row.form,
  createdAt: Number(row.created_at),
})

export type SkillRow = {
  skill_id: string
  current_exercise_id: string
  target_sets: number
  target_reps: number | null
  target_hold: number | null
  difficulty_rating: number | null
  form_rating: number | null
  best_reps: number
  best_hold: number
  updated_at: number
}

export const mapSkill = (row: SkillRow): SkillState => ({
  skillId: row.skill_id,
  currentExerciseId: row.current_exercise_id,
  targetSets: row.target_sets,
  targetReps: row.target_reps,
  targetHold: row.target_hold,
  difficultyRating: row.difficulty_rating,
  formRating: row.form_rating,
  bestReps: row.best_reps,
  bestHold: row.best_hold,
  updatedAt: row.updated_at,
})

export type JournalRow = {
  id: string
  entry_date: string
  energy: number
  sleep: number
  soreness: number
  difficulty: number
  notes: string
  created_at: number
}

export const mapJournal = (row: JournalRow): JournalEntry => ({
  id: row.id,
  entryDate: row.entry_date,
  energy: row.energy,
  sleep: row.sleep,
  soreness: row.soreness,
  difficulty: row.difficulty,
  notes: row.notes,
  createdAt: row.created_at,
})

export type MeasurementRow = {
  id: string
  measured_at: string
  weight_kg: number | null
  waist_cm: number | null
  chest_cm: number | null
  arm_cm: number | null
  thigh_cm: number | null
  notes: string
}

export const mapMeasurement = (row: MeasurementRow): Measurement => ({
  id: row.id,
  measuredAt: row.measured_at,
  weightKg: row.weight_kg,
  waistCm: row.waist_cm,
  chestCm: row.chest_cm,
  armCm: row.arm_cm,
  thighCm: row.thigh_cm,
  notes: row.notes,
})
