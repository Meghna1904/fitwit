import type { Exercise, Pathway, Skill } from './types.js'
import { CORE_EXERCISES } from './exercises-core.js'
import { LOWER_EXERCISES } from './exercises-lower.js'
import { MOBILITY_EXERCISES } from './exercises-mobility.js'
import { SKILL_EXERCISES } from './exercises-skill.js'
import { UPPER_EXERCISES } from './exercises-upper.js'
import { BEGINNER_EXERCISES } from './exercises-beginner.js'
import { EASY_WALK_ID } from './program.js'

export const PATHWAYS: Record<
  Pathway,
  { name: string; short: string; description: string; focus: string[] }
> = {
  upper: {
    name: 'Upper Body, Arms & Shoulders',
    short: 'Upper body',
    description:
      'Wall push-ups, shoulder control and light upper-body endurance that begin at the very first step.',
    focus: ['Chest', 'Shoulders', 'Arms', 'Posture', 'Endurance'],
  },
  lower: {
    name: 'Legs, Glutes & Balance',
    short: 'Lower body',
    description:
      'Supported squats, glute bridges, calves and gentle single-leg balance for a strong, steady lower body.',
    focus: ['Glutes', 'Thighs', 'Calves', 'Balance', 'Stability'],
  },
  core: {
    name: 'Core & Posture Control',
    short: 'Core',
    description:
      'Knee planks, dead bugs and gentle hollow shapes — quiet strength with a supported lower back.',
    focus: ['Stability', 'Lower abs', 'Back support', 'Control'],
  },
  skill: {
    name: 'Playful Skills (Optional)',
    short: 'Skills',
    description:
      'An optional, unhurried skill tree: pike strength, handstand preparation and L-sit work. Never required.',
    focus: ['Pike prep', 'Handstand prep', 'L-sit', 'Play'],
  },
  mobility: {
    name: 'Mobility, Flexibility & Posture',
    short: 'Mobility',
    description:
      'Shoulders, upper back, hips and hamstrings, plus posture work for a body that feels free by the end of the week.',
    focus: ['Shoulders', 'Upper back', 'Hips', 'Hamstrings', 'Posture'],
  },
}

export const PATHWAY_ORDER: Pathway[] = ['upper', 'lower', 'core', 'skill', 'mobility']

export const SKILLS: Skill[] = [
  {
    id: 'push',
    name: 'Push-up progression',
    pathway: 'upper',
    summary: 'From wall push-ups to archer push-ups, one controlled step at a time.',
    chain: [
      'wall-pushup',
      'incline-wall-pushup',
      'knee-pushup',
      'standard-pushup',
      'tempo-pushup',
      'pause-pushup',
      'diamond-pushup',
      'decline-pushup',
      'archer-pushup',
    ],
  },
  {
    id: 'push-hold',
    name: 'Push-up isometric control',
    pathway: 'upper',
    summary: 'Build strength in the hardest part of the push-up with controlled holds.',
    chain: ['halfway-hold-pushup', 'bottom-hold-pushup', 'low-hold-pushup'],
  },
  {
    id: 'pike',
    name: 'Pike push-up strength',
    pathway: 'skill',
    summary: 'Vertical pushing strength that prepares the shoulders for handstand work.',
    chain: ['pike-pushup-knees', 'pike-pushup', 'elevated-pike-pushup', 'pike-pushup-deficit'],
  },
  {
    id: 'handstand',
    name: 'Handstand preparation',
    pathway: 'skill',
    summary:
      'Wrist prep, pike shape, wall plank and wall-supported handstand. No equipment beyond a wall.',
    chain: [
      'wrist-prep',
      'pike-hold',
      'wall-plank-hold',
      'wall-handstand-hold',
      'freestanding-handstand',
    ],
  },
  {
    id: 'squat',
    name: 'Squat progression',
    pathway: 'lower',
    summary: 'Own the squat pattern, then add tempo, pauses and narrower stances.',
    chain: ['assisted-squat', 'squat', 'tempo-squat', 'pause-squat', 'narrow-squat'],
  },
  {
    id: 'lunge',
    name: 'Lunge and split squat progression',
    pathway: 'lower',
    summary: 'Single-leg strength through split squats and lunges. Equipment-free alternatives included.',
    chain: [
      'supported-split-squat',
      'split-squat',
      'reverse-lunge',
      'forward-lunge',
      'bulgarian-split-squat',
    ],
  },
  {
    id: 'pistol',
    name: 'Pistol squat progression',
    pathway: 'lower',
    summary: 'A long-term single-leg goal: depth, control, then full pistol squats.',
    chain: ['deep-squat-hold', 'assisted-pistol-squat', 'pistol-squat-negative', 'pistol-squat'],
  },
  {
    id: 'calf',
    name: 'Calf strength',
    pathway: 'lower',
    summary: 'Slow, full-range calf raises for ankle resilience and jump readiness.',
    chain: ['calf-raise', 'slow-calf-raise', 'single-leg-calf-raise'],
  },
  {
    id: 'tib',
    name: 'Shin and ankle strength',
    pathway: 'lower',
    summary: 'Tibialis work that balances the calves and supports knee and ankle health.',
    chain: ['tib-raise', 'slow-tib-raise', 'single-leg-tib-raise'],
  },
  {
    id: 'balance',
    name: 'Balance progression',
    pathway: 'lower',
    summary: 'Single-leg stability, then balance without vision, then loaded single-leg control.',
    chain: ['single-leg-stand', 'single-leg-stand-eyes-closed', 'single-leg-hip-hinge'],
  },
  {
    id: 'glute',
    name: 'Glute and hip extension',
    pathway: 'lower',
    summary: 'Bridges to single-leg bridges and optional elevated hip thrusts.',
    chain: ['glute-bridge', 'single-leg-glute-bridge', 'elevated-hip-thrust'],
  },
  {
    id: 'horse',
    name: 'Horse stance',
    pathway: 'lower',
    summary: 'Isometric leg endurance and hip stability.',
    chain: ['horse-stance', 'deep-horse-stance', 'horse-stance-pulse'],
  },
  {
    id: 'plank',
    name: 'Plank progression',
    pathway: 'core',
    summary: 'From a knee plank to long, braced holds and one-arm control.',
    chain: ['knee-plank', 'plank', 'plank-leg-lift', 'plank-shoulder-tap', 'one-arm-plank'],
  },
  {
    id: 'sideplank',
    name: 'Side plank progression',
    pathway: 'core',
    summary: 'Lateral core strength and anti-rotation control.',
    chain: ['knee-side-plank', 'side-plank', 'side-plank-reach', 'star-plank'],
  },
  {
    id: 'hollow',
    name: 'Hollow body progression',
    pathway: 'core',
    summary: 'The hollow shape underpins L-sits, handstands and every body-tension skill.',
    chain: ['hollow-hold-knees', 'hollow-hold', 'hollow-rocks', 'hollow-hold-extended'],
  },
  {
    id: 'lsit',
    name: 'L-sit progression',
    pathway: 'core',
    summary: 'Compression strength and triceps support, built without parallettes.',
    chain: ['lsit-prep', 'tuck-lsit', 'one-leg-lsit', 'lsit'],
  },
  {
    id: 'legraise',
    name: 'Hip flexion and lower abs',
    pathway: 'core',
    summary: 'Dead bugs through to V-ups with a controlled lower back.',
    chain: ['dead-bug', 'lying-leg-raise', 'reverse-crunch', 'v-up'],
  },
  {
    id: 'posterior',
    name: 'Posterior chain control',
    pathway: 'core',
    summary: 'Superman and reverse plank work for the back of the body and posture.',
    chain: ['superman-hold', 'reverse-plank-hold', 'reverse-plank-leg-lift', 'superman-swimmer'],
  },
  {
    id: 'wall-angels',
    name: 'Wall angel progression',
    pathway: 'mobility',
    summary: 'Shoulder and thoracic range that also cleans up overhead posture.',
    chain: ['wall-angels', 'wall-angels-pause', 'prone-angel'],
  },
  {
    id: 't-hold',
    name: 'T-hold and rear shoulder work',
    pathway: 'mobility',
    summary: 'Upper-back endurance holds from the original programme, progressed progressively.',
    chain: ['t-hold', 't-hold-pulses', 'prone-t-raise'],
  },
  {
    id: 'thoracic',
    name: 'Thoracic mobility',
    pathway: 'mobility',
    summary: 'Spinal rotation and extension for a free upper back.',
    chain: ['cat-cow', 'open-book', 'thread-the-needle'],
  },
  {
    id: 'hip-flexor',
    name: 'Hip flexor flexibility',
    pathway: 'mobility',
    summary: 'Front-of-hip length to support upright posture and squat depth.',
    chain: ['hip-flexor-stretch', 'half-kneeling-hip-flexor'],
  },
  {
    id: 'hip-mobility',
    name: 'Hip mobility',
    pathway: 'mobility',
    summary: 'Internal and external hip range through 90-90, figure-4 and cossack squats.',
    chain: ['90-90-hip-switch', 'pigeon-stretch', 'cossack-squat'],
  },
  {
    id: 'hamstring',
    name: 'Hamstring flexibility',
    pathway: 'mobility',
    summary: 'Long, calm hamstring work without bouncing or forcing range.',
    chain: ['standing-hamstring-stretch', 'single-leg-hamstring-stretch', 'seated-forward-fold'],
  },
  {
    id: 'ankle',
    name: 'Ankle mobility',
    pathway: 'mobility',
    summary: 'Dorsiflexion range that directly improves squat depth and balance.',
    chain: ['ankle-dorsiflexion-wall', 'deep-squat-ankle-rock'],
  },
  {
    id: 'posture',
    name: 'Posture and neck control',
    pathway: 'mobility',
    summary: 'Deep neck flexor and upper-back endurance for a tall, relaxed posture.',
    chain: ['chin-tuck', 'prone-cobra', 'wall-stand'],
  },
]

export const EXERCISES: Exercise[] = [
  ...BEGINNER_EXERCISES,
  ...UPPER_EXERCISES,
  ...LOWER_EXERCISES,
  ...CORE_EXERCISES,
  ...SKILL_EXERCISES,
  ...MOBILITY_EXERCISES,
  {
    id: EASY_WALK_ID,
    name: 'Easy walk',
    pathway: 'lower',
    category: 'cardio',
    difficulty: 1,
    muscles: ['Legs'],
    equipment: ['none'],
    startingPosition: 'Choose a flat, comfortable route indoors or outdoors.',
    execution: [
      'Start slowly and keep a pace that lets you speak comfortably.',
      'Use the timer or enter the time you walked.',
      'Repeat a shorter walk whenever you need to.',
    ],
    breathing: 'Breathe naturally and slow down if talking becomes difficult.',
    mistakes: ['Speeding up to meet a time goal'],
    safety: ['Stop if walking causes sharp or increasing knee pain.'],
    suggestedSets: 1,
    suggestedHold: 600,
  },
]

const exerciseMap = new Map(EXERCISES.map((exercise) => [exercise.id, exercise]))
const skillMap = new Map(SKILLS.map((skill) => [skill.id, skill]))

export function exerciseById(id: string): Exercise | undefined {
  return exerciseMap.get(id)
}

export function skillById(id: string): Skill | undefined {
  return skillMap.get(id)
}

const skillByExercise = new Map<string, string>()
for (const skill of SKILLS)
  for (const exerciseId of skill.chain) skillByExercise.set(exerciseId, skill.id)

export function skillForExercise(exerciseId: string): Skill | undefined {
  const id = skillByExercise.get(exerciseId)
  return id ? skillMap.get(id) : undefined
}

export function exercisesForPathway(pathway: Pathway): Exercise[] {
  return EXERCISES.filter((exercise) => exercise.pathway === pathway)
}

export function skillsForPathway(pathway: Pathway): Skill[] {
  return SKILLS.filter((skill) => skill.pathway === pathway)
}

/** Count of progression variations in a pathway (excludes optional equipment skills). */
export function pathwayVariationCount(pathway: Pathway): number {
  return SKILLS.filter((skill) => skill.pathway === pathway && !skill.optional).reduce(
    (total, skill) => total + skill.chain.length,
    0,
  )
}
