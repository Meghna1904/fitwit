import type { PlanDay, PlanItem, Schedule } from './types.js'

export const EASY_WALK_ID = 'easy-walk'

const warmup: PlanItem = { exerciseId: 'full-body-warmup', sets: 1, hold: 120 }
const walk = (minutes: number): PlanItem => ({
  exerciseId: EASY_WALK_ID, sets: 1, hold: minutes * 60,
})

/** Three full-body strength sessions with easier movement days between them. */
export const PROGRAM: PlanDay[] = [
  {
    index: 1,
    name: 'Day 1 — Gentle Full Body',
    focus: ['lower', 'upper', 'core'],
    warmupMinutes: 2,
    exerciseMinutes: 10,
    items: [
      warmup,
      { exerciseId: 'assisted-squat', sets: 1, reps: 5, note: 'Use a shallow bend and light wall or doorway support.' },
      { exerciseId: 'wall-pushup', sets: 1, reps: 5 },
      { exerciseId: 'glute-bridge', sets: 1, reps: 6 },
      { exerciseId: 'calf-raise', sets: 1, reps: 5 },
      { exerciseId: 'dead-bug', sets: 1, reps: 4, eachSide: true },
      walk(10),
    ],
  },
  {
    index: 2,
    name: 'Day 2 — Easy Mobility',
    focus: ['mobility', 'lower'],
    warmupMinutes: 2,
    exerciseMinutes: 10,
    items: [
      warmup,
      { exerciseId: 'wall-angels', sets: 1, reps: 5 },
      { exerciseId: 'ankle-dorsiflexion-wall', sets: 1, reps: 5, eachSide: true },
      { exerciseId: 'cat-cow', sets: 1, reps: 5 },
      { exerciseId: 'hip-flexor-stretch', sets: 1, hold: 20, eachSide: true },
      { exerciseId: 'single-leg-stand', sets: 1, hold: 10, eachSide: true },
      walk(10),
    ],
  },
  {
    index: 3,
    name: 'Day 3 — Knees & Full Body',
    focus: ['lower', 'upper', 'core'],
    warmupMinutes: 2,
    exerciseMinutes: 11,
    items: [
      warmup,
      { exerciseId: 'assisted-squat', sets: 1, reps: 6, note: 'Keep the same shallow range. Repeat 5 reps if that feels better today.' },
      { exerciseId: 'wall-pushup', sets: 1, reps: 5 },
      { exerciseId: 'glute-bridge', sets: 1, reps: 6 },
      { exerciseId: 'calf-raise', sets: 1, reps: 6 },
      { exerciseId: 'dead-bug', sets: 1, reps: 4, eachSide: true },
      walk(11),
    ],
  },
  {
    index: 4,
    name: 'Day 4 — Balance & Mobility',
    focus: ['mobility', 'lower'],
    warmupMinutes: 2,
    exerciseMinutes: 11,
    items: [
      warmup,
      { exerciseId: 'wall-angels', sets: 1, reps: 5 },
      { exerciseId: 'ankle-dorsiflexion-wall', sets: 1, reps: 6, eachSide: true },
      { exerciseId: 'cat-cow', sets: 1, reps: 5 },
      { exerciseId: 'hip-flexor-stretch', sets: 1, hold: 20, eachSide: true },
      { exerciseId: 'single-leg-stand', sets: 1, hold: 12, eachSide: true },
      walk(11),
    ],
  },
  {
    index: 5,
    name: 'Day 5 — Full Body & Steady Steps',
    focus: ['lower', 'upper', 'core'],
    warmupMinutes: 2,
    exerciseMinutes: 12,
    items: [
      warmup,
      { exerciseId: 'assisted-squat', sets: 1, reps: 6 },
      { exerciseId: 'wall-pushup', sets: 1, reps: 6 },
      { exerciseId: 'glute-bridge', sets: 1, reps: 7 },
      { exerciseId: 'calf-raise', sets: 1, reps: 6 },
      { exerciseId: 'dead-bug', sets: 1, reps: 5, eachSide: true },
      walk(12),
    ],
  },
]

const prescribedById = new Map<string, PlanItem>()
for (const day of PROGRAM)
  for (const item of day.items)
    if (!prescribedById.has(item.exerciseId)) prescribedById.set(item.exerciseId, item)

/**
 * The programme's first prescription of an exercise. Exercises can appear on several
 * days with different set counts; this is the single target a skill starts from.
 */
export function prescribedItem(exerciseId: string): PlanItem | undefined {
  return prescribedById.get(exerciseId)
}

/** Monday–Friday train, Saturday and Sunday recover. */
export const DEFAULT_SCHEDULE: Schedule = {
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 0,
  '7': 0,
}

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

/** Monday = 1 … Sunday = 7, matching the stored schedule keys. */
export function weekdayKey(date: Date): number {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

export function scheduleFor(day: PlanDay) {
  return { dayIndex: day.index, name: day.name, focus: day.focus }
}

/** Returns the plan day scheduled for a date, or null on a recovery day. */
export function plannedDayFor(
  date: Date,
  schedule: Schedule,
  days: PlanDay[] = PROGRAM,
): PlanDay | null {
  const index = schedule[String(weekdayKey(date))] ?? 0
  if (!index) return null
  return days.find((day) => day.index === index) ?? null
}

/** Local ISO date key (YYYY-MM-DD) without UTC drift. */
export function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function startOfWeek(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  copy.setDate(copy.getDate() - (weekdayKey(copy) - 1))
  return copy
}
