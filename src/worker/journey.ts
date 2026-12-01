import { JOURNEY_DAYS, MINIMUM_WORKOUT } from '../shared/journey.js'
import type { JourneyState, WorkoutSession } from '../shared/types.js'
import { mapJournal } from './db.js'
import { shiftKey, startOfWeekKey, weekdayOfKey, workoutDate, type UserContext } from './metrics.js'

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
  const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length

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
    ctx.lastDiscomfortAt >= ctx.now - 2 * 86_400_000 ||
    (checkIn?.difficulty ?? 0) >= 4 || (recentCheckIn?.difficulty ?? 0) >= 4 ||
    (recentCheckIn?.soreness ?? 0) >= 4 ||
    (form.length > 0 && average(form) <= 2.5) ||
    (difficulty.length > 0 && average(difficulty) >= 4)
  ) {
    recommendation = { kind: 'minimum', reason: 'Recent training or recovery ratings suggest an easier session.' }
  }

  return {
    completed: ctx.journeyCompleted,
    total: JOURNEY_DAYS.length,
    nextDay: JOURNEY_DAYS[ctx.journeyCompleted] ?? null,
    minimumMinutes: MINIMUM_WORKOUT.exerciseMinutes,
    workedOutToday,
    recoveryLogged,
    recommendation,
    todayCheckIn: checkIn ? mapJournal(checkIn) : null,
  }
}
