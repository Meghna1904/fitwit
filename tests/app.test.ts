import { afterAll, beforeAll, describe, expect, setSystemTime, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import { currentUser, type Env } from '../src/worker/auth'
import { EASY_WALK_ID, PROGRAM, prescribedItem } from '../src/shared/program'
import { JOURNEY_DAYS, MINIMUM_WORKOUT } from '../src/shared/journey'
import { EXERCISES, SKILLS, exerciseById } from '../src/shared/catalog'
import { evaluateProgression } from '../src/shared/progression'
import { levelForXp, xpNeededForLevel } from '../src/shared/xp'
import type { Bootstrap, Dashboard, JourneyCalendarDay, PlanDay, SkillView, WorkoutSession } from '../src/shared/types'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'level-up-test-db',
        compatibilityDate: '2026-11-11',
        manifest: {
          mainModule: 'index.js',
          modules: {
            'index.js': {
              type: 'esm',
              contents: 'export default { fetch() { return new Response("test") } }',
            },
          },
        },
        env: { DB: { type: 'd1', name: 'level-up-test' } },
      },
    },
  ],
  port: 0,
})

let env: Env

beforeAll(async () => {
  const db = await runtime.getD1Database('DB')
  env = {
    DB: db as unknown as D1Database,
    APP_ORIGIN: 'https://levelup.example.test',
    ASSETS: {
      fetch: async () => new Response('public page'),
    } as unknown as Fetcher,
  }
}, 25_000)

afterAll(() => runtime.dispose())

const app = createApp(async (request) => {
  const sub = request.headers.get('test-user')
  return sub ? { sub, name: sub } : null
})

// The app takes "today" from the client and stores sessions at the real wall clock, so the
// suite pins both to the actual UTC day instead of a literal date that expires.
const TODAY = new Date().toISOString().slice(0, 10)
const DEVICE_QUERY = `today=${TODAY}&tz=0`

const call = (
  path: string,
  user?: string,
  method = 'GET',
  body?: unknown,
  origin = env.APP_ORIGIN!,
) =>
  app.request(
    `https://levelup.example.test${path}`,
    {
      method,
      headers: {
        ...(user ? { 'test-user': user } : {}),
        Origin: origin,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  )

const bootstrap = async (user: string) =>
  (await (await call(`/api/bootstrap?${DEVICE_QUERY}`, user)).json()) as Bootstrap

const quiz = (skills: SkillView[], id: string) => skills.find((view) => view.skill.id === id)!

const xpTotal = async (user: string) => {
  const response = await call('/api/export', user)
  const payload = (await response.json()) as { xp: { amount: number }[] }
  return payload.xp.reduce((total, event) => total + event.amount, 0)
}

describe('catalog and beginner programme integrity', () => {
  test('the five-day restart builds up from ten minutes of exercise and walking', () => {
    expect(PROGRAM.map((day) => day.exerciseMinutes)).toEqual([10, 10, 11, 11, 12])
    expect(PROGRAM.map((day) => day.items.at(-1))).toEqual(
      [600, 600, 660, 660, 720].map((hold) => ({ exerciseId: EASY_WALK_ID, sets: 1, hold })),
    )
    expect(PROGRAM.filter((day) => day.items.some((item) => item.exerciseId === 'assisted-squat'))
      .map((day) => day.index)).toEqual([1, 3, 5])
    expect(prescribedItem('assisted-squat')).toMatchObject({ sets: 1, reps: 5 })
    expect(PROGRAM[2]!.items.find((item) => item.exerciseId === 'assisted-squat')).toMatchObject({ reps: 6 })
    expect(PROGRAM[4]!.items.find((item) => item.exerciseId === 'wall-pushup')).toMatchObject({ reps: 6 })
  })

  test('the 28-workout journey builds from five to twenty minutes and alternates focus', () => {
    expect(JOURNEY_DAYS).toHaveLength(28)
    expect(JOURNEY_DAYS[0]?.exerciseMinutes).toBe(5)
    expect(JOURNEY_DAYS.at(-1)?.exerciseMinutes).toBe(20)
    for (const [index, day] of JOURNEY_DAYS.entries()) {
      expect(day.index).toBe(index + 1)
      expect(day.emphasis).toBe(index % 2 === 0 ? 'Strength' : 'Mobility')
      expect(day.phase).toBe((['Activation', 'Foundation', 'Strength', 'Endurance'] as const)[Math.floor(index / 7)]!)
      expect(day.exerciseMinutes).toBeGreaterThanOrEqual(JOURNEY_DAYS[index - 1]?.exerciseMinutes ?? 5)
      expect(new Set(day.items.map((item) => item.exerciseId)).size).toBe(day.items.length)
      for (const item of day.items) {
        expect(item.exerciseId).not.toMatch(/jump|burpee|deep-squat|easy-walk/)
        expect(exerciseById(item.exerciseId)?.difficulty).toBeLessThanOrEqual(2)
      }
    }
  })

  test('every session keeps strength volume low and starts at the easiest variations', () => {
    for (const day of PROGRAM) {
      expect(day.warmupMinutes).toBe(2)
      for (const item of day.items) {
        expect(item.sets).toBe(1)
        if (item.exerciseId === EASY_WALK_ID || item.exerciseId === 'full-body-warmup') continue
        if (item.reps !== undefined) expect(item.reps).toBeLessThanOrEqual(7)
        if (item.hold !== undefined) expect(item.hold).toBeLessThanOrEqual(20)
      }
    }
    for (const skill of SKILLS) {
      const first = skill.chain.findIndex((id) => prescribedItem(id))
      expect(first, `${skill.id} seeded above the easiest variation`).toBeLessThanOrEqual(0)
    }
  })

  test('every programme item, skill link and variation exists with complete guidance', () => {
    for (const day of PROGRAM)
      for (const item of day.items)
        expect(exerciseById(item.exerciseId), `${day.name}: ${item.exerciseId}`).toBeDefined()

    for (const skill of SKILLS) {
      expect(skill.chain.length).toBeGreaterThan(0)
      for (const id of skill.chain) {
        const exercise = exerciseById(id)
        expect(exercise, `${skill.id}: ${id}`).toBeDefined()
        expect(exercise!.startingPosition.length).toBeGreaterThan(10)
        expect(exercise!.execution.length).toBeGreaterThan(0)
        expect(exercise!.breathing.length).toBeGreaterThan(3)
        expect(exercise!.mistakes.length).toBeGreaterThan(0)
        expect(exercise!.safety.length).toBeGreaterThan(0)
      }
    }
    for (const exercise of EXERCISES) {
      if (exercise.easierId) expect(exerciseById(exercise.easierId)).toBeDefined()
      if (exercise.harderId) expect(exerciseById(exercise.harderId)).toBeDefined()
    }
    // Every equipment-dependent skill is optional and never part of a chain milestone.
    for (const exercise of EXERCISES.filter((entry) => entry.optional))
      expect(exercise.equipment.some((tag) => tag.startsWith('optional'))).toBe(true)
    expect(EXERCISES.length).toBeGreaterThan(80)
  })

  test('progression engine is conservative and never rewards poor form', () => {
    const push = SKILLS.find((skill) => skill.id === 'push')!
    const target = { sets: 3, reps: 10, hold: null }
    const day = 86_400_000
    const clean = (completedAt: number) => ({
      sessionId: `s-${completedAt}`,
      completedAt,
      sets: [1, 2, 3].map(() => ({ reps: 10, holdSeconds: 0, difficulty: 2, form: 5 })),
    })
    const single = evaluateProgression({
      skill: push,
      currentExerciseId: 'standard-pushup',
      target,
      history: [clean(Date.now() - day)],
    })
    expect(single.status).not.toBe('ready')

    const ready = evaluateProgression({
      skill: push,
      currentExerciseId: 'standard-pushup',
      target,
      history: [clean(Date.now() - day), clean(Date.now() - 3 * day), clean(Date.now() - 6 * day)],
    })
    expect(ready.status).toBe('ready')
    expect(ready.nextExerciseId).toBe('tempo-pushup')

    const poorForm = evaluateProgression({
      skill: push,
      currentExerciseId: 'standard-pushup',
      target,
      history: [clean(Date.now() - day), clean(Date.now() - 3 * day), clean(Date.now() - 6 * day)].map(
        (entry) => ({
          ...entry,
          sets: entry.sets.map((set) => ({ ...set, form: 2 })),
        }),
      ),
    })
    expect(poorForm.status).toBe('deload')

    const unrated = evaluateProgression({
      skill: push,
      currentExerciseId: 'standard-pushup',
      target,
      history: [
        {
          sessionId: 'x',
          completedAt: Date.now() - day,
          sets: [{ reps: 12, holdSeconds: 0, difficulty: null, form: null }],
        },
      ],
    })
    expect(unrated.status).not.toBe('ready')
  })

  test('XP curve is monotonic and ranks follow levels', () => {
    expect(xpNeededForLevel(2)).toBeGreaterThan(xpNeededForLevel(1))
    expect(levelForXp(0)).toMatchObject({ level: 1, rank: 'E' })
    expect(levelForXp(10_000).level).toBeGreaterThan(1)
    expect(levelForXp(80_000).rank).not.toBe('E')
  })
})

describe('authentication, authorisation and isolation', () => {
  test('private endpoints refuse anonymous access and public assets stay public', async () => {
    for (const [path, method] of [
      ['/api/bootstrap', 'GET'],
      ['/api/analytics', 'GET'],
      ['/api/sessions', 'POST'],
      ['/api/journal', 'POST'],
      ['/api/skills/push/progress', 'POST'],
      ['/api/export', 'GET'],
    ] as const) {
      const response = await call(path, undefined, method)
      expect(response.status, `${method} ${path}`).toBe(401)
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    }
    expect((await call('/api/health')).status).toBe(200)
    expect(await (await call('/')).text()).toBe('public page')
    const session = await call('/api/session')
    expect(await session.json()).toMatchObject({ user: null, mode: 'setup', database: true })
  })

  test('cross-origin writes are refused and oversized bodies rejected', async () => {
    expect(
      (await call('/api/sessions', 'mallory', 'POST', { dayIndex: 1 }, 'https://evil.example'))
        .status,
    ).toBe(403)
    expect(
      (
        await app.request(
          'https://levelup.example.test/api/sessions',
          { method: 'POST', headers: { 'test-user': 'mallory' } },
          env,
        )
      ).status,
    ).toBe(403)
    const oversized = await call('/api/journal', 'mallory', 'POST', {
      entryDate: TODAY,
      energy: 3,
      sleep: 3,
      soreness: 3,
      difficulty: 3,
      notes: 'x'.repeat(960_000),
    })
    expect(oversized.status).toBe(413)
  })

  test('two accounts never see each other’s data', async () => {
    const alice = await bootstrap('alice')
    expect(alice.dashboard.totalWorkouts).toBe(0)
    expect(alice.skills).toHaveLength(SKILLS.length)
    expect(alice.plan.days).toHaveLength(28)
    expect(alice.plan.schedule['6']).toBe(0)
    expect(alice.activeSession).toBeNull()
    expect(quiz(alice.skills, 'push').currentExercise.id).toBe('wall-pushup')
    expect(alice.dashboard.today.dayIndex).toBe(1)

    const started = await call('/api/sessions', 'alice', 'POST', { dayIndex: 1 })
    expect(started.status).toBe(201)
    const { session } = (await started.json()) as { session: { id: string } }
    const logged = await call(`/api/sessions/${session.id}/sets`, 'alice', 'POST', {
      exerciseId: 'wall-pushup',
      setIndex: 1,
      reps: 12,
      holdSeconds: 0,
      difficulty: 2,
      form: 5,
    })
    expect(logged.status).toBe(201)

    const bob = await bootstrap('bob')
    expect(bob.dashboard.totalWorkouts).toBe(0)
    expect(bob.activeSession).toBeNull()
    expect(await (await call(`/api/sessions/${session.id}/sets`, 'bob', 'POST', {
      exerciseId: 'wall-pushup',
      setIndex: 2,
      reps: 5,
      holdSeconds: 0,
      difficulty: 3,
      form: 3,
    })).status).toBe(404)
    expect((await call(`/api/sessions/${session.id}/cancel`, 'bob', 'POST')).status).toBe(404)
    expect((await call('/api/sessions', 'bob', 'POST', { dayIndex: 2 })).status).toBe(201)
  })

  test('local preview identity never activates on hosted origins', async () => {
    expect(await currentUser(new Request('https://levelup.example.test/'), {} as Env)).toBeNull()
    expect(
      await currentUser(new Request('http://localhost:5000/'), {
        APP_ORIGIN: 'https://levelup.example.test',
      } as Env),
    ).toBeNull()
    expect(
      await currentUser(new Request('http://localhost:5000/'), {} as Env),
    ).toMatchObject({ sub: 'local-preview' })
  })
})

describe('workout sessions, sets, XP and recovery', () => {
  const user = 'hunter'

  test('a session saves sets immediately and restores after an interrupted workout', async () => {
    const started = await call('/api/sessions', user, 'POST', { dayIndex: 1 })
    expect(started.status).toBe(201)
    const { session } = (await started.json()) as { session: { id: string; dayName: string } }
    expect(session.dayName).toBe('Day 1 — Gentle Full Body')

    // Re-requesting while active resumes the same session instead of creating another.
    const resumed = await call('/api/sessions', user, 'POST', { dayIndex: 3 })
    const resumedBody = (await resumed.json()) as { resumed: boolean; session: { id: string } }
    expect(resumedBody.resumed).toBe(true)
    expect(resumedBody.session.id).toBe(session.id)

    for (const [setIndex, reps] of [
      [1, 15],
      [2, 15],
      [3, 12],
    ] as const) {
      const response = await call(`/api/sessions/${session.id}/sets`, user, 'POST', {
        exerciseId: 'wall-angels',
        setIndex,
        reps,
        holdSeconds: 0,
        difficulty: 2,
        form: 4,
      })
      expect(response.status).toBe(201)
    }
    // Re-logging the same set updates it rather than duplicating.
    await call(`/api/sessions/${session.id}/sets`, user, 'POST', {
      exerciseId: 'wall-angels',
      setIndex: 2,
      reps: 16,
      holdSeconds: 0,
      difficulty: 2,
      form: 5,
    })

    const restored = await bootstrap(user)
    expect(restored.activeSession?.id).toBe(session.id)
    expect(restored.activeSession?.sets?.length).toBe(3)
    expect(
      restored.activeSession?.sets?.find((set) => set.setIndex === 2)?.reps,
    ).toBe(16)
    expect(restored.dashboard.today.activeSessionId).toBe(session.id)
  })

  test('validation rejects impossible set data', async () => {
    const state = await bootstrap(user)
    const sessionId = state.activeSession!.id
    for (const body of [
      { exerciseId: 'not-real', setIndex: 1, reps: 5 },
      { exerciseId: 'wall-pushup', setIndex: 0, reps: 5 },
      { exerciseId: 'wall-pushup', setIndex: 1, reps: 0, holdSeconds: 0 },
      { exerciseId: 'wall-pushup', setIndex: 1, reps: 5, difficulty: 9 },
      { exerciseId: 'wall-pushup', setIndex: 1, reps: 5, form: 0 },
    ])
      expect(
        (await call(`/api/sessions/${sessionId}/sets`, user, 'POST', body)).status,
        JSON.stringify(body),
      ).toBe(400)
  })

  test('completion awards XP once, records a personal record and unlocks achievements', async () => {
    const state = await bootstrap(user)
    const sessionId = state.activeSession!.id
    const walk = await call(`/api/sessions/${sessionId}/sets`, user, 'POST', {
      exerciseId: EASY_WALK_ID,
      setIndex: 1,
      holdSeconds: 600,
    })
    expect(walk.status).toBe(201)
    const completed = await call(`/api/sessions/${sessionId}/complete`, user, 'POST', {
      difficulty: 2,
      energy: 4,
      soreness: 1,
      notes: 'Felt controlled.',
    })
    expect(completed.status).toBe(200)
    const body = (await completed.json()) as {
      summary: {
        setsCompleted: number
        totalReps: number
        totalHoldSeconds: number
        walkSeconds: number
        xpEarned: number
        personalRecords: { exerciseId: string }[]
        achievements: { id: string }[]
        recovery: string
      }
    }
    expect(body.summary.setsCompleted).toBe(4)
    expect(body.summary.walkSeconds).toBe(600)
    expect(body.summary.totalHoldSeconds).toBe(0)
    expect(body.summary.totalReps).toBe(43)
    expect(body.summary.xpEarned).toBeGreaterThan(0)
    expect(body.summary.personalRecords.some((record) => record.exerciseId === 'wall-angels')).toBe(
      true,
    )
    expect(body.summary.achievements.map((entry) => entry.id)).toContain('first-workout')
    expect(body.summary.personalRecords.some((record) => record.exerciseId === EASY_WALK_ID)).toBe(false)
    expect(body.summary.recovery.length).toBeGreaterThan(20)

    const xpAfterFirst = await xpTotal(user)
    expect(xpAfterFirst).toBeGreaterThan(0)

    const repeat = await call(`/api/sessions/${sessionId}/complete`, user, 'POST', {})
    expect(repeat.status).toBe(200)
    expect((await repeat.json()) as object).toMatchObject({ alreadyCompleted: true })
    expect(await xpTotal(user)).toBe(xpAfterFirst)

    // Repeated bootstraps never re-award achievement or session XP.
    await bootstrap(user)
    await bootstrap(user)
    expect(await xpTotal(user)).toBe(xpAfterFirst)

    const after = await bootstrap(user)
    expect(after.activeSession).toBeNull()
    expect(after.dashboard.totalWorkouts).toBe(1)
    expect(after.dashboard.streak).toBeGreaterThanOrEqual(1)
    expect(after.dashboard.recentSessions[0]?.dayName).toContain('Day 1')
    expect(after.dashboard.achievements.find((entry) => entry.id === 'first-workout')?.unlockedAt)
      .toBeTruthy()
    expect(after.journal[0]?.notes).toBe('Felt controlled.')
  })

  test('cancelling discards the session without awarding XP', async () => {
    const before = await xpTotal(user)
    const started = await call('/api/sessions', user, 'POST', { dayIndex: 2 })
    const { session } = (await started.json()) as { session: { id: string } }
    await call(`/api/sessions/${session.id}/sets`, user, 'POST', {
      exerciseId: 'squat',
      setIndex: 1,
      reps: 15,
      holdSeconds: 0,
      difficulty: 3,
      form: 4,
    })
    expect((await call(`/api/sessions/${session.id}/cancel`, user, 'POST')).status).toBe(200)
    expect((await call(`/api/sessions/${session.id}/complete`, user, 'POST', {})).status).toBe(409)
    expect(await xpTotal(user)).toBe(before)
    const state = await bootstrap(user)
    expect(state.activeSession).toBeNull()
    expect(state.dashboard.totalWorkouts).toBe(1)
  })
})

describe('progression, schedule and analytics', () => {
  const user = 'scheduler'

  test('manual progression actions move along the chain and can be reversed', async () => {
    const start = await bootstrap(user)
    expect(quiz(start.skills, 'push').position).toBe(1)

    const accepted = await call('/api/skills/push/progress', user, 'POST', { action: 'accept' })
    expect(accepted.status).toBe(200)
    expect(((await accepted.json()) as { currentExerciseId: string }).currentExerciseId).toBe(
      'incline-wall-pushup',
    )

    const easier = await call('/api/skills/push/progress', user, 'POST', {
      action: 'choose-easier',
    })
    expect(((await easier.json()) as { currentExerciseId: string }).currentExerciseId).toBe(
      'wall-pushup',
    )

    const adjusted = await call('/api/skills/plank/progress', user, 'POST', {
      action: 'adjust-targets',
      targets: { sets: 4, hold: 45 },
    })
    expect(adjusted.status).toBe(200)
    expect(await adjusted.json()).toMatchObject({ targets: { sets: 4, hold: 45 } })

    const discomfort = await call('/api/skills/plank/progress', user, 'POST', {
      action: 'discomfort',
    })
    expect(discomfort.status).toBe(200)
    const reduced = (await discomfort.json()) as { targets: { sets: number; hold: number } }
    expect(reduced.targets.sets).toBe(3)
    expect(reduced.targets.hold).toBeLessThan(45)

    expect(
      (await call('/api/skills/not-a-skill/progress', user, 'POST', { action: 'accept' })).status,
    ).toBe(404)
    expect(
      (await call('/api/skills/push/progress', user, 'POST', { action: 'become-god' })).status,
    ).toBe(400)
  })

  test('schedule customisation persists and refuses invalid weeks', async () => {
    const updated = await call('/api/plan/schedule', user, 'PUT', {
      schedule: { '6': 1, '7': 0 },
      weeklyGoal: 6,
    })
    expect(updated.status).toBe(200)
    const state = await bootstrap(user)
    expect(state.plan.schedule['6']).toBe(1)
    expect(state.plan.weeklyGoal).toBe(6)

    expect(
      (await call('/api/plan/schedule', user, 'PUT', {
        schedule: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0, '7': 0 },
      })).status,
    ).toBe(400)
    expect(
      (await call('/api/plan/schedule', user, 'PUT', { schedule: { '9': 1 } })).status,
    ).toBe(400)
  })

  test('analytics and calendar are built from stored sessions, not placeholders', async () => {
    const started = await call('/api/sessions', user, 'POST', { dayIndex: 3 })
    const { session } = (await started.json()) as { session: { id: string } }
    for (const [setIndex, hold] of [
      [1, 30],
      [2, 30],
      [3, 30],
    ] as const)
      await call(`/api/sessions/${session.id}/sets`, user, 'POST', {
        exerciseId: 'side-plank',
        setIndex,
        reps: 0,
        holdSeconds: hold,
        difficulty: 3,
        form: 4,
      })
    await call(`/api/sessions/${session.id}/complete`, user, 'POST', { difficulty: 3 })

    const analytics = (await (await call(`/api/analytics?${DEVICE_QUERY}`, user)).json()) as {
      exerciseCount: number
      exercises: { exerciseId: string; sessions: number; bestHold: number }[]
      holdSecondsByPathway: Record<string, number>
      weekly: { sessions: number; holdSeconds: number }[]
    }
    expect(analytics.exerciseCount).toBe(1)
    expect(analytics.exercises[0]).toMatchObject({ exerciseId: 'side-plank', bestHold: 30 })
    expect(analytics.holdSecondsByPathway.core).toBe(90)
    expect(analytics.weekly.at(-1)?.sessions).toBe(1)

    const month = TODAY.slice(0, 7)
    const calendar = (await (
      await call(`/api/calendar?month=${month}&${DEVICE_QUERY}`, user)
    ).json()) as {
      days: { date: string; weekday: number; status: string; planName: string | null }[]
    }
    const [year, monthNumber] = month.split('-').map(Number)
    expect(calendar.days).toHaveLength(new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate())
    expect(calendar.days[0]?.date).toBe(`${month}-01`)
    expect(calendar.days.find((day) => day.date === TODAY)?.status).toBe('completed')
    expect(calendar.days.filter((day) => day.date !== TODAY).every((day) => day.status === 'open')).toBe(true)
    expect(calendar.days.every((day) => typeof day.status === 'string')).toBe(true)

    const history = (await (
      await call('/api/exercises/side-plank/history', user)
    ).json()) as { points: { bestHold: number; sets: number }[] }
    expect(history.points[0]).toMatchObject({ bestHold: 30, sets: 3 })

    expect((await call('/api/exercises/unknown-exercise/history', user)).status).toBe(404)
  })

  test('journal and measurements validate and stay per-user', async () => {
    const first = await call('/api/journal', user, 'POST', {
      entryDate: TODAY,
      energy: 4,
      sleep: 2,
      soreness: 2,
      difficulty: 3,
      notes: 'Short sleep.',
    })
    expect(first.status).toBe(200)
    const advice = (await first.json()) as { recovery: string }
    expect(advice.recovery).toContain('sleep')

    const second = await call('/api/journal', user, 'POST', {
      entryDate: TODAY,
      energy: 5,
      sleep: 4,
      soreness: 1,
      difficulty: 2,
      notes: 'Better after a nap.',
    })
    expect(second.status).toBe(200)
    const state = await bootstrap(user)
    expect(state.journal.filter((entry) => entry.entryDate === TODAY)).toHaveLength(1)
    expect(state.journal[0]?.notes).toBe('Better after a nap.')

    const measurement = await call('/api/measurements', user, 'POST', {
      measuredAt: TODAY,
      weightKg: 70.5,
      waistCm: 78,
    })
    expect(measurement.status).toBe(201)
    expect((await call('/api/measurements', user, 'POST', { measuredAt: TODAY })).status).toBe(
      400,
    )
    expect(
      (await call('/api/measurements', user, 'POST', {
        measuredAt: TODAY,
        weightKg: 5000,
      })).status,
    ).toBe(400)

    const other = await bootstrap('stranger')
    expect(other.journal).toHaveLength(0)
    expect(other.measurements).toHaveLength(0)
  })
})

describe('error handling', () => {
  test('malformed JSON and unknown endpoints return structured errors', async () => {
    const malformed = await app.request(
      'https://levelup.example.test/api/journal',
      {
        method: 'POST',
        headers: {
          'test-user': 'error-user',
          Origin: env.APP_ORIGIN!,
          'Content-Type': 'application/json',
        },
        body: 'not json',
      },
      env,
    )
    expect(malformed.status).toBe(400)
    expect((await malformed.json()) as object).toHaveProperty('error')
    const missing = await call('/api/does-not-exist', 'error-user')
    expect(missing.status).toBe(404)
    expect((await missing.json()) as object).toHaveProperty('error')
  })

  test('dashboard refuses to invent progress before any session exists', async () => {
    const state = await bootstrap('empty-user')
    const dashboard: Dashboard = state.dashboard
    expect(dashboard.totalWorkouts).toBe(0)
    expect(dashboard.streak).toBe(0)
    expect(dashboard.level).toMatchObject({ level: 1, xp: 0 })
    expect(dashboard.records).toHaveLength(0)
    expect(dashboard.recentSessions).toHaveLength(0)
    expect(dashboard.achievements.every((entry) => entry.unlockedAt === null)).toBe(true)
    // Skills start where the imported programme already trains, with the
    // programme's own sets and reps — not at an easier substitute.
    const squat = quiz(state.skills, 'squat')
    expect(squat.currentExercise.id).toBe('assisted-squat')
    expect(squat.state.targetSets).toBe(1)
    expect(squat.state.targetReps).toBe(5)
    const balance = quiz(state.skills, 'balance')
    expect(balance.state.targetHold).toBe(10)
    // No variation may count as cleared before a measured set has met its target.
    expect(dashboard.pathways.every((entry) => entry.cleared === 0)).toBe(true)
  })
})

describe('adaptive workout journey', () => {
  const onDate = (date: string) => setSystemTime(new Date(`${date}T12:00:00Z`))
  const query = () => `today=${new Date().toISOString().slice(0, 10)}&tz=0`
  const stateFor = async (user: string) => (await (await call(`/api/bootstrap?${query()}`, user)).json()) as Bootstrap
  const begin = (user: string, dayIndex: number, overrideRecovery = false) =>
    call(`/api/sessions?${query()}`, user, 'POST', { kind: 'programme', dayIndex, overrideRecovery })
  const finish = (user: string, session: WorkoutSession) =>
    call(`/api/sessions/${session.id}/complete?${query()}`, user, 'POST', {})

  async function readSession(response: Response, status = 201): Promise<WorkoutSession> {
    const result = (await response.json()) as { session: WorkoutSession; error?: string }
    expect(response.status, result.error).toBe(status)
    return result.session
  }

  async function logPrescription(user: string, session: WorkoutSession, day: PlanDay) {
    for (const item of day.items) {
      for (let setIndex = 1; setIndex <= item.sets; setIndex += 1) {
        const response = await call(`/api/sessions/${session.id}/sets`, user, 'POST', {
          exerciseId: item.exerciseId, setIndex, reps: item.reps ?? 0,
          holdSeconds: item.hold ?? 0, difficulty: 2, form: 4,
        })
        expect(response.status).toBe(201)
      }
    }
  }

  async function doDay(user: string, dayIndex: number) {
    const session = await readSession(await begin(user, dayIndex))
    await logPrescription(user, session, session.journey!.day)
    const completed = await readSession(await finish(user, session), 200)
    expect(completed.journey?.counted).toBe(true)
    return completed
  }

  test('starts midweek, resumes an interrupted session and keeps missed days neutral', async () => {
    const user = 'journey-midweek'
    try {
      onDate('2026-11-04') // Wednesday
      expect((await stateFor(user)).journey.nextDay?.index).toBe(1)
      expect((await begin(user, 3)).status).toBe(409)
      const [first, second] = await Promise.all([begin(user, 1), begin(user, 1)])
      const responses = await Promise.all([first.json(), second.json()]) as { session: WorkoutSession }[]
      expect([first.status, second.status].sort()).toEqual([200, 201])
      const session = responses[0]!.session
      expect(responses[1]!.session.id).toBe(session.id)
      expect((await call(`/api/sessions/${session.id}/sets`, user, 'POST', {
        exerciseId: 'march-in-place', setIndex: 1, holdSeconds: 60, difficulty: 2, form: 4,
      })).status).toBe(201)

      onDate('2026-11-07') // Two days without activity
      const resumed = await readSession(await begin(user, 1), 200)
      expect(resumed.id).toBe(session.id)
      expect(resumed.journey?.day).toEqual(session.journey?.day)
      expect(resumed.sets).toHaveLength(1)
      expect((await stateFor(user)).journey.completed).toBe(0)
      await logPrescription(user, session, { ...session.journey!.day, items: session.journey!.day.items.slice(1) })
      const completed = await Promise.all([finish(user, session), finish(user, session)])
      expect(completed.map((response) => response.status)).toEqual([200, 200])
      expect((await readSession(await finish(user, session), 200)).journey?.counted).toBe(true)
      expect((await stateFor(user)).journey).toMatchObject({ completed: 1, nextDay: { index: 2 }, workedOutToday: true })
      expect((await begin(user, 2, true)).status).toBe(409)

      onDate('2026-11-10')
      const later = await stateFor(user)
      expect(later.journey).toMatchObject({ completed: 1, nextDay: { index: 2 }, workedOutToday: false })
      expect(later.dashboard.week.completedDays).toBe(0)
      const { days } = (await (await call(`/api/calendar?month=2026-11&${query()}`, user)).json()) as { days: JourneyCalendarDay[] }
      expect(days.find((day) => day.date === '2026-11-06')?.status).toBe('open')
      expect(days.find((day) => day.date === '2026-11-07')).toMatchObject({ status: 'completed', sessions: [{ programmeDay: 1 }] })
    } finally {
      setSystemTime()
    }
  }, 35_000)

  test('recommends recovery after three days and over the weekend, with an override', async () => {
    const user = 'journey-weekend'
    try {
      for (let day = 1; day <= 3; day += 1) {
        onDate(`2026-11-0${day + 3}`) // Wednesday through Friday
        await doDay(user, day)
      }
      onDate('2026-11-07')
      expect((await stateFor(user)).journey.recommendation).toMatchObject({ kind: 'recovery', reason: expect.stringContaining('last three days') })
      expect((await begin(user, 4)).status).toBe(409)
      expect((await call(`/api/journey/recovery?${query()}`, user, 'POST')).status).toBe(200)
      expect((await stateFor(user)).journey).toMatchObject({ completed: 3, recoveryLogged: true })
      const calendar = (await (await call(`/api/calendar?month=2026-11&${query()}`, user)).json()) as { days: JourneyCalendarDay[] }
      expect(calendar.days.find((day) => day.date === '2026-11-07')?.status).toBe('rest')

      onDate('2026-11-08')
      const sunday = await stateFor(user)
      expect(sunday.journey.recommendation).toMatchObject({ kind: 'recovery', reason: expect.stringContaining('this week') })
      expect(sunday.dashboard.week.completedDays).toBe(3)
      const override = await readSession(await begin(user, 4, true))
      expect(override.journey?.day.index).toBe(4)
      expect((await call(`/api/sessions/${override.id}/cancel`, user, 'POST')).status).toBe(200)

      onDate('2026-11-09')
      expect((await stateFor(user)).journey).toMatchObject({ nextDay: { index: 4 }, recommendation: { kind: 'workout' } })
    } finally {
      setSystemTime()
    }
  }, 60_000)

  test('minimum and partial workouts count for the week without advancing the journey', async () => {
    const user = 'journey-energy'
    try {
      onDate('2026-11-04')
      await call('/api/journal', user, 'POST', { entryDate: '2026-11-04', energy: 1, sleep: 3, soreness: 1, difficulty: 2 })
      expect((await stateFor(user)).journey.recommendation.kind).toBe('minimum')
      const session = await readSession(await call(`/api/sessions?${query()}`, user, 'POST', { kind: 'minimum' }))
      expect(session.journey?.day).toEqual(MINIMUM_WORKOUT)
      await logPrescription(user, session, MINIMUM_WORKOUT)
      expect((await readSession(await finish(user, session), 200)).journey?.counted).toBe(false)
      const afterMinimum = await stateFor(user)
      expect(afterMinimum.dashboard.week.completedDays).toBe(1)
      expect(afterMinimum.journey.nextDay?.index).toBe(1)

      onDate('2026-11-05')
      const partial = await readSession(await begin(user, 1))
      await logPrescription(user, partial, { ...partial.journey!.day, items: partial.journey!.day.items.slice(0, 1) })
      expect((await readSession(await finish(user, partial), 200)).journey?.counted).toBe(false)
      const afterPartial = await stateFor(user)
      expect(afterPartial.dashboard.week.completedDays).toBe(2)
      expect(afterPartial.journey).toMatchObject({ completed: 0, nextDay: { index: 1 } })
    } finally {
      setSystemTime()
    }
  }, 30_000)

  test('recent discomfort and high soreness inform recovery while skill practice stays independent', async () => {
    const user = 'journey-discomfort'
    try {
      onDate('2026-11-04')
      expect((await call('/api/skills/push/progress', user, 'POST', { action: 'discomfort' })).status).toBe(200)
      expect((await stateFor(user)).journey.recommendation.kind).toBe('minimum')
      const practice = await readSession(await call(`/api/sessions?${query()}`, user, 'POST', { kind: 'skill', skillId: 'push' }))
      expect(practice.journey?.day.items.at(-1)).toMatchObject({ exerciseId: 'wall-pushup', reps: 4 })
      await logPrescription(user, practice, practice.journey!.day)
      expect((await readSession(await finish(user, practice), 200)).journey?.counted).toBe(false)
      expect((await stateFor(user)).journey.nextDay?.index).toBe(1)

      onDate('2026-11-05')
      await call('/api/journal', user, 'POST', { entryDate: '2026-11-05', energy: 3, sleep: 3, soreness: 5, difficulty: 2 })
      expect((await stateFor(user)).journey.recommendation).toMatchObject({ kind: 'recovery', reason: expect.stringContaining('soreness') })
      expect((await begin(user, 1)).status).toBe(409)
    } finally {
      setSystemTime()
    }
  }, 30_000)

  test('day 28 completes the programme once and older workouts do not become programme credit', async () => {
    const user = 'journey-finish'
    try {
      onDate('2026-11-04')
      const legacy = await readSession(await call('/api/sessions', user, 'POST', { dayIndex: 5 }))
      await logPrescription(user, legacy, MINIMUM_WORKOUT)
      expect((await finish(user, legacy)).status).toBe(200)
      expect((await stateFor(user)).journey.completed).toBe(0)
      const changeStage = (toStage = 'build') => call(`/api/journey/stages/advance?${query()}`, user, 'POST', { fromStage: 'foundation', toStage })
      expect((await changeStage()).status).toBe(409)

      const now = Date.now()
      const db = env.DB!
      const statements = JOURNEY_DAYS.slice(0, -1).flatMap((day) => {
        const id = `seed-${user}-${day.index}`
        const date = now - (30 + (27 - day.index) * 2) * 86_400_000
        return [
          db.prepare(`INSERT INTO sessions (id, owner_sub, day_index, day_name, status, started_at, completed_at, created_at, duration_seconds)
            VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`).bind(id, user, day.index, day.name, date, date, date, 360),
          db.prepare(`INSERT INTO journey_sessions (session_id, owner_sub, kind, programme_day, workout_json, counted)
            VALUES (?, ?, 'programme', ?, ?, 1)`).bind(id, user, day.index, JSON.stringify(day)),
        ]
      })
      await db.batch(statements)
      await db.prepare(`INSERT INTO set_logs (id, owner_sub, session_id, exercise_id, set_index, hold_seconds, difficulty, form, created_at)
        VALUES (?, ?, ?, 'march-in-place', 1, 60, 2, 4, ?)`).bind(
        'foundation-comparison', user, `seed-${user}-1`, now - 82 * 86_400_000,
      ).run()
      expect((await stateFor(user)).journey).toMatchObject({ completed: 27, nextDay: { index: 28 } })
      const final = await doDay(user, 28)
      expect((await readSession(await finish(user, final), 200)).journey?.counted).toBe(true)
      const complete = await stateFor(user)
      expect(complete.journey).toMatchObject({ completed: 28, total: 28, nextDay: null, lifetimeWorkoutDays: 28,
        stage: { id: 'foundation', completed: 28, total: 28 },
        review: { programmeWorkouts: 28, repeatWorkouts: 0, partialWorkouts: 0, durationSeconds: 27 * 360,
          activeDays: 28, nextStage: { id: 'build' }, readiness: { kind: 'extend' } },
      })
      expect(complete.journey.review?.improvements).toContainEqual({ exerciseId: 'march-in-place', metric: 'seconds', first: 60, latest: 180 })
      expect(complete.journey.review?.personalRecords.length).toBeGreaterThan(0)
      expect(complete.journey.review!.activeWeeks).toBeLessThanOrEqual(complete.journey.review!.elapsedWeeks)
      expect(complete.dashboard.totalWorkouts).toBe(29)
      onDate('2026-11-06')
      expect((await begin(user, 28)).status).toBe(409)
      expect((await begin(user, 29)).status).toBe(409)
      const repeat = await readSession(await call(`/api/sessions?${query()}`, user, 'POST', { kind: 'repeat' }))
      expect(repeat.journey?.day.exerciseMinutes).toBe(14)
      expect((await changeStage()).status).toBe(409)
      await logPrescription(user, repeat, repeat.journey!.day)
      expect((await readSession(await finish(user, repeat), 200)).journey?.counted).toBe(false)
      expect((await stateFor(user)).journey).toMatchObject({ completed: 28, lifetimeWorkoutDays: 29, review: { repeatWorkouts: 1 } })

      // Three comparably logged prescribed workouts support advancing at the same intensity.
      const ratedWorkouts = JOURNEY_DAYS.slice(25, 27)
      await db.batch(ratedWorkouts.flatMap((day) => day.items.flatMap((item) =>
        Array.from({ length: item.sets }, (_, index) => db.prepare(`INSERT INTO set_logs
          (id, owner_sub, session_id, exercise_id, set_index, reps, hold_seconds, difficulty, form, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 2, 4, ?)`)
          .bind(`rated-${day.index}-${item.exerciseId}-${index}`, user, `seed-${user}-${day.index}`, item.exerciseId,
            index + 1, item.reps ?? 0, item.hold ?? 0, now - 30 * 86_400_000)),
      )))
      expect((await stateFor(user)).journey.review?.readiness.kind).toBe('advance')
      expect((await call('/api/journal', user, 'POST', { entryDate: '2026-11-06', energy: 3, sleep: 3, soreness: 5, difficulty: 2 })).status).toBe(200)
      expect((await stateFor(user)).journey.review?.readiness.kind).toBe('recovery')
      expect((await changeStage('advance')).status).toBe(409)
      const transitions = await Promise.all([changeStage(), changeStage()])
      expect(transitions.map((response) => response.status)).toEqual([200, 200])
      const after = await stateFor(user)
      expect(after.journey).toMatchObject({ completed: 28, lifetimeWorkoutDays: 29, stage: { id: 'build', completed: 0, total: 28 }, nextDay: { index: 29 } })
      expect(after.activeSession).toBeNull()
      expect(after.dashboard.totalWorkouts).toBe(30)
      expect(after.skills.map((entry) => entry.state.currentExerciseId)).toEqual(complete.skills.map((entry) => entry.state.currentExerciseId))

      onDate('2026-11-09')
      const build = await doDay(user, 29)
      expect((await readSession(await finish(user, build), 200)).journey?.counted).toBe(true)
      const next = await stateFor(user)
      expect(next.journey).toMatchObject({ completed: 29, lifetimeWorkoutDays: 30, stage: { id: 'build', completed: 1 }, nextDay: null })
      const exported = await (await call('/api/export', user)).json() as { stageTransitions: unknown[]; journeySessions: unknown[] }
      expect(exported.stageTransitions).toHaveLength(1)
      expect(exported.journeySessions).toHaveLength(28)
    } finally {
      setSystemTime()
    }
  }, 70_000)

  test('lifetime workout days and calendar include history beyond the recent workout window', async () => {
    const user = 'long-workout-history'
    try {
      onDate('2026-11-04')
      expect((await stateFor(user)).journey.lifetimeWorkoutDays).toBe(0)
      const first = Date.now() - 400 * 86_400_000
      await env.DB!.prepare(`WITH RECURSIVE activity(day) AS (
        SELECT 0 UNION ALL SELECT day + 1 FROM activity WHERE day < 400
      ) INSERT INTO sessions (id, owner_sub, day_index, day_name, status, started_at, completed_at, created_at)
        SELECT 'long-history-' || day, ?, 1, 'Archived workout', 'completed',
          ? + day * 86400000, ? + day * 86400000, ? + day * 86400000 FROM activity`).bind(user, first, first, first).run()
      await env.DB!.prepare(`INSERT INTO sessions (id, owner_sub, day_index, day_name, status, started_at, completed_at, created_at)
        VALUES ('second-on-same-date', ?, 1, 'Second workout', 'completed', ?, ?, ?)`).bind(user, first, first, first).run()
      const state = await stateFor(user)
      expect(state.journey).toMatchObject({ lifetimeWorkoutDays: 401, completed: 0, stage: { id: 'foundation' } })
      expect(state.dashboard.totalWorkouts).toBe(402)
      const date = new Date(first).toISOString().slice(0, 10)
      const { days } = (await (await call(`/api/calendar?month=${date.slice(0, 7)}&${query()}`, user)).json()) as { days: JourneyCalendarDay[] }
      const firstDay = days.find((day) => day.date === date)
      expect(firstDay?.status).toBe('completed')
      expect(firstDay?.sessions).toHaveLength(2)
    } finally {
      setSystemTime()
    }
  }, 25_000)
})
