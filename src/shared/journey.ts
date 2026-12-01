import type { JourneyDay, PlanDay, PlanItem, ProgrammeStage, ProgrammeStageId } from './types.js'

export const PROGRAMME_STAGES: readonly ProgrammeStage[] = [
  { id: 'foundation', name: 'Beginner foundation', firstDay: 1, lastDay: 28, minutes: '5–20 min' },
  { id: 'build', name: 'Build', firstDay: 29, lastDay: 56, minutes: '15–25 min' },
  { id: 'advance', name: 'Advance', firstDay: 57, lastDay: 84, minutes: '20–30 min' },
  { id: 'continuous', name: 'Continuous training', firstDay: 85, lastDay: null, minutes: 'Flexible duration' },
]

export const FOUNDATION_STAGE = PROGRAMME_STAGES[0]!

export function nextProgrammeStage(id: ProgrammeStageId): ProgrammeStage | null {
  const position = PROGRAMME_STAGES.findIndex((stage) => stage.id === id)
  return PROGRAMME_STAGES[position + 1] ?? null
}

export const JOURNEY_PHASES = [
  { name: 'Activation', minutes: '5–7', durations: [5, 5, 6, 6, 7, 7, 7] },
  { name: 'Foundation', minutes: '8–10', durations: [8, 8, 9, 9, 10, 10, 10] },
  { name: 'Strength', minutes: '12–15', durations: [12, 12, 13, 13, 14, 14, 15] },
  { name: 'Endurance', minutes: '15–20', durations: [15, 16, 16, 17, 18, 19, 20] },
] as const

const reps = (exerciseId: string, repetitions: number, sets = 1, eachSide = false): PlanItem =>
  ({ exerciseId, sets, reps: repetitions, eachSide })
const time = (exerciseId: string, hold: number, eachSide = false, sets = 1): PlanItem =>
  ({ exerciseId, sets, hold, eachSide })

function activation(day: number, strength: boolean): PlanItem[] {
  const stage = day <= 2 ? 0 : day <= 4 ? 1 : 2
  const count = [5, 6, 8][stage]!
  return [
    time('march-in-place', stage === 2 ? 90 : 60),
    time('shoulder-rolls-arm-circles', stage === 0 ? 20 : 30),
    ...(strength ? [reps('chair-squat', count)] : [time('single-leg-stand', 10 + stage * 5, true)]),
    reps('seated-knee-extension', count, 1, true),
    ...(strength ? [reps('wall-pushup', count)] : [reps('wall-angels', count)]),
    reps('calf-raise', [5, 8, 10][stage]!),
    ...(stage > 0 ? [reps('glute-bridge', stage === 1 ? 5 : 8), reps('cat-cow', 5)] : []),
  ]
}

function laterSession(phase: number, strength: boolean, position: number): PlanItem[] {
  const endurance = phase === 3
  const foundation = phase === 1
  const rounds = phase >= 2 ? 2 : 1
  const count = foundation ? 8 + Math.floor(position / 3) : endurance ? 10 + Math.floor(position / 3) : 9 + Math.floor(position / 3)
  const march = [90, 90, 120, 150 + position * 5][phase]!
  const start = [time('march-in-place', march), time('shoulder-rolls-arm-circles', foundation ? 30 : endurance ? 60 : 45)]
  const cardio = foundation ? [] : [time('low-impact-step-jack', endurance ? 75 + position * 5 : 45, false, endurance ? 2 : 1)]
  const cooldown = [reps('cat-cow', count), time('standing-side-stretch', foundation ? 15 : endurance ? 30 : 20, true)]
  if (strength) return [
    ...start,
    reps('chair-squat', count, rounds),
    reps('seated-knee-extension', Math.min(15, count + phase - 1), endurance ? 2 : 1, true),
    reps('wall-pushup', count, rounds),
    reps('glute-bridge', count, rounds),
    reps('calf-raise', endurance ? 15 + position : count + 2, rounds),
    time('knee-plank', foundation ? 15 : endurance ? 25 + position : 20, false, rounds),
    ...(foundation ? [reps('standing-side-leg-raise', count, 1, true)] : [reps('bird-dog', endurance ? 8 : 6, rounds, true)]),
    ...cardio,
    ...cooldown,
  ]

  return [
    ...start,
    reps('wall-angels', count, rounds),
    reps('ankle-dorsiflexion-wall', count, rounds, true),
    time('single-leg-stand', foundation ? 15 : endurance ? 25 + position : 20, true, rounds),
    reps('standing-side-leg-raise', count, 1, true),
    ...(foundation ? [reps('dead-bug', 5, 1, true)] : [reps('straight-leg-raise', endurance ? 10 : 8, rounds, true)]),
    time('hip-flexor-stretch', foundation ? 20 : 30, true, rounds),
    ...cardio,
    ...cooldown,
    ...(endurance ? [time('doorway-chest-stretch', 30, true, 2)] : []),
  ]
}

export const JOURNEY_DAYS: JourneyDay[] = JOURNEY_PHASES.flatMap((phase, phaseIndex) =>
  phase.durations.map((exerciseMinutes, position) => {
    const index = phaseIndex * 7 + position + 1
    const strength = index % 2 === 1
    const name = strength ? 'Full-body strength' : 'Mobility & balance'
    return {
      index,
      name: `Day ${index} — ${name}`,
      phase: phase.name,
      emphasis: strength ? 'Strength' : 'Mobility',
      focus: strength ? ['lower', 'upper', 'core'] : ['mobility', 'lower', 'core'],
      warmupMinutes: phaseIndex < 2 ? 1 : 2,
      exerciseMinutes,
      items: phaseIndex === 0 ? activation(index, strength) : laterSession(phaseIndex, strength, position),
    }
  }),
)

// Each stage supplies its own prescriptions. Day 29 is a familiar bridge into Build.
const STAGE_WORKOUTS: Partial<Record<ProgrammeStageId, readonly JourneyDay[]>> = {
  foundation: JOURNEY_DAYS,
  build: [{
    ...JOURNEY_DAYS[21]!,
    index: 29,
    name: 'Day 29 — Mobility & balance',
    phase: 'Build',
  }],
}

export function stageWorkout(stage: ProgrammeStage, day: number): JourneyDay | null {
  if (day < stage.firstDay || (stage.lastDay !== null && day > stage.lastDay)) return null
  return STAGE_WORKOUTS[stage.id]?.find((workout) => workout.index === day) ?? null
}

export const MINIMUM_WORKOUT: PlanDay = {
  index: 0,
  name: 'Minimum-effort workout',
  focus: ['mobility', 'lower'],
  warmupMinutes: 1,
  exerciseMinutes: 3,
  items: [time('march-in-place', 60), time('shoulder-rolls-arm-circles', 30), reps('cat-cow', 5)],
}

export function completedPrescription(day: PlanDay, sets: { exerciseId: string; reps: number; holdSeconds: number }[]): boolean {
  return day.items.every((item) => sets.filter((set) =>
    set.exerciseId === item.exerciseId && (item.hold ? set.holdSeconds > 0 : set.reps > 0),
  ).length >= item.sets)
}
