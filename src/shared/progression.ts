import type {
  Exercise,
  ProgressionRecommendation,
  Skill,
  SkillState,
} from './types.js'

/**
 * Conservative, rule-based progression engine.
 *
 * It never rewards poor form and never asks the user to train through pain.
 * A recommendation is always advisory: only the user can accept it, stay,
 * repeat an earlier variation, choose an easier one or adjust targets.
 */

export type SetPerformance = {
  reps: number
  holdSeconds: number
  difficulty: number | null
  form: number | null
}

export type SessionPerformance = {
  sessionId: string
  completedAt: number
  sets: SetPerformance[]
}

export type ProgressionInput = {
  skill: Skill
  currentExerciseId: string
  target: { sets: number; reps: number | null; hold: number | null }
  /** Newest first. Callers should pass at most the last 8 sessions. */
  history: SessionPerformance[]
}

const DAY = 86_400_000

export function parseTargetReps(exercise: Exercise): number | null {
  if (!exercise.suggestedReps) return null
  const match = exercise.suggestedReps.match(/\d+/)
  return match ? Number(match[0]) : null
}

export function defaultTargetsFor(exercise: Exercise): {
  sets: number
  reps: number | null
  hold: number | null
} {
  const isHold = exercise.category === 'hold' || Boolean(exercise.suggestedHold)
  return {
    sets: exercise.suggestedSets,
    reps: isHold ? null : parseTargetReps(exercise),
    hold: exercise.suggestedHold ?? (isHold ? 30 : null),
  }
}

function average(values: number[]): number {
  if (!values.length) return 0
  return values.reduce((total, value) => total + value, 0) / values.length
}

/** Volume in a comparable unit: reps for repetition work, seconds for holds. */
function volume(sets: SetPerformance[], hold: boolean): number {
  return sets.reduce(
    (total, set) => total + (hold ? set.holdSeconds : set.reps),
    0,
  )
}

function sessionSucceeded(
  sets: SetPerformance[],
  target: ProgressionInput['target'],
): { success: boolean; rated: boolean; reasons: string[] } {
  const reasons: string[] = []
  const ratedSets = sets.filter(
    (set) => set.form !== null && set.difficulty !== null,
  )
  const rated = ratedSets.length === sets.length && sets.length > 0
  if (sets.length < target.sets)
    reasons.push(
      `Only ${sets.length} of ${target.sets} target sets were completed.`,
    )
  const shortSets = sets.filter((set) =>
    target.reps
      ? set.reps < target.reps
      : target.hold
        ? set.holdSeconds < target.hold
        : false,
  )
  if (shortSets.length)
    reasons.push(
      `${shortSets.length} set${shortSets.length === 1 ? '' : 's'} fell short of the target.`,
    )
  if (rated) {
    const form = average(ratedSets.map((set) => set.form!))
    const difficulty = average(ratedSets.map((set) => set.difficulty!))
    if (form < 4) reasons.push('Form rating was below 4 out of 5.')
    if (difficulty > 3) reasons.push('Reported difficulty was high.')
  }
  if (!rated) reasons.push('This session has no complete form and difficulty ratings.')
  return {
    success: reasons.length === 0,
    rated,
    reasons,
  }
}

export function evaluateProgression({
  skill,
  currentExerciseId,
  target,
  history,
}: ProgressionInput): ProgressionRecommendation {
  const sorted = [...history].sort((a, b) => b.completedAt - a.completedAt)
  const recent = sorted.slice(0, 4)
  const index = skill.chain.indexOf(currentExerciseId)
  const hold = Boolean(target.hold)
  const atMax = index === skill.chain.length - 1

  if (!recent.length) {
    return {
      skillId: skill.id,
      status: 'building',
      confidence: 0,
      message: `Start with ${skill.name.toLowerCase()} and log a few honest sessions — the system needs real data before it suggests anything.`,
      reasons: ['No completed sessions for this skill yet.'],
      suggestedTargets: { ...target, reps: target.reps ?? undefined, hold: target.hold ?? undefined },
    }
  }

  const evaluated = recent.map((session) => ({
    session,
    ...sessionSucceeded(session.sets, target),
  }))

  // Recovery first: a deload outranks any progression.
  const lastTwo = evaluated.slice(0, 2)
  const fatigueFlag =
    lastTwo.length === 2 &&
    lastTwo.every(({ session }) => {
      const rated = session.sets.filter((set) => set.form !== null && set.difficulty !== null)
      if (!rated.length) return false
      return (
        average(rated.map((set) => set.difficulty!)) >= 4.5 ||
        average(rated.map((set) => set.form!)) <= 2.5
      )
    })
  const bestVolume = Math.max(...sorted.slice(0, 6).map((s) => volume(s.sets, hold)), 0)
  const latestVolume = recent[0] ? volume(recent[0].sets, hold) : 0
  const declineFlag =
    bestVolume > 0 && latestVolume > 0 && latestVolume <= bestVolume * 0.6

  if (fatigueFlag || declineFlag) {
    return {
      skillId: skill.id,
      status: 'deload',
      confidence: 0,
      message:
        'Your recent sessions look harder than your target. Take a lighter session: fewer sets, same technique, and full recovery before progressing.',
      reasons: [
        ...(fatigueFlag
          ? ['High difficulty or low form on the last two sessions.']
          : []),
        ...(declineFlag ? ['Recent volume dropped sharply below your best.'] : []),
        'Recovery is part of training, not a break from it.',
      ],
      suggestedTargets: {
        sets: Math.max(2, target.sets - 1),
        reps: target.reps ? Math.max(1, Math.round(target.reps * 0.8)) : undefined,
        hold: target.hold ? Math.max(5, Math.round(target.hold * 0.8)) : undefined,
      },
    }
  }

  const successes = evaluated.filter((entry) => entry.success)
  const confidence = Math.min(100, Math.round((successes.length / 3) * 100))
  const span =
    successes.length > 1
      ? Math.abs(successes[0]!.session.completedAt - successes[successes.length - 1]!.session.completedAt)
      : 0
  const latestSuccessFresh =
    successes.length > 0 && Date.now() - successes[0]!.session.completedAt < 21 * DAY

  if (atMax) {
    return {
      skillId: skill.id,
      status: 'max',
      confidence: 100,
      message:
        'You are at the hardest variation in this chain. Now the work is quality: pause reps, slower tempo and longer holds. Progress in other pathways.',
      reasons: ['Highest variation in this skill chain reached.'],
      suggestedTargets: {
        sets: target.sets,
        reps: target.reps ? target.reps + 2 : undefined,
        hold: target.hold ? Math.min(120, target.hold + 5) : undefined,
      },
    }
  }

  if (successes.length >= 3 && span >= 4 * DAY && latestSuccessFresh) {
    const nextId = skill.chain[index + 1]
    return {
      skillId: skill.id,
      status: 'ready',
      confidence: 100,
      message:
        'Three controlled, well-rated sessions at this target. You have earned the next variation — accept it only if your technique still feels solid.',
      reasons: [
        `${successes.length} of the last ${recent.length} sessions hit every target with good form.`,
        'Ratings stayed at or below 3/5 difficulty with form at 4/5 or better.',
        'Sessions were spread across at least four days.',
      ],
      nextExerciseId: nextId,
      suggestedTargets: undefined,
    }
  }

  if (successes.length >= 2 && latestSuccessFresh) {
    return {
      skillId: skill.id,
      status: 'building',
      confidence,
      message:
        'Consistency is building. Add a small amount of volume at this variation before moving up — one more clean session and the next step opens.',
      reasons: [
        `${successes.length} recent session${successes.length === 1 ? '' : 's'} met the target.`,
        'Three successful sessions across several days are required before progressing.',
      ],
      suggestedTargets: {
        sets: target.sets,
        reps: target.reps ? target.reps + 2 : undefined,
        hold: target.hold ? Math.min(120, target.hold + 5) : undefined,
      },
    }
  }

  const blocking = evaluated.find((entry) => !entry.success)
  return {
    skillId: skill.id,
    status: 'hold',
    confidence,
    message:
      'Stay at this variation for now. Repeat the target exactly and keep the ratings honest; the goal is control, not a faster jump.',
    reasons: blocking?.reasons.length
      ? blocking.reasons
      : ['More consistent sessions are needed at this target.'],
    suggestedTargets: {
      sets: target.sets,
      reps: target.reps ?? undefined,
      hold: target.hold ?? undefined,
    },
  }
}

export function skillPosition(skill: Skill, currentExerciseId: string) {
  const index = Math.max(0, skill.chain.indexOf(currentExerciseId))
  return {
    index,
    position: index + 1,
    chainLength: skill.chain.length,
    progress: Math.round(((index + 1) / skill.chain.length) * 100),
  }
}

export function isStateAt(chain: string[], currentId: string) {
  return chain.indexOf(currentId)
}

export type { SkillState }
