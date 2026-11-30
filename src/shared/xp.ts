import type { AchievementDef, FitnessStats } from './types.js'

/** Level curve: gentle at the start, steadier as the user becomes advanced. */
export function xpNeededForLevel(level: number): number {
  return Math.round(220 + (level - 1) * 90)
}

export type LevelInfo = {
  level: number
  rank: string
  xp: number
  into: number
  needed: number
}

export function rankForLevel(level: number): string {
  if (level >= 50) return 'S'
  if (level >= 40) return 'A'
  if (level >= 30) return 'B'
  if (level >= 20) return 'C'
  if (level >= 10) return 'D'
  return 'E'
}

export function levelForXp(totalXp: number): LevelInfo {
  let level = 1
  let remaining = Math.max(0, Math.round(totalXp))
  let needed = xpNeededForLevel(level)
  while (remaining >= needed && level < 99) {
    remaining -= needed
    level += 1
    needed = xpNeededForLevel(level)
  }
  return { level, rank: rankForLevel(level), xp: Math.max(0, Math.round(totalXp)), into: remaining, needed }
}

/** XP for a completed session. Deterministic and capped so it cannot be farmed. */
export function sessionXp(input: {
  sets: { sets: number; difficulty: number | null }[]
  exercisesCompleted: number
}): number {
  let total = 0
  for (const entry of input.sets) {
    const difficulty = entry.difficulty ?? 3
    total += entry.sets * (3 + difficulty * 2)
  }
  total += 25 + input.exercisesCompleted * 5
  return Math.min(350, Math.round(total))
}

export const ACHIEVEMENTS: (AchievementDef & { test: (stats: FitnessStats) => boolean })[] = [
  {
    id: 'first-workout',
    name: 'First Step',
    description: 'Complete your first Fitweb workout.',
    category: 'consistency',
    xp: 50,
    test: (s) => s.workouts >= 1,
  },
  {
    id: 'first-full-week',
    name: 'Full Week',
    description: 'Train on all five scheduled days in one week.',
    category: 'consistency',
    xp: 100,
    test: (s) => s.fullWeek,
  },
  {
    id: 'ten-workouts',
    name: 'Ten Sessions',
    description: 'Complete ten workouts.',
    category: 'consistency',
    xp: 100,
    test: (s) => s.workouts >= 10,
  },
  {
    id: 'fifty-workouts',
    name: 'Fifty Sessions',
    description: 'Complete fifty workouts.',
    category: 'consistency',
    xp: 250,
    test: (s) => s.workouts >= 50,
  },
  {
    id: 'streak-7',
    name: 'Seven-Day Rhythm',
    description: 'Keep a seven-day training streak.',
    category: 'consistency',
    xp: 100,
    test: (s) => s.bestStreak >= 7,
  },
  {
    id: 'streak-30',
    name: 'Thirty-Day Discipline',
    description: 'Keep a thirty-day training streak.',
    category: 'milestone',
    xp: 400,
    test: (s) => s.bestStreak >= 30,
  },
  {
    id: 'pushups-20',
    name: 'Twenty Push-ups',
    description: 'Complete a single set of 20 push-ups.',
    category: 'strength',
    xp: 150,
    test: (s) => s.bestPushupReps >= 20,
  },
  {
    id: 'plank-60',
    name: 'One-Minute Plank',
    description: 'Hold a plank for 60 seconds.',
    category: 'strength',
    xp: 150,
    test: (s) => s.bestPlankHold >= 60,
  },
  {
    id: 'hollow-60',
    name: 'Hollow Control',
    description: 'Hold a hollow hold for 60 seconds.',
    category: 'strength',
    xp: 200,
    test: (s) => s.bestHollowHold >= 60,
  },
  {
    id: 'squat-mastery',
    name: 'Squat Mastery',
    description: 'Reach the narrow-stance squat variation with clean form.',
    category: 'strength',
    xp: 200,
    test: (s) => s.squatMastery,
  },
  {
    id: 'core-control',
    name: 'Core Control',
    description: 'Reach a 40-second hollow hold and a 45-second side plank.',
    category: 'strength',
    xp: 250,
    test: (s) => s.coreControl,
  },
  {
    id: 'mobility-milestone',
    name: 'Mobility Milestone',
    description: 'Complete ten mobility-focused sessions.',
    category: 'mobility',
    xp: 150,
    test: (s) => s.mobilitySessions >= 10,
  },
  {
    id: 'first-advanced-skill',
    name: 'First Advanced Skill',
    description: 'Log a difficulty-5 exercise with honest ratings.',
    category: 'skill',
    xp: 300,
    test: (s) => s.maxDifficulty >= 5,
  },
  {
    id: 'all-pathways',
    name: 'All-Round Athlete',
    description: 'Train all five pathways at least once.',
    category: 'milestone',
    xp: 150,
    test: (s) => s.trainedPathways >= 5,
  },
  {
    id: 'level-5',
    name: 'Awakening',
    description: 'Reach fitness level 5.',
    category: 'milestone',
    xp: 75,
    test: (s) => s.level >= 5,
  },
  {
    id: 'level-10',
    name: 'Rank D',
    description: 'Reach fitness level 10 and enter rank D.',
    category: 'milestone',
    xp: 200,
    test: (s) => s.level >= 10,
  },
  {
    id: 'level-20',
    name: 'Rank C',
    description: 'Reach fitness level 20.',
    category: 'milestone',
    xp: 300,
    test: (s) => s.level >= 20,
  },
  {
    id: 'variations-20',
    name: 'Twenty Variations',
    description: 'Clear twenty progression variations across the pathways.',
    category: 'skill',
    xp: 300,
    test: (s) => s.clearedVariations >= 20,
  },
]

export type MilestoneDef = {
  id: string
  name: string
  description: string
  target: number
  unit: string
  value: (stats: FitnessStats) => number
  hint?: string
}

export const MILESTONES: MilestoneDef[] = [
  {
    id: 'streak-30',
    name: 'Thirty-day consistency',
    description: 'Show up, session after session, for a month.',
    target: 30,
    unit: 'days',
    value: (s) => s.bestStreak,
  },
  {
    id: 'plank-60',
    name: 'Sixty-second plank',
    description: 'A minute of braced, breathing control.',
    target: 60,
    unit: 'seconds',
    value: (s) => s.bestPlankHold,
  },
  {
    id: 'pushups-20',
    name: 'Twenty push-ups in one set',
    description: 'Full range, controlled, no sagging hips.',
    target: 20,
    unit: 'reps',
    value: (s) => s.bestPushupReps,
  },
  {
    id: 'workouts-25',
    name: 'Twenty-five workouts',
    description: 'A foundation that keeps building.',
    target: 25,
    unit: 'workouts',
    value: (s) => s.workouts,
  },
  {
    id: 'variations-20',
    name: 'Twenty variations cleared',
    description: 'Progression across the five pathways.',
    target: 20,
    unit: 'variations',
    value: (s) => s.clearedVariations,
  },
  {
    id: 'mobility-10',
    name: 'Ten mobility sessions',
    description: 'Mobility counts as training, not an extra.',
    target: 10,
    unit: 'sessions',
    value: (s) => s.mobilitySessions,
  },
  {
    id: 'xp-2000',
    name: '2,000 lifetime XP',
    description: 'A long arc of consistent effort.',
    target: 2000,
    unit: 'XP',
    value: (s) => s.totalXp,
  },
]

export type WeeklyChallenge = {
  id: string
  name: string
  description: string
  metric: 'workouts' | 'activeDays' | 'sets' | 'reps' | 'holdSeconds' | 'mobilityWorkouts' | 'bestHold'
  target: number
  unit: string
  xp: number
}

export const WEEKLY_CHALLENGES: WeeklyChallenge[] = [
  {
    id: 'three-sessions',
    name: 'Three sessions',
    description: 'Complete three workouts at any intensity.',
    metric: 'workouts',
    target: 3,
    unit: 'workouts',
    xp: 75,
  },
  {
    id: 'five-days',
    name: 'Hold the split',
    description: 'Complete all five scheduled training days this week.',
    metric: 'workouts',
    target: 5,
    unit: 'workouts',
    xp: 120,
  },
  {
    id: 'thirty-sets',
    name: 'Thirty working sets',
    description: 'Accumulate thirty logged sets this week.',
    metric: 'sets',
    target: 30,
    unit: 'sets',
    xp: 100,
  },
  {
    id: 'mobility-two',
    name: 'Mobility twice',
    description: 'Complete two sessions that include mobility work.',
    metric: 'mobilityWorkouts',
    target: 2,
    unit: 'sessions',
    xp: 80,
  },
  {
    id: 'two-hundred-reps',
    name: 'Two hundred reps',
    description: 'Accumulate 200 controlled repetitions this week.',
    metric: 'reps',
    target: 200,
    unit: 'reps',
    xp: 100,
  },
  {
    id: 'four-active-days',
    name: 'Four active days',
    description: 'Train on four different days this week.',
    metric: 'activeDays',
    target: 4,
    unit: 'days',
    xp: 90,
  },
  {
    id: 'hold-ninety',
    name: 'Ninety seconds under tension',
    description: 'Accumulate 90 seconds of isometric holds this week.',
    metric: 'holdSeconds',
    target: 90,
    unit: 'seconds',
    xp: 80,
  },
  {
    id: 'long-hold',
    name: 'A long, clean hold',
    description: 'Record a single hold of 45 seconds or more.',
    metric: 'bestHold',
    target: 45,
    unit: 'seconds',
    xp: 90,
  },
]

/** ISO week number, stable for challenge rotation. */
export function isoWeek(date: Date): { year: number; week: number } {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNumber = target.getUTCDay() || 7
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber)
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return { year: target.getUTCFullYear(), week }
}

export function challengeForWeek(date: Date): WeeklyChallenge & { key: string } {
  const { year, week } = isoWeek(date)
  const challenge = WEEKLY_CHALLENGES[(year * 53 + week) % WEEKLY_CHALLENGES.length]!
  return { ...challenge, key: `${year}-W${String(week).padStart(2, '0')}` }
}

export const RECOVERY_GUIDANCE = [
  'A rest day is training. Muscles adapt between sessions, not during them.',
  'Light walking, easy mobility and breathing work are fine on recovery days — hard sets are not.',
  'If a joint hurts sharply, stop that movement and give it a few days. Pain is information, not a challenge.',
  'Sleep and food do more for progress than an extra set ever will.',
]
