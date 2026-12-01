import type { Database, Statement } from './database.js'
import {
  ACHIEVEMENTS,
  MILESTONES,
  challengeForWeek,
  levelForXp,
} from '../shared/xp.js'
import {
  EXERCISES,
  PATHWAY_ORDER,
  SKILLS,
  exerciseById,
  pathwayVariationCount,
} from '../shared/catalog.js'
import { EASY_WALK_ID } from '../shared/program.js'
import {
  defaultTargetsFor,
  evaluateProgression,
  skillPosition,
  type SessionPerformance,
} from '../shared/progression.js'
import type {
  AchievementView,
  Analytics,
  Dashboard,
  FitnessStats,
  JourneyCalendarDay,
  JourneyState,
  MilestoneView,
  Pathway,
  PathwayProgress,
  SkillHistoryPoint,
  SkillState,
  SkillView,
  WorkoutSession,
} from '../shared/types.js'
import {
  mapJournal,
  mapMeasurement,
  mapSession,
  mapSet,
  JOURNEY_WORKOUTS,
  parseSchedule,
  type JournalRow,
  type MeasurementRow,
  type ProfileRow,
  type SessionRow,
  type SetRow,
  type SettingsRow,
  type SkillRow,
} from './db.js'

const DAY = 86_400_000

export type WeekMetrics = {
  sessions: number
  workouts: number
  activeDays: number
  sets: number
  reps: number
  holdSeconds: number
  mobilityWorkouts: number
  bestHold: number
}

export type UserContext = {
  sub: string
  now: number
  tzOffset: number
  todayKey: string
  profile: { displayName: string; createdAt: number }
  schedule: Record<string, number>
  weeklyGoal: number
  xp: number
  states: SkillState[]
  sessions: WorkoutSession[]
  activeSession: WorkoutSession | null
  /** Recent completed sets (last 180 days) used for skill evaluation and analytics. */
  recentSets: SetLike[]
  bestByExercise: Map<string, { reps: number; hold: number }>
  unlocked: Map<string, number>
  claimedChallenges: Set<string>
  journal: JournalRow[]
  measurements: MeasurementRow[]
  journeyCompleted: number
  lifetimeWorkoutDays: number
  lifetimeWorkouts: number
  journeyStage: string | null
  recoveryDays: Set<string>
  lastDiscomfortAt: number
}

export type SetLike = {
  id: string
  sessionId: string
  exerciseId: string
  setIndex: number
  reps: number
  holdSeconds: number
  difficulty: number | null
  form: number | null
  createdAt: number
  sessionStartedAt: number
}

const pad = (value: number) => String(value).padStart(2, '0')

/** Local date key for a timestamp, using the client's UTC offset in minutes. */
export function localKey(ms: number, tzOffset: number): string {
  const date = new Date(ms - tzOffset * 60_000)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export function weekdayOfKey(key: string): number {
  const [year, month, day] = key.split('-').map(Number)
  const weekday = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()
  return weekday === 0 ? 7 : weekday
}

export function shiftKey(key: string, deltaDays: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year!, month! - 1, day!))
  date.setUTCDate(date.getUTCDate() + deltaDays)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export function startOfWeekKey(key: string): string {
  return shiftKey(key, -(weekdayOfKey(key) - 1))
}

export function validateTodayKey(value: string | null | undefined): string | null {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

type BatchResult = { results: unknown[] }

export async function loadContext(
  db: Database,
  sub: string,
  now: number,
  tzOffset: number,
  todayKey: string,
): Promise<UserContext> {
  const since = now - 180 * DAY
  // One batched round trip keeps a full snapshot consistent and cheap.
  const batch = (await db.batch([
    db.prepare('SELECT display_name, created_at FROM profiles WHERE owner_sub = ?').bind(sub),
    db.prepare('SELECT schedule_json, weekly_goal FROM settings WHERE owner_sub = ?').bind(sub),
    db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM xp_events WHERE owner_sub = ?').bind(sub),
    db.prepare('SELECT * FROM skill_states WHERE owner_sub = ?').bind(sub),
    db
      .prepare(
        `SELECT s.*, j.kind AS journey_kind, j.workout_json AS journey_workout_json, j.counted AS journey_counted
         FROM sessions s LEFT JOIN ${JOURNEY_WORKOUTS} j ON j.session_id = s.id AND j.owner_sub = s.owner_sub
         WHERE s.owner_sub = ? AND s.status IN ('completed', 'active')
         ORDER BY s.started_at DESC LIMIT 400`,
      )
      .bind(sub),
    db
      .prepare(
        `SELECT l.id, l.session_id, l.exercise_id, l.set_index, l.reps, l.hold_seconds,
                l.difficulty, l.form, l.created_at, s.started_at AS session_started_at
         FROM set_logs l JOIN sessions s ON s.id = l.session_id AND s.owner_sub = l.owner_sub
         WHERE l.owner_sub = ? AND s.status = 'completed' AND s.started_at >= ?
         ORDER BY l.created_at DESC LIMIT 4000`,
      )
      .bind(sub, since),
    db
      .prepare(
        `SELECT exercise_id, MAX(reps) AS best_reps, MAX(hold_seconds) AS best_hold
         FROM set_logs WHERE owner_sub = ? GROUP BY exercise_id`,
      )
      .bind(sub),
    db
      .prepare('SELECT achievement_id, unlocked_at FROM achievements WHERE owner_sub = ?')
      .bind(sub),
    db
      .prepare("SELECT ref FROM xp_events WHERE owner_sub = ? AND ref LIKE 'challenge:%'")
      .bind(sub),
    db
      .prepare('SELECT * FROM journal WHERE owner_sub = ? ORDER BY entry_date DESC LIMIT 60')
      .bind(sub),
    db
      .prepare('SELECT * FROM measurements WHERE owner_sub = ? ORDER BY measured_at DESC LIMIT 60')
      .bind(sub),
    db.prepare(`SELECT COUNT(*) AS count FROM ${JOURNEY_WORKOUTS} j WHERE owner_sub = ? AND counted = 1`).bind(sub),
    db.prepare('SELECT day_key FROM journey_recovery_days WHERE owner_sub = ?').bind(sub),
    db.prepare("SELECT MAX(created_at) AS latest FROM progression_events WHERE owner_sub = ? AND action = 'discomfort'").bind(sub),
    db.prepare(`SELECT COUNT(*) AS workouts,
      COUNT(DISTINCT CAST((COALESCE(completed_at, started_at) - ?) / 86400000 AS BIGINT)) AS days
      FROM sessions WHERE owner_sub = ? AND status = 'completed'`).bind(tzOffset * 60_000, sub),
    db.prepare('SELECT to_stage FROM journey_stage_transitions WHERE owner_sub = ? ORDER BY entered_at DESC LIMIT 1').bind(sub),
  ])) as unknown as BatchResult[]

  const rows = <T,>(index: number): T[] => (batch[index]?.results ?? []) as T[]
  const profileRow = rows<ProfileRow>(0)[0] ?? null
  const settingsRow = rows<SettingsRow>(1)[0] ?? null
  const xpRow = rows<{ total: number }>(2)[0] ?? null
  const skillRows = rows<SkillRow>(3)
  const sessionRows = rows<SessionRow>(4)
  const setRows = rows<SetRow & { session_started_at: number }>(5)
  const bestRows = rows<{ exercise_id: string; best_reps: number; best_hold: number }>(6)
  const unlockedRows = rows<{ achievement_id: string; unlocked_at: number }>(7)
  const claimedRows = rows<{ ref: string }>(8)
  const journalRows = rows<JournalRow>(9)
  const measurementRows = rows<MeasurementRow>(10)
  const lifetime = rows<{ days: number; workouts: number }>(14)[0]

  const sessions = sessionRows.map(mapSession)
  const bestByExercise = new Map<string, { reps: number; hold: number }>()
  for (const row of bestRows)
    bestByExercise.set(row.exercise_id, {
      reps: Number(row.best_reps) || 0,
      hold: Number(row.best_hold) || 0,
    })

  return {
    sub,
    now,
    tzOffset,
    todayKey,
    profile: {
      displayName: profileRow?.display_name || 'Athlete',
      createdAt: profileRow?.created_at || now,
    },
    schedule: parseSchedule(settingsRow?.schedule_json || '{}'),
    weeklyGoal: settingsRow?.weekly_goal ?? 5,
    xp: Number(xpRow?.total) || 0,
    states: skillRows.map((row) => ({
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
    })),
    sessions: sessions.filter((session) => session.status === 'completed'),
    activeSession: sessions.find((session) => session.status === 'active') || null,
    recentSets: setRows.map((row) => ({
      ...mapSet(row),
      sessionStartedAt: row.session_started_at,
    })),
    bestByExercise,
    unlocked: new Map(unlockedRows.map((row) => [row.achievement_id, row.unlocked_at])),
    claimedChallenges: new Set(claimedRows.map((row) => row.ref)),
    journal: journalRows,
    measurements: measurementRows,
    journeyCompleted: Number(rows<{ count: number }>(11)[0]?.count ?? 0),
    lifetimeWorkoutDays: Number(lifetime?.days ?? 0),
    lifetimeWorkouts: Number(lifetime?.workouts ?? 0),
    journeyStage: rows<{ to_stage: string }>(15)[0]?.to_stage ?? null,
    recoveryDays: new Set(rows<{ day_key: string }>(12).map((row) => row.day_key)),
    lastDiscomfortAt: Number(rows<{ latest: number | null }>(13)[0]?.latest ?? 0),
  }
}

/** Legacy streaks remain available for achievements tied to the former schedule. */
export function computeStreaks(
  ctx: UserContext,
): { current: number; best: number } {
  const trained = new Set(
    ctx.sessions.filter((session) => !session.journey).map((session) => localKey(session.startedAt, ctx.tzOffset)),
  )
  const scheduledRest = (key: string) => (ctx.schedule[String(weekdayOfKey(key))] ?? 0) === 0

  let current = 0
  for (let offset = 0; offset < 730; offset += 1) {
    const key = shiftKey(ctx.todayKey, -offset)
    if (trained.has(key)) {
      current += 1
      continue
    }
    if (scheduledRest(key)) continue
    if (offset === 0) continue // today is still available
    break
  }

  const allKeys = [...trained].sort()
  let best = 0
  let run = 0
  if (allKeys.length) {
    let cursor = allKeys[0]!
    const last = ctx.todayKey
    let guard = 0
    while (cursor <= last && guard < 3000) {
      guard += 1
      if (trained.has(cursor)) {
        run += 1
        best = Math.max(best, run)
      } else if (!scheduledRest(cursor)) {
        run = 0
      }
      cursor = shiftKey(cursor, 1)
    }
  }
  return { current, best: Math.max(best, current) }
}

function weekMetrics(ctx: UserContext): WeekMetrics {
  const weekStart = startOfWeekKey(ctx.todayKey)
  const keys = new Set<string>()
  for (const session of ctx.sessions) {
    const date = workoutDate(session, ctx.tzOffset)
    if (date >= weekStart && date <= ctx.todayKey) keys.add(session.id)
  }
  const weekSessions = ctx.sessions.filter((session) =>
    keys.has(session.id),
  )
  const activeDays = new Set(
    weekSessions.map((session) => workoutDate(session, ctx.tzOffset)),
  )
  const weekSets = ctx.recentSets.filter((set) => keys.has(set.sessionId))
  const holdSets = weekSets.filter((set) => set.exerciseId !== EASY_WALK_ID)
  const mobilitySessions = new Set(
    weekSets
      .filter((set) => {
        const exercise = exerciseById(set.exerciseId)
        return exercise?.pathway === 'mobility' && exercise.id !== 'full-body-warmup'
      })
      .map((set) => set.sessionId),
  )
  return {
    sessions: weekSessions.length,
    workouts: weekSessions.length,
    activeDays: activeDays.size,
    sets: weekSets.length,
    reps: weekSets.reduce((total, set) => total + set.reps, 0),
    holdSeconds: holdSets.reduce((total, set) => total + set.holdSeconds, 0),
    mobilityWorkouts: mobilitySessions.size,
    bestHold: holdSets.reduce((best, set) => Math.max(best, set.holdSeconds), 0),
  }
}

function setsInRange(ctx: UserContext, from: number, to: number) {
  return ctx.recentSets.filter(
    (set) => set.sessionStartedAt >= from && set.sessionStartedAt < to,
  )
}

/** A variation counts as cleared only after a logged set met its published target. */
function clearedInSkill(
  skill: (typeof SKILLS)[number],
  best: UserContext['bestByExercise'],
): number {
  return skill.chain.reduce((total, exerciseId) => {
    const exercise = exerciseById(exerciseId)
    const record = best.get(exerciseId)
    if (!exercise || !record) return total
    const target = defaultTargetsFor(exercise)
    const met = target.hold
      ? record.hold >= target.hold
      : target.reps
        ? record.reps >= target.reps
        : false
    return total + (met ? 1 : 0)
  }, 0)
}

function pathwayProgress(ctx: UserContext): PathwayProgress[] {
  const last30 = setsInRange(ctx, ctx.now - 30 * DAY, ctx.now + 1)
  const prior30 = setsInRange(ctx, ctx.now - 60 * DAY, ctx.now - 30 * DAY)

  return PATHWAY_ORDER.map((pathway) => {
    const skills = SKILLS.filter((skill) => skill.pathway === pathway && !skill.optional)
    let cleared = 0
    for (const skill of skills) {
      cleared += clearedInSkill(skill, ctx.bestByExercise)
    }
    const currentSets = last30.filter(
      (set) => exerciseById(set.exerciseId)?.pathway === pathway,
    )
    const previousSets = prior30.filter(
      (set) => exerciseById(set.exerciseId)?.pathway === pathway,
    )
    const sessions = new Set(currentSets.map((set) => set.sessionId)).size
    const trend =
      previousSets.length === 0
        ? currentSets.length > 0
          ? 100
          : 0
        : Math.round(((currentSets.length - previousSets.length) / previousSets.length) * 100)
    return {
      pathway,
      cleared,
      total: pathwayVariationCount(pathway),
      sessionsLast30: sessions,
      setsLast30: currentSets.length,
      trend,
    }
  })
}

function buildStats(ctx: UserContext, pathways: PathwayProgress[]): FitnessStats {
  const best = (ids: string[]) =>
    ids.reduce(
      (top, id) => Math.max(top, ctx.bestByExercise.get(id)?.reps ?? 0),
      0,
    )
  const bestHold = (ids: string[]) =>
    ids.reduce(
      (top, id) => Math.max(top, ctx.bestByExercise.get(id)?.hold ?? 0),
      0,
    )
  const pushChain = SKILLS.find((skill) => skill.id === 'push')!.chain
  const plankChain = SKILLS.find((skill) => skill.id === 'plank')!.chain
  const hollowChain = SKILLS.find((skill) => skill.id === 'hollow')!.chain
  const sideChain = SKILLS.find((skill) => skill.id === 'sideplank')!.chain

  const byWeek = new Map<string, Set<string>>()
  for (const session of ctx.sessions) {
    const key = workoutDate(session, ctx.tzOffset)
    const week = startOfWeekKey(key)
    const set = byWeek.get(week) ?? new Set<string>()
    set.add(key)
    byWeek.set(week, set)
  }
  const fullWeek = [...byWeek.values()].some((days) => days.size >= 5)

  const trainedPathways = new Set<Pathway>()
  for (const exerciseId of ctx.bestByExercise.keys()) {
    const exercise = exerciseById(exerciseId)
    if (exercise) trainedPathways.add(exercise.pathway)
  }

  const mobilitySessions = new Set(
    ctx.recentSets
      .filter((set) => {
        const exercise = exerciseById(set.exerciseId)
        return exercise?.pathway === 'mobility' && exercise.id !== 'full-body-warmup'
      })
      .map((set) => set.sessionId),
  ).size

  const stateFor = (id: string) => ctx.states.find((state) => state.skillId === id)
  const squatState = stateFor('squat')
  const squatMastery =
    squatState !== undefined &&
    squatState.currentExerciseId !== 'assisted-squat' &&
    (squatState.currentExerciseId === 'narrow-squat' ||
      (SKILLS.find((skill) => skill.id === 'squat')?.chain.indexOf(squatState.currentExerciseId) ?? 0) >= 4)

  const clearedVariations = pathways.reduce((total, entry) => total + entry.cleared, 0)

  const maxDifficulty = [...ctx.bestByExercise.keys()].reduce(
    (max, id) => Math.max(max, exerciseById(id)?.difficulty ?? 0),
    0,
  )

  return {
    workouts: ctx.lifetimeWorkouts,
    fullWeek,
    bestStreak: computeStreaks(ctx).best,
    bestPushupReps: best(pushChain),
    bestPlankHold: bestHold(plankChain),
    bestHollowHold: bestHold(hollowChain),
    squatMastery,
    coreControl:
      bestHold(hollowChain) >= 40 && bestHold(sideChain) >= 45,
    mobilitySessions,
    maxDifficulty,
    trainedPathways: trainedPathways.size,
    level: levelForXp(ctx.xp).level,
    clearedVariations,
    totalXp: ctx.xp,
  }
}

export function achievementViews(ctx: UserContext): AchievementView[] {
  return ACHIEVEMENTS.map(({ test: _test, ...definition }) => ({
    ...definition,
    unlockedAt: ctx.unlocked.get(definition.id) ?? null,
  }))
}

export function unlockedAchievements(ctx: UserContext): AchievementView[] {
  return achievementViews(ctx)
    .filter((achievement) => achievement.unlockedAt !== null)
    .sort((a, b) => (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0))
}

/** Unlock newly earned achievements and award their XP exactly once. */
export async function settleAchievements(
  db: Database,
  ctx: UserContext,
): Promise<{ xpEarned: number; newAchievements: AchievementView[] }> {
  const pathways = pathwayProgress(ctx)
  const stats = buildStats(ctx, pathways)
  const newlyUnlocked: AchievementView[] = []
  let xpEarned = 0
  const statements: Statement[] = []
  for (const achievement of ACHIEVEMENTS) {
    if (ctx.unlocked.has(achievement.id)) continue
    if (!achievement.test(stats)) continue
    statements.push(
      db
        .prepare(
          'INSERT INTO achievements (owner_sub, achievement_id, unlocked_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
        )
        .bind(ctx.sub, achievement.id, ctx.now),
      db
        .prepare(
          'INSERT INTO xp_events (id, owner_sub, amount, reason, ref, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
        )
        .bind(
          crypto.randomUUID(),
          ctx.sub,
          achievement.xp,
          `Achievement: ${achievement.name}`,
          `achievement:${achievement.id}`,
          ctx.now,
        ),
    )
    xpEarned += achievement.xp
    newlyUnlocked.push({
      id: achievement.id,
      name: achievement.name,
      description: achievement.description,
      category: achievement.category,
      xp: achievement.xp,
      unlockedAt: ctx.now,
    })
  }
  if (statements.length) await db.batch(statements)
  return { xpEarned, newAchievements: newlyUnlocked }
}

/** Weekly challenge progress based on stored sessions and sets only. */
export function weeklyChallengeView(ctx: UserContext) {
  const challenge = challengeForWeek(new Date(ctx.now))
  const metrics = weekMetrics(ctx)
  const value =
    challenge.metric === 'workouts'
      ? metrics.workouts
      : challenge.metric === 'activeDays'
        ? metrics.activeDays
        : challenge.metric === 'sets'
          ? metrics.sets
          : challenge.metric === 'reps'
            ? metrics.reps
            : challenge.metric === 'holdSeconds'
              ? metrics.holdSeconds
              : challenge.metric === 'mobilityWorkouts'
                ? metrics.mobilityWorkouts
                : metrics.bestHold
  const { id, name, description, target, unit, xp, key } = challenge
  return {
    id,
    name,
    description,
    progress: Math.min(value, target),
    target,
    unit,
    claimed: ctx.claimedChallenges.has(`challenge:${key}`),
    xp,
    key,
  }
}

function personalRecords(ctx: UserContext) {
  const rows: { exerciseId: string; name: string; label: string; kind: 'reps' | 'hold'; score: number }[] = []
  for (const exercise of EXERCISES) {
    if (exercise.id === EASY_WALK_ID) continue
    const best = ctx.bestByExercise.get(exercise.id)
    if (!best) continue
    if (best.reps > 0)
      rows.push({
        exerciseId: exercise.id,
        name: exercise.name,
        label: `${best.reps} reps`,
        kind: 'reps',
        score: best.reps,
      })
    if (best.hold > 0)
      rows.push({
        exerciseId: exercise.id,
        name: exercise.name,
        label: `${best.hold} seconds`,
        kind: 'hold',
        score: best.hold,
      })
  }
  const reps = rows.filter((row) => row.kind === 'reps').sort((a, b) => b.score - a.score).slice(0, 3)
  const holds = rows.filter((row) => row.kind === 'hold').sort((a, b) => b.score - a.score).slice(0, 2)
  return [...reps, ...holds]
}

function upcomingMilestones(ctx: UserContext, stats: FitnessStats): MilestoneView[] {
  return MILESTONES.map((milestone) => ({
    id: milestone.id,
    name: milestone.name,
    description: milestone.description,
    progress: Math.min(milestone.value(stats), milestone.target),
    target: milestone.target,
    unit: milestone.unit,
    hint: milestone.hint,
  }))
    .sort((a, b) => b.progress / b.target - a.progress / a.target)
}

export function buildDashboard(ctx: UserContext, journey: JourneyState): Dashboard {
  const level = levelForXp(ctx.xp)
  const weaknesses = pathwayProgress(ctx)
  const stats = buildStats(ctx, weaknesses)
  const streaks = computeStreaks(ctx)
  const today = journey.nextDay
  const completedToday = ctx.sessions.some(
    (session) => workoutDate(session, ctx.tzOffset) === ctx.todayKey,
  )
  const weekStart = startOfWeekKey(ctx.todayKey)
  const weekSessions = ctx.sessions.filter((session) => {
    const date = workoutDate(session, ctx.tzOffset)
    return date >= weekStart && date <= ctx.todayKey
  })
  const completedDays = new Set(
    weekSessions.map((session) => workoutDate(session, ctx.tzOffset)),
  ).size
  const minutes = Math.round(
    weekSessions.reduce((total, session) => total + session.durationSeconds, 0) / 60,
  )
  const recent = ctx.sessions.slice(0, 6)
  const achievements = unlockedAchievements(ctx)

  return {
    profile: {
      sub: ctx.sub,
      displayName: ctx.profile.displayName,
      createdAt: ctx.profile.createdAt,
    },
    level,
    totalWorkouts: ctx.lifetimeWorkouts,
    streak: streaks.current,
    bestStreak: streaks.best,
    week: {
      completedDays,
      goalDays: ctx.weeklyGoal,
      sessions: weekSessions.length,
      minutes,
    },
    today: {
      dayIndex: today?.index ?? 0,
      dayName: today?.name ?? `${journey.stage.name} ${journey.stage.completed === journey.stage.total ? 'complete' : 'training'}`,
      focus: today?.focus ?? ['mobility'],
      isRestDay: journey.recommendation.kind === 'recovery',
      activeSessionId: ctx.activeSession?.id ?? null,
      completedToday,
      exerciseMinutes: today?.exerciseMinutes ?? 0,
      exercises: (today?.items ?? [])
        .filter((item) => item.exerciseId !== 'full-body-warmup')
        .map((item) => {
          const exercise = exerciseById(item.exerciseId)
          return {
            exerciseId: item.exerciseId,
            name: exercise?.name ?? item.exerciseId,
            sets: item.sets,
            reps: item.reps,
            hold: item.hold,
            eachSide: item.eachSide,
          }
        }),
    },
    pathways: weaknesses,
    achievements,
    recentAchievements: achievements.slice(0, 3),
    records: personalRecords(ctx),
    milestones: upcomingMilestones(ctx, stats),
    recentSessions: recent,
    weeklyChallenge: weeklyChallengeView(ctx),
  }
}

/** Latest performance per exercise for the current skill variation. */
export function skillViews(ctx: UserContext): SkillView[] {
  const performance = new Map<string, SessionPerformance[]>()
  const grouped = new Map<string, Map<string, SetLike[]>>()
  for (const set of ctx.recentSets) {
    const bySession = grouped.get(set.exerciseId) ?? new Map<string, SetLike[]>()
    const list = bySession.get(set.sessionId) ?? []
    list.push(set)
    bySession.set(set.sessionId, list)
    grouped.set(set.exerciseId, bySession)
  }
  for (const [exerciseId, sessions] of grouped) {
    const rows: SessionPerformance[] = []
    for (const [sessionId, sets] of sessions) {
      const startedAt = sets[0]?.sessionStartedAt ?? 0
      rows.push({
        sessionId,
        completedAt: startedAt,
        sets: sets.map((set) => ({
          reps: set.reps,
          holdSeconds: set.holdSeconds,
          difficulty: set.difficulty,
          form: set.form,
        })),
      })
    }
    rows.sort((a, b) => b.completedAt - a.completedAt)
    performance.set(exerciseId, rows)
  }

  return SKILLS.map((skill) => {
    const state =
      ctx.states.find((item) => item.skillId === skill.id) ?? {
        skillId: skill.id,
        currentExerciseId: skill.chain[0]!,
        targetSets: 3,
        targetReps: null,
        targetHold: null,
        difficultyRating: null,
        formRating: null,
        bestReps: 0,
        bestHold: 0,
        updatedAt: ctx.now,
      }
    const currentExercise =
      exerciseById(state.currentExerciseId) ?? exerciseById(skill.chain[0]!)!
    const defaults = defaultTargetsFor(currentExercise)
    const target = {
      sets: state.targetSets || defaults.sets,
      reps: state.targetReps ?? defaults.reps,
      hold: state.targetHold ?? defaults.hold,
    }
    const history = (performance.get(state.currentExerciseId) ?? []).slice(0, 8)
    const recommendation = evaluateProgression({
      skill,
      currentExerciseId: state.currentExerciseId,
      target,
      history,
    })
    const position = skillPosition(skill, state.currentExerciseId)
    const points: SkillHistoryPoint[] = history.map((entry) => ({
      exerciseId: state.currentExerciseId,
      date: entry.completedAt,
      bestReps: Math.max(...entry.sets.map((set) => set.reps), 0),
      bestHold: Math.max(...entry.sets.map((set) => set.holdSeconds), 0),
      sets: entry.sets.length,
      difficulty: entry.sets.find((set) => set.difficulty !== null)?.difficulty ?? null,
      form: entry.sets.find((set) => set.form !== null)?.form ?? null,
    }))
    return {
      skill,
      currentExercise,
      state,
      position: position.position,
      chainLength: position.chainLength,
      progress: position.progress,
      recommendation,
      history: points,
    }
  })
}

export function buildAnalytics(ctx: UserContext): Analytics {
  const weeks: Analytics['weekly'] = []
  const weekStart = startOfWeekKey(ctx.todayKey)
  for (let index = 7; index >= 0; index -= 1) {
    const startKey = shiftKey(weekStart, -7 * index)
    const endKey = shiftKey(startKey, 7)
    const sessions = ctx.sessions.filter((session) => {
      const key = localKey(session.startedAt, ctx.tzOffset)
      return key >= startKey && key < endKey
    })
    const sessionIds = new Set(sessions.map((session) => session.id))
    const sets = ctx.recentSets.filter((set) => sessionIds.has(set.sessionId))
    weeks.push({
      week: startKey,
      sessions: sessions.length,
      sets: sets.length,
      reps: sets.reduce((total, set) => total + set.reps, 0),
      holdSeconds: sets.reduce((total, set) => total + (set.exerciseId === EASY_WALK_ID ? 0 : set.holdSeconds), 0),
    })
  }

  const repsByPathway = { upper: 0, lower: 0, core: 0, skill: 0, mobility: 0 } as Record<Pathway, number>
  const holdSecondsByPathway = { upper: 0, lower: 0, core: 0, skill: 0, mobility: 0 } as Record<Pathway, number>
  for (const set of ctx.recentSets) {
    const exercise = exerciseById(set.exerciseId)
    if (!exercise || exercise.id === EASY_WALK_ID) continue
    repsByPathway[exercise.pathway] += set.reps
    holdSecondsByPathway[exercise.pathway] += set.holdSeconds
  }

  const exerciseRows = new Map<
    string,
    { exerciseId: string; name: string; pathway: Pathway; sessions: Set<string>; lastTrained: number; bestReps: number; bestHold: number }
  >()
  for (const exercise of EXERCISES) {
    if (exercise.id === EASY_WALK_ID) continue
    const best = ctx.bestByExercise.get(exercise.id)
    if (!best) continue
    exerciseRows.set(exercise.id, {
      exerciseId: exercise.id,
      name: exercise.name,
      pathway: exercise.pathway,
      sessions: new Set(),
      lastTrained: 0,
      bestReps: best.reps,
      bestHold: best.hold,
    })
  }
  for (const set of ctx.recentSets) {
    const row = exerciseRows.get(set.exerciseId)
    if (!row) continue
    row.sessions.add(set.sessionId)
    row.lastTrained = Math.max(row.lastTrained, set.sessionStartedAt)
  }

  const skills = skillViews(ctx).map((view) => ({
    skillId: view.skill.id,
    name: view.skill.name,
    pathway: view.skill.pathway,
    currentExerciseId: view.currentExercise.id,
    currentName: view.currentExercise.name,
    chainLength: view.chainLength,
    position: view.position,
    progress: view.progress,
  }))

  return {
    weekly: weeks,
    pathways: pathwayProgress(ctx),
    exerciseCount: exerciseRows.size,
    holdSecondsByPathway,
    repsByPathway,
    exercises: [...exerciseRows.values()]
      .map((row) => ({
        exerciseId: row.exerciseId,
        name: row.name,
        pathway: row.pathway,
        sessions: row.sessions.size,
        lastTrained: row.lastTrained || null,
        bestReps: row.bestReps,
        bestHold: row.bestHold,
      }))
      .sort((a, b) => (b.lastTrained ?? 0) - (a.lastTrained ?? 0)),
    skills,
  }
}

export function workoutDate(session: WorkoutSession, tzOffset: number): string {
  return localKey(session.completedAt ?? session.startedAt, tzOffset)
}

export async function buildCalendar(
  db: Database,
  sub: string,
  monthKey: string,
  tzOffset: number,
): Promise<{ days: JourneyCalendarDay[]; month: string }> {
  const start = new Date(`${monthKey}-01T00:00:00Z`)
  const next = new Date(start)
  next.setUTCMonth(next.getUTCMonth() + 1)
  const nextMonthKey = next.toISOString().slice(0, 10)
  const offset = tzOffset * 60_000
  const [workouts, recovery] = await db.batch([
    db.prepare(`SELECT s.*, j.kind AS journey_kind, j.workout_json AS journey_workout_json, j.counted AS journey_counted
      FROM sessions s LEFT JOIN ${JOURNEY_WORKOUTS} j ON j.session_id = s.id AND j.owner_sub = s.owner_sub
      WHERE s.owner_sub = ? AND s.status IN ('completed', 'active')
      AND COALESCE(s.completed_at, s.started_at) >= ? AND COALESCE(s.completed_at, s.started_at) < ?
      ORDER BY s.started_at`).bind(sub, start.getTime() + offset, next.getTime() + offset),
    db.prepare('SELECT day_key FROM journey_recovery_days WHERE owner_sub = ? AND day_key >= ? AND day_key < ?')
      .bind(sub, `${monthKey}-01`, nextMonthKey),
  ])
  const history = ((workouts?.results ?? []) as SessionRow[]).map(mapSession)
  const recoveryDays = new Set(((recovery?.results ?? []) as { day_key: string }[]).map((row) => row.day_key))
  const daysInMonth = (next.getTime() - start.getTime()) / DAY
  const days: JourneyCalendarDay[] = []
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${monthKey}-${pad(day)}`
    const weekday = weekdayOfKey(date)
    const onDate = history.filter((session) => workoutDate(session, tzOffset) === date)
    const sessions = onDate
      .map((session) => ({
        id: session.id,
        dayName: session.dayName,
        durationSeconds: session.durationSeconds,
        programmeDay: session.journey?.counted ? session.journey.day.index : null,
      }))
    const hasActive = onDate.some((session) => session.status === 'active')
    const completed = onDate.some((session) => session.status === 'completed')
    days.push({
      date,
      weekday,
      sessions,
      status: hasActive && !completed
        ? 'active'
        : completed
          ? 'completed'
          : recoveryDays.has(date) ? 'rest' : 'open',
    })
  }
  return { days, month: monthKey }
}

export function journalViews(ctx: UserContext) {
  return ctx.journal.map(mapJournal)
}

export function measurementViews(ctx: UserContext) {
  return ctx.measurements.map(mapMeasurement)
}

/** Human-readable recovery guidance, never medical advice. */
export function recoveryAdvice(input: {
  difficulty: number | null
  soreness: number | null
  sleep: number | null
  energy: number | null
}): string {
  const notes: string[] = []
  if ((input.difficulty ?? 0) >= 4 || (input.soreness ?? 0) >= 4)
    notes.push(
      'You rated this session hard or reported notable soreness. Take a full recovery day, keep only gentle mobility, and return when the soreness has settled.',
    )
  if ((input.sleep ?? 5) <= 2)
    notes.push(
      'Low sleep makes training feel harder than it is. Prioritise sleep before adding volume, and consider a lighter set count next session.',
    )
  if ((input.energy ?? 5) <= 2)
    notes.push(
      'Low energy today is a signal, not a failure. A short mobility session counts; skip the hard sets.',
    )
  if (!notes.length)
    notes.push(
      'Good recovery markers. Hydrate, eat enough protein, and let the next session be normal rather than maximal.',
    )
  notes.push('This is general guidance, not medical advice. Sharp or persistent pain deserves a professional opinion.')
  return notes.join(' ')
}
