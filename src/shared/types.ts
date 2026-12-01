/** Shared domain + API types for Fitwit. Used by the Worker and the browser. */

export type Pathway = 'upper' | 'lower' | 'core' | 'skill' | 'mobility'

export type ExerciseCategory =
  | 'strength'
  | 'hold'
  | 'mobility'
  | 'balance'
  | 'skill'
  | 'warmup'
  | 'cardio'

export type EquipmentTag = 'none' | 'wall' | 'optional-support' | 'optional-household'

export type Exercise = {
  id: string
  name: string
  pathway: Pathway
  category: ExerciseCategory
  /** 1 = very accessible, 5 = advanced bodyweight skill. */
  difficulty: 1 | 2 | 3 | 4 | 5
  muscles: string[]
  equipment: EquipmentTag[]
  equipmentNote?: string
  startingPosition: string
  execution: string[]
  breathing: string
  mistakes: string[]
  safety: string[]
  easierId?: string
  harderId?: string
  /** Optional future skill: never required for any milestone. */
  optional?: boolean
  suggestedSets: number
  suggestedReps?: string
  suggestedHold?: number
  tempo?: string
}

export type Skill = {
  id: string
  name: string
  pathway: Pathway
  summary: string
  /** Easiest → hardest. A user's current variation is one entry in this chain. */
  chain: string[]
  optional?: boolean
}

export type PlanItem = {
  exerciseId: string
  sets: number
  reps?: number
  hold?: number
  eachSide?: boolean
  tempo?: string
  note?: string
}

export type PlanDay = {
  index: number
  name: string
  focus: Pathway[]
  warmupMinutes: number
  exerciseMinutes: number
  items: PlanItem[]
}

export type JourneyWorkoutKind = 'programme' | 'minimum' | 'skill' | 'repeat'

export type ProgrammeStageId = 'foundation' | 'build' | 'advance' | 'continuous'

export type ProgrammeStage = {
  id: ProgrammeStageId
  name: string
  firstDay: number
  lastDay: number | null
  minutes: string
}

export type StageReview = {
  stage: ProgrammeStage
  nextStage: ProgrammeStage | null
  programmeWorkouts: number
  repeatWorkouts: number
  partialWorkouts: number
  durationSeconds: number
  activeDays: number
  activeWeeks: number
  elapsedWeeks: number
  improvements: { exerciseId: string; metric: 'reps' | 'seconds'; first: number; latest: number }[]
  personalRecords: { exerciseId: string; label: string }[]
  readiness: { kind: 'advance' | 'extend' | 'recovery'; reason: string }
}

export type JourneyDay = PlanDay & {
  phase: string
  emphasis: 'Strength' | 'Mobility'
}

export type JourneyState = {
  completed: number
  total: number
  nextDay: JourneyDay | null
  stage: ProgrammeStage & { completed: number; total: number | null }
  lifetimeWorkoutDays: number
  repeatDay: PlanDay | null
  review: StageReview | null
  minimumMinutes: number
  workedOutToday: boolean
  recoveryLogged: boolean
  recommendation: { kind: 'workout' | 'minimum' | 'recovery'; reason: string | null }
  todayCheckIn: JournalEntry | null
}

export type JourneyCalendarDay = {
  date: string
  weekday: number
  sessions: { id: string; dayName: string; durationSeconds: number; programmeDay: number | null }[]
  status: 'completed' | 'rest' | 'open' | 'active'
}

export type Schedule = Record<string, number | 0> // weekday (1=Mon..7=Sun) -> plan day index, 0 = rest

export type Profile = {
  sub: string
  displayName: string
  createdAt: number
}

export type SkillState = {
  skillId: string
  currentExerciseId: string
  targetSets: number
  targetReps: number | null
  targetHold: number | null
  difficultyRating: number | null
  formRating: number | null
  bestReps: number
  bestHold: number
  updatedAt: number
}

export type ProgressionStatus = 'ready' | 'building' | 'hold' | 'deload' | 'max'

export type ProgressionRecommendation = {
  skillId: string
  status: ProgressionStatus
  confidence: number
  message: string
  reasons: string[]
  nextExerciseId?: string
  suggestedTargets?: { sets: number; reps?: number; hold?: number }
}

export type SetLog = {
  id: string
  sessionId: string
  exerciseId: string
  setIndex: number
  reps: number
  holdSeconds: number
  difficulty: number | null
  form: number | null
  createdAt: number
}

export type SessionStatus = 'active' | 'completed' | 'cancelled'

export type WorkoutSession = {
  id: string
  dayIndex: number
  dayName: string
  status: SessionStatus
  startedAt: number
  completedAt: number | null
  durationSeconds: number
  xpAwarded: number
  dayLabel?: string
  sets?: SetLog[]
  journey?: { kind: JourneyWorkoutKind; day: PlanDay; counted: boolean }
}

export type SessionSummary = {
  durationSeconds: number
  exercisesCompleted: number
  setsCompleted: number
  totalReps: number
  totalHoldSeconds: number
  walkSeconds?: number
  personalRecords: { exerciseId: string; label: string }[]
  xpEarned: number
  recovery: string
  achievements: AchievementView[]
}

export type JournalEntry = {
  id: string
  entryDate: string
  energy: number
  sleep: number
  soreness: number
  difficulty: number
  notes: string
  createdAt: number
}

export type Measurement = {
  id: string
  measuredAt: string
  weightKg: number | null
  waistCm: number | null
  chestCm: number | null
  armCm: number | null
  thighCm: number | null
  notes: string
}

export type AchievementDef = {
  id: string
  name: string
  description: string
  category: 'consistency' | 'strength' | 'skill' | 'mobility' | 'milestone'
  xp: number
}

export type AchievementView = AchievementDef & { unlockedAt: number | null }

export type MilestoneView = {
  id: string
  name: string
  description: string
  progress: number
  target: number
  unit: string
  hint?: string
}

export type PathwayProgress = {
  pathway: Pathway
  /** Share of measured variation milestones cleared. Not a composite fitness score. */
  cleared: number
  total: number
  sessionsLast30: number
  setsLast30: number
  trend: number
}

export type Dashboard = {
  profile: Profile
  level: { level: number; rank: string; xp: number; into: number; needed: number }
  totalWorkouts: number
  streak: number
  bestStreak: number
  week: { completedDays: number; goalDays: number; sessions: number; minutes: number }
  today: {
    dayIndex: number
    dayName: string
    focus: Pathway[]
    isRestDay: boolean
    activeSessionId: string | null
    completedToday: boolean
    exerciseMinutes: number
    exercises: { exerciseId: string; name: string; sets: number; reps?: number; hold?: number; eachSide?: boolean }[]
  }
  pathways: PathwayProgress[]
  achievements: AchievementView[]
  recentAchievements: AchievementView[]
  records: { exerciseId: string; name: string; label: string; kind: 'reps' | 'hold' }[]
  milestones: MilestoneView[]
  recentSessions: WorkoutSession[]
  weeklyChallenge: {
    id: string
    name: string
    description: string
    progress: number
    target: number
    unit: string
    claimed: boolean
    xp: number
  } | null
}

export type ExerciseHistoryPoint = {
  date: number
  sessionId: string
  bestReps: number
  bestHold: number
  sets: number
  difficulty: number | null
  form: number | null
}

export type Analytics = {
  weekly: { week: string; sessions: number; sets: number; reps: number; holdSeconds: number }[]
  pathways: PathwayProgress[]
  exerciseCount: number
  holdSecondsByPathway: Record<Pathway, number>
  repsByPathway: Record<Pathway, number>
  exercises: { exerciseId: string; name: string; pathway: Pathway; sessions: number; lastTrained: number | null; bestReps: number; bestHold: number }[]
  skills: {
    skillId: string
    name: string
    pathway: Pathway
    currentExerciseId: string
    currentName: string
    chainLength: number
    position: number
    progress: number
  }[]
}

export type ApiSession = {
  user: { sub: string; name?: string; email?: string } | null
  mode: 'local' | 'freebuff' | 'neon' | 'setup'
  database: boolean
}

export type PlanResponse = {
  days: PlanDay[]
  schedule: Schedule
  weeklyGoal: number
}

export type ProgressAction =
  | 'accept'
  | 'stay'
  | 'repeat-previous'
  | 'choose-easier'
  | 'discomfort'
  | 'adjust-targets'

export type SkillHistoryPoint = {
  exerciseId: string
  date: number
  bestReps: number
  bestHold: number
  sets: number
  difficulty: number | null
  form: number | null
}

export type SkillView = {
  skill: Skill
  currentExercise: Exercise
  state: SkillState
  position: number
  chainLength: number
  progress: number
  recommendation: ProgressionRecommendation
  history: SkillHistoryPoint[]
}

/** Aggregated, measured facts used to unlock achievements and milestones. */
export type FitnessStats = {
  workouts: number
  fullWeek: boolean
  bestStreak: number
  bestPushupReps: number
  bestPlankHold: number
  bestHollowHold: number
  squatMastery: boolean
  coreControl: boolean
  mobilitySessions: number
  maxDifficulty: number
  trainedPathways: number
  level: number
  clearedVariations: number
  totalXp: number
}

export type Bootstrap = {
  dashboard: Dashboard
  plan: PlanResponse
  skills: SkillView[]
  activeSession: WorkoutSession | null
  journal: JournalEntry[]
  measurements: Measurement[]
  journey: JourneyState
}
