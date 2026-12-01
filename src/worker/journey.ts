import { FOUNDATION_STAGE, JOURNEY_DAYS, MINIMUM_WORKOUT, PROGRAMME_STAGES, nextProgrammeStage, stageWorkout } from '../shared/journey.js'
import type { JourneyState, PlanDay, ProgrammeStage, SessionSummary, SetLog, StageReview, WorkoutSession } from '../shared/types.js'
import { JOURNEY_WORKOUTS, mapJournal, mapSet, type SetRow } from './db.js'
import type { Database } from './database.js'
import { localKey, shiftKey, startOfWeekKey, weekdayOfKey, workoutDate, type UserContext } from './metrics.js'

const DAY_MS = 86_400_000
const RATING_WINDOW_MS = 42 * DAY_MS

const average = (values: number[]) => values.length ? values.reduce((total, value) => total + value, 0) / values.length : null

export function buildJourney(ctx: UserContext): JourneyState {
  const today = ctx.todayKey
  const weekStart = startOfWeekKey(today)
  const completedDates = new Set<string>()
  let weeklyWorkouts = 0
  for (const session of ctx.sessions) {
    const date = workoutDate(session, ctx.tzOffset)
    if (date <= today) completedDates.add(date)
    if (date >= weekStart && date <= today) weeklyWorkouts += 1
  }

  const checkIn = ctx.journal.find((entry) => entry.entry_date === today)
  const recentCheckIn = ctx.journal.find((entry) => entry.entry_date < today && entry.entry_date >= shiftKey(today, -2))
  const recoveryLogged = ctx.recoveryDays.has(today)
  const workedOutToday = ctx.sessions.some((session) => session.journey && workoutDate(session, ctx.tzOffset) === today)
  const latest = ctx.sessions.reduce<WorkoutSession | undefined>((selected, session) => {
    const date = workoutDate(session, ctx.tzOffset)
    return date <= today && (session.completedAt ?? 0) > (selected?.completedAt ?? 0) ? session : selected
  }, undefined)
  const recentSets = latest && workoutDate(latest, ctx.tzOffset) >= shiftKey(today, -2)
    ? ctx.recentSets.filter((set) => set.sessionId === latest.id)
    : []
  const form = recentSets.flatMap((set) => set.form === null ? [] : [set.form])
  const difficulty = recentSets.flatMap((set) => set.difficulty === null ? [] : [set.difficulty])

  let recommendation: JourneyState['recommendation'] = { kind: 'workout', reason: null }
  if (recoveryLogged) {
    recommendation = { kind: 'recovery', reason: 'You logged today as a recovery day.' }
  } else if ((checkIn?.soreness ?? 0) >= 4) {
    recommendation = { kind: 'recovery', reason: 'You reported high soreness today.' }
  } else if ([1, 2, 3].every((daysAgo) => completedDates.has(shiftKey(today, -daysAgo)))) {
    recommendation = { kind: 'recovery', reason: 'You trained on each of the last three days.' }
  } else if (weekdayOfKey(today) >= 6 && weeklyWorkouts >= 3) {
    recommendation = { kind: 'recovery', reason: 'You’ve completed at least three workouts this week.' }
  } else if ((checkIn?.energy ?? 5) <= 2 || (checkIn?.sleep ?? 5) <= 2) {
    recommendation = { kind: 'minimum', reason: 'You reported low energy or sleep today.' }
  } else if (
    ctx.lastDiscomfortAt >= ctx.now - 2 * DAY_MS ||
    (checkIn?.difficulty ?? 0) >= 4 || (recentCheckIn?.difficulty ?? 0) >= 4 ||
    (recentCheckIn?.soreness ?? 0) >= 4 ||
    (average(form) ?? 5) <= 2.5 || (average(difficulty) ?? 0) >= 4
  ) {
    recommendation = { kind: 'minimum', reason: 'Recent training or recovery ratings suggest an easier session.' }
  }

  const stage = PROGRAMME_STAGES.find((entry) => entry.id === ctx.journeyStage) ?? FOUNDATION_STAGE
  const total = stage.lastDay === null ? null : stage.lastDay - stage.firstDay + 1
  const completed = Math.max(0, Math.min(ctx.journeyCompleted, stage.lastDay ?? Infinity) - stage.firstDay + 1)
  const lastRepeat = ctx.sessions.find((session) => session.journey?.kind === 'repeat')?.journey?.day.index
  // Keep familiar repeats below the later endurance volume, alternating the type of work.
  const repeatLimit = Math.min(ctx.journeyCompleted, 20)
  const repeatOptions = JOURNEY_DAYS.slice(Math.max(0, repeatLimit - 2), repeatLimit)
  const repeat = repeatOptions.find((day) => day.index !== lastRepeat) ?? repeatOptions[0]

  return {
    completed: ctx.journeyCompleted,
    total: stage.lastDay ?? ctx.journeyCompleted,
    stage: { ...stage, completed, total },
    lifetimeWorkoutDays: ctx.lifetimeWorkoutDays,
    nextDay: stageWorkout(stage, ctx.journeyCompleted + 1),
    repeatDay: repeat ? { ...repeat, name: `Easier repeat · ${repeat.name.split(' — ')[1]}` } : null,
    review: null,
    minimumMinutes: MINIMUM_WORKOUT.exerciseMinutes,
    workedOutToday,
    recoveryLogged,
    recommendation,
    todayCheckIn: checkIn ? mapJournal(checkIn) : null,
  }
}

type ReviewSession = {
  at: number
  durationSeconds: number
  workout: PlanDay
  sets: SetLog[]
  records: SessionSummary['personalRecords']
  counted: boolean
  repeat: boolean
}

function stageReadiness(ctx: UserContext, recent: ReviewSession[]): StageReview['readiness'] {
  const cutoff = shiftKey(ctx.todayKey, -6)
  const checkIns = ctx.journal.filter((row) => row.entry_date >= cutoff && row.entry_date <= ctx.todayKey)
  const latestRatings = recent.slice(-4).map((session) => {
    const form = average(session.sets.flatMap((set) => set.form === null ? [] : [set.form]))
    const difficulty = average(session.sets.flatMap((set) => set.difficulty === null ? [] : [set.difficulty]))
    const prescribedSets = session.workout.items.reduce((total, item) => total + item.sets, 0)
    const reached = session.workout.items.reduce((total, item) => total + Math.min(item.sets,
      session.sets.filter((set) => set.exerciseId === item.exerciseId &&
        (item.hold ? set.holdSeconds >= item.hold : set.reps >= (item.reps ?? 1))).length), 0)
    return { at: session.at, form, difficulty, reachedTargets: prescribedSets > 0 && reached === prescribedSets,
      rated: session.sets.length > 0 && session.sets.every((set) => set.form !== null && set.difficulty !== null) }
  })

  const strenuous = latestRatings.filter((rating) => rating.at >= ctx.now - 7 * DAY_MS &&
    ((rating.form ?? 5) < 3 || (rating.difficulty ?? 0) >= 4.5))
  const soreToday = checkIns.some((row) => row.entry_date === ctx.todayKey && row.soreness >= 4)
  if (ctx.lastDiscomfortAt >= ctx.now - 3 * DAY_MS || soreToday || strenuous.length >= 2 ||
      checkIns.filter((row) => row.soreness >= 4).length >= 2) {
    return { kind: 'recovery', reason: 'Recent soreness, discomfort or demanding sessions suggest taking time to recover and reducing intensity for now.' }
  }
  const steady = latestRatings.filter((rating) => rating.at >= ctx.now - RATING_WINDOW_MS && rating.rated && rating.reachedTargets &&
    (rating.form ?? 0) >= 4 && (rating.difficulty ?? 5) <= 3)
  const latestCheckIn = checkIns[0]
  const lowRecovery = latestCheckIn && (latestCheckIn.energy <= 2 || latestCheckIn.sleep <= 2 ||
    latestCheckIn.soreness >= 4 || latestCheckIn.difficulty >= 4)
  const recoveredToday = ctx.recoveryDays.has(ctx.todayKey)
  if (steady.length >= 3 && !lowRecovery && !recoveredToday) {
    return { kind: 'advance', reason: 'At least three recent workouts met their targets with good form and manageable difficulty. You can move on at your current intensity.' }
  }
  return { kind: 'extend', reason: 'Repeat familiar sessions to build consistency or log more form and difficulty ratings before moving on.' }
}

export async function loadStageReview(db: Database, ctx: UserContext, stage: ProgrammeStage): Promise<StageReview> {
  const reviewWorkout = `FROM ${JOURNEY_WORKOUTS} j JOIN sessions s ON s.id = j.session_id AND s.owner_sub = j.owner_sub
    WHERE j.owner_sub = ? AND j.stage_id = ? AND s.status = 'completed'`
  const [workouts, logs] = await db.batch([
    db.prepare(`SELECT s.id, s.completed_at, s.duration_seconds, s.summary_json, j.workout_json, j.counted, j.kind
      ${reviewWorkout} ORDER BY s.completed_at, s.started_at, s.id`).bind(ctx.sub, stage.id),
    db.prepare(`SELECT l.* FROM set_logs l JOIN (SELECT s.id ${reviewWorkout}) review ON l.session_id = review.id
      WHERE l.owner_sub = ? ORDER BY l.set_index`).bind(ctx.sub, stage.id, ctx.sub),
  ])
  const sets = new Map<string, SetLog[]>()
  for (const row of (logs?.results ?? []) as SetRow[]) {
    const entries = sets.get(row.session_id) ?? []
    entries.push(mapSet(row))
    sets.set(row.session_id, entries)
  }
  const rows = (workouts?.results ?? []) as {
    id: string; completed_at: number; duration_seconds: number; summary_json: string | null; workout_json: string;
    counted: number; kind: 'repeat' | 'programme'
  }[]
  const sessions: ReviewSession[] = rows.map((row) => ({
    at: Number(row.completed_at), durationSeconds: row.duration_seconds,
    workout: JSON.parse(row.workout_json) as PlanDay, sets: sets.get(row.id) ?? [],
    records: row.summary_json ? (JSON.parse(row.summary_json) as SessionSummary).personalRecords ?? [] : [],
    counted: row.counted === 1,
    repeat: row.kind === 'repeat',
  }))

  const measures = new Map<string, StageReview['improvements'][number]>()
  const records = new Map<string, StageReview['personalRecords'][number]>()
  const dates = new Set<string>()
  for (const session of sessions) {
    dates.add(localKey(session.at, ctx.tzOffset))
    for (const record of session.records) records.set(record.exerciseId, record)
    if (!session.counted) continue
    const bestThisWorkout = new Map<string, StageReview['improvements'][number]>()
    for (const set of session.sets) {
      for (const [metric, value] of [['reps', set.reps], ['seconds', set.holdSeconds]] as const) {
        if (value <= 0) continue
        const key = `${set.exerciseId}:${metric}`
        if (value > (bestThisWorkout.get(key)?.latest ?? 0))
          bestThisWorkout.set(key, { exerciseId: set.exerciseId, metric, first: value, latest: value })
      }
    }
    for (const [key, measure] of bestThisWorkout) {
      const first = measures.get(key)?.first ?? measure.first
      measures.set(key, { ...measure, first })
    }
  }
  const weeks = [...new Set([...dates].map(startOfWeekKey))].sort()
  const elapsedWeeks = weeks.length ? 1 + (Date.parse(weeks.at(-1)!) - Date.parse(weeks[0]!)) / (7 * DAY_MS) : 0
  const programmeWorkouts = sessions.filter((session) => session.counted).length
  const repeatWorkouts = sessions.filter((session) => session.repeat).length
  return {
    stage,
    nextStage: nextProgrammeStage(stage.id),
    programmeWorkouts,
    repeatWorkouts,
    partialWorkouts: sessions.length - programmeWorkouts - repeatWorkouts,
    durationSeconds: sessions.reduce((total, session) => total + session.durationSeconds, 0),
    activeDays: dates.size,
    activeWeeks: weeks.length,
    elapsedWeeks,
    improvements: [...measures.values()].filter((measure) => measure.latest > measure.first),
    personalRecords: [...records.values()],
    readiness: stageReadiness(ctx, sessions),
  }
}
