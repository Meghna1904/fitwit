import { useEffect, useMemo, useRef, useState } from 'react'
import { exerciseById } from '../../shared/catalog'
import { completedPrescription } from '../../shared/journey'
import { EASY_WALK_ID, PROGRAM, prescribedItem } from '../../shared/program'
import type {
  Bootstrap,
  PlanDay,
  PlanItem,
  SessionSummary,
  SetLog,
  SkillView,
  WorkoutSession,
} from '../../shared/types'
import { Icon } from '../components/icons'
import { JourneyWorkout, StageReviewPanel } from '../components/Journey'
import { ExerciseDemonstration } from '../illustrations/ExerciseDemonstration'
import {
  Button,
  Chip,
  Confirm,
  Field,
  Meter,
  Modal,
  Notice,
  Panel,
  Rating,
  Stat,
} from '../components/ui'
import { useApp } from '../context'
import {
  api,
  formatClock,
  formatDuration,
  keepScreenAwake,
  localTodayKey,
  withUserTime,
  primeTimerCue,
  signalTimerDone,
} from '../lib'

type EffectiveItem = PlanItem & {
  name: string
  eachSide?: boolean
  note?: string
  tempo?: string
  skill?: SkillView
  substitutedFrom?: string
}

function effectiveItems(day: PlanDay, skills: SkillView[]): EffectiveItem[] {
  return day.items.map((item) => {
    const exercise = exerciseById(item.exerciseId)
    const skill = skills.find((view) => view.skill.chain.includes(item.exerciseId))
    if (skill && skill.currentExercise.id !== item.exerciseId) {
      return {
        ...item,
        exerciseId: skill.currentExercise.id,
        name: skill.currentExercise.name,
        sets: skill.state.targetSets,
        reps: skill.state.targetReps ?? undefined,
        hold: skill.state.targetHold ?? undefined,
        skill,
        substitutedFrom: item.exerciseId,
      }
    }
    const prescribed = prescribedItem(item.exerciseId)
    // The day keeps the programme's own prescription unless the user deliberately
    // adjusted this skill's targets, in which case their targets win.
    if (
      skill &&
      prescribed &&
      (skill.state.targetSets !== prescribed.sets ||
        (skill.state.targetReps ?? null) !== (prescribed.reps ?? null) ||
        (skill.state.targetHold ?? null) !== (prescribed.hold ?? null))
    ) {
      return {
        ...item,
        name: exercise?.name ?? item.exerciseId,
        sets: skill.state.targetSets,
        reps: skill.state.targetReps ?? undefined,
        hold: skill.state.targetHold ?? undefined,
        skill,
      }
    }
    return {
      ...item,
      name: exercise?.name ?? item.exerciseId,
      skill,
    }
  })
}

type FinishReport = {
  summary: SessionSummary
  dayName: string
  journey: WorkoutSession['journey']
}

function SummaryScreen({ report, data }: { report: FinishReport; data: Bootstrap }) {
  const { navigate, refresh, setError } = useApp()
  const { summary, dayName, journey } = report
  const today = localTodayKey()
  const existing = data.journal.find((entry) => entry.entryDate === today)
  const [checkInOpen, setCheckInOpen] = useState(!data.journey.review)
  const [busy, setBusy] = useState(false)
  const [advice, setAdvice] = useState('')
  const [checkIn, setCheckIn] = useState({
    entryDate: today,
    energy: existing?.energy ?? 3,
    sleep: existing?.sleep ?? 3,
    soreness: existing?.soreness ?? 3,
    difficulty: existing?.difficulty ?? 3,
    notes: existing?.notes ?? '',
  })

  async function saveCheckIn() {
    setBusy(true)
    setError('')
    try {
      const response = await api<{ recovery: string }>('/api/journal', { json: checkIn })
      setAdvice(response.recovery)
      setCheckInOpen(false)
      await refresh(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the check-in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="summary-screen">
      <div className="summary-hero">
        <h1>Workout saved</h1>
        <p>{dayName}</p>
        {journey && <p>{journey.counted
          ? data.journey.review ? `${data.journey.review.stage.name} is complete.`
            : data.journey.nextDay ? `Day ${data.journey.nextDay.index} is next.` : 'Your programme progress is saved.'
          : journey.kind === 'programme' ? 'This workout counts towards weekly activity. Repeat this programme day when you’re ready.' : 'This workout counts towards weekly activity.'}</p>}
      </div>

      {data.journey.review && <StageReviewPanel review={data.journey.review} hasActiveWorkout={false} />}

      <div className="summary-grid">
        <Stat label="Duration" value={formatDuration(summary.durationSeconds)} icon="clock" />
        <Stat label="Exercises" value={summary.exercisesCompleted} icon="paths" />
        <Stat label="Sets" value={summary.setsCompleted} icon="check" />
        <Stat label="Repetitions" value={summary.totalReps} icon="bolt" />
        <Stat
          label={summary.walkSeconds ? 'Walk time' : 'Hold time'}
          value={formatDuration(summary.walkSeconds || summary.totalHoldSeconds)}
          icon="target"
        />
      </div>

      <Panel eyebrow="Recovery" title="What happens next">
        <p className="muted max-copy">{advice || summary.recovery}</p>
      </Panel>

      <div className="row row--center">
        <Button variant="primary" onClick={() => navigate('/')}>
          Back to status
        </Button>
        <Button variant="quiet" icon="pen" onClick={() => setCheckInOpen(true)}>
          Recovery check-in
        </Button>
      </div>

      <Modal
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        eyebrow={`Journal · ${today}`}
        title="Recovery check-in"
        footer={
          <div className="row row--end">
            <Button variant="quiet" onClick={() => setCheckInOpen(false)} disabled={busy}>
              Later
            </Button>
            <Button variant="primary" onClick={() => void saveCheckIn()} loading={busy}>
              Save check-in
            </Button>
          </div>
        }
      >
        <p className="muted">
          The session is saved. A minute of honesty here shapes the next recommendation.
        </p>
        <Rating
          label="Energy"
          value={checkIn.energy}
          onChange={(value) => setCheckIn({ ...checkIn, energy: value })}
          low="Empty"
          high="Fresh"
        />
        <Rating
          label="Sleep quality"
          value={checkIn.sleep}
          onChange={(value) => setCheckIn({ ...checkIn, sleep: value })}
          low="Poor"
          high="Excellent"
        />
        <Rating
          label="Muscle soreness"
          value={checkIn.soreness}
          onChange={(value) => setCheckIn({ ...checkIn, soreness: value })}
          low="None"
          high="High"
        />
        <Rating
          label="Workout difficulty"
          value={checkIn.difficulty}
          onChange={(value) => setCheckIn({ ...checkIn, difficulty: value })}
          low="Easy"
          high="Maximal"
        />
        <Field label="Recovery notes">
          <textarea
            rows={3}
            maxLength={2000}
            value={checkIn.notes}
            placeholder="What felt strong? What needs attention next time?"
            onChange={(event) => setCheckIn({ ...checkIn, notes: event.target.value })}
          />
        </Field>
      </Modal>
    </div>
  )
}

export function TrainView({ data }: { data: Bootstrap }) {
  const [report, setReport] = useState<FinishReport | null>(null)
  if (report) return <SummaryScreen report={report} data={data} />
  if (data.activeSession)
    return <WorkoutMode key={data.activeSession.id} session={data.activeSession} data={data} onComplete={setReport} />
  return <div className="stack">
    {data.journey.review && <StageReviewPanel review={data.journey.review} hasActiveWorkout={false} />}
    <JourneyWorkout data={data} />
  </div>
}

function WorkoutMode({
  session,
  data,
  onComplete,
}: {
  session: WorkoutSession
  data: Bootstrap
  onComplete: (report: FinishReport) => void
}) {
  const { refresh, navigate, setError } = useApp()
  const day = session.journey?.day ?? PROGRAM.find((entry) => entry.index === session.dayIndex) ?? PROGRAM[0]!
  const items = useMemo(() => session.journey
    ? day.items.map((item): EffectiveItem => ({ ...item, name: exerciseById(item.exerciseId)?.name ?? item.exerciseId }))
    : effectiveItems(day, data.skills), [day, data.skills, session.journey])
  const storageKey = `levelup:active:${session.id}`

  const [sets, setSets] = useState<SetLog[]>(session.sets ?? [])
  const [index, setIndex] = useState(() => {
    const savedIndex = localStorage.getItem(storageKey)
    const stored = savedIndex === null ? NaN : Number(savedIndex)
    if (Number.isInteger(stored) && stored >= 0 && stored < items.length) return stored
    const counts = new Map<string, number>()
    for (const set of session.sets ?? [])
      counts.set(set.exerciseId, (counts.get(set.exerciseId) ?? 0) + 1)
    const next = items.findIndex((item) => (counts.get(item.exerciseId) ?? 0) < item.sets)
    return next === -1 ? items.length - 1 : next
  })
  const [overrideId, setOverrideId] = useState<string | null>(null)
  const [modal, setModal] = useState<'log' | 'technique' | 'modify' | 'finish' | 'cancel' | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null)
  const [holdEndsAt, setHoldEndsAt] = useState<number | null>(null)
  const [holdComplete, setHoldComplete] = useState(false)
  const [draft, setDraft] = useState({ reps: 0, hold: 0, difficulty: 3, form: 4 })
  const [finishForm, setFinishForm] = useState({
    difficulty: 3,
    energy: data.journey.todayCheckIn?.energy ?? 3,
    soreness: data.journey.todayCheckIn?.soreness ?? 1,
    notes: '',
  })
  const topRef = useRef<HTMLDivElement>(null)

  const item = items[Math.min(index, items.length - 1)]!
  const exercise = exerciseById(overrideId ?? item.exerciseId) ?? exerciseById(item.exerciseId)!
  const logged = sets.filter((set) => set.exerciseId === (overrideId ?? item.exerciseId))
  const nextSetIndex = Array.from({ length: item.sets }, (_, index) => index + 1)
    .find((setIndex) => !logged.some((set) => set.setIndex === setIndex))
  const totalSets = items.reduce((total, entry) => total + entry.sets, 0)
  const completedSets = sets.length
  const elapsed = Math.max(0, Math.floor((now - session.startedAt) / 1000))
  const restRemaining = restEndsAt ? Math.max(0, Math.ceil((restEndsAt - now) / 1000)) : 0
  const holdRemaining = holdEndsAt ? Math.max(0, Math.ceil((holdEndsAt - now) / 1000)) : 0
  const holdTarget = item.hold ?? exercise.suggestedHold ?? 0
  const isWalk = exercise.id === EASY_WALK_ID
  const isTimedActivity = exercise.category === 'cardio' || exercise.category === 'warmup'
  const repTarget = item.reps ?? 0

  useEffect(() => {
    localStorage.setItem(storageKey, String(index))
  }, [index, storageKey])

  // Display only: the tick can be throttled in the background, so completion is timed below.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  // Keep the screen on for the length of the session so timers stay visible.
  useEffect(() => keepScreenAwake(), [])

  useEffect(() => {
    if (!restEndsAt) return
    const timer = setTimeout(() => {
      setRestEndsAt(null)
      signalTimerDone()
    }, Math.max(0, restEndsAt - Date.now()))
    return () => clearTimeout(timer)
  }, [restEndsAt])

  useEffect(() => {
    if (!holdEndsAt) return
    const timer = setTimeout(() => {
      setHoldEndsAt(null)
      setHoldComplete(true)
      signalTimerDone()
    }, Math.max(0, holdEndsAt - Date.now()))
    return () => clearTimeout(timer)
  }, [holdEndsAt])

  function openLogger(initial: Partial<typeof draft> = {}) {
    setDraft({
      reps: repTarget || 0,
      hold: holdTarget ? Math.min(holdTarget, 3600) : 0,
      difficulty: 3,
      form: 4,
      ...initial,
    })
    setHoldComplete(false)
    setModal('log')
  }

  function startRest(seconds = session.journey && session.journey.kind !== 'skill' ? 25 : holdTarget ? 45 : 60) {
    primeTimerCue()
    setRestEndsAt(Date.now() + seconds * 1000)
  }

  async function saveSet() {
    if (nextSetIndex === undefined) return
    if (draft.reps <= 0 && draft.hold <= 0) {
      setError('Log a repetition count or a hold time.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await api<{ set: SetLog }>(`/api/sessions/${session.id}/sets`, {
        json: {
          exerciseId: exercise.id,
          setIndex: nextSetIndex,
          reps: draft.reps,
          holdSeconds: draft.hold,
          difficulty: draft.difficulty,
          form: draft.form,
        },
      })
      setSets((current) => [
        ...current.filter(
          (set) => !(set.exerciseId === exercise.id && set.setIndex === response.set.setIndex),
        ),
        response.set,
      ])
      setModal(null)
      setOverrideId(null)
      if (logged.length + 1 >= item.sets) {
        setRestEndsAt(null)
      } else {
        startRest()
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the set.')
    } finally {
      setBusy(false)
    }
  }

  async function removeSet(set: SetLog) {
    setBusy(true)
    try {
      await api(`/api/sessions/${session.id}/sets/${set.id}`, { method: 'DELETE' })
      setSets((current) => current.filter((entry) => entry.id !== set.id))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not remove the set.')
    } finally {
      setBusy(false)
    }
  }

  function goTo(next: number) {
    setIndex(Math.max(0, Math.min(items.length - 1, next)))
    setOverrideId(null)
    setRestEndsAt(null)
    setHoldEndsAt(null)
    setHoldComplete(false)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function completeWorkout() {
    setBusy(true)
    setError('')
    try {
      const response = await api<{
        summary: SessionSummary
        session: WorkoutSession
      }>(withUserTime(`/api/sessions/${session.id}/complete`), { json: finishForm })
      localStorage.removeItem(storageKey)
      setModal(null)
      await refresh(true)
      onComplete({
        summary: response.summary,
        dayName: day.name,
        journey: response.session.journey,
      })
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not finish the workout.')
    } finally {
      setBusy(false)
    }
  }

  async function cancelWorkout() {
    setBusy(true)
    try {
      await api(`/api/sessions/${session.id}/cancel`, { method: 'POST' })
      localStorage.removeItem(storageKey)
      await refresh(true)
      navigate('/')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not cancel the workout.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="workout" ref={topRef}>
      <header className="workout__bar">
        <div className="workout__top">
          <button className="workout__exit" onClick={() => setModal('cancel')}>
            <Icon name="x" size={16} /> Exit
          </button>
          <div className="workout__title">
            <span className="eyebrow">{day.name}</span>
            <span className="mono">{formatClock(elapsed)}</span>
          </div>
          <Button variant="quiet" size="sm" onClick={() => setModal('finish')}>
            Finish
          </Button>
        </div>
        <div className="workout__progress">
          <Meter value={completedSets} max={totalSets} height={5} />
          <span className="mono muted">
            {completedSets}/{totalSets} sets · exercise {index + 1}/{items.length}
          </span>
        </div>
      </header>

      <div className="workout__stage">
        {item.substitutedFrom && !overrideId && (
          <Chip tone="accent" icon="spark">
            Current variation
          </Chip>
        )}
        <span className="eyebrow">
          Exercise {index + 1} / {items.length}
        </span>
        <h1>{overrideId ? exercise.name : item.name}</h1>
        <div className="workout__tags">
          <span className="difficulty" aria-label={`Difficulty ${exercise.difficulty} of 5`}>
            {[1, 2, 3, 4, 5].map((level) => (
              <span key={level} className={level <= exercise.difficulty ? 'is-on' : ''} />
            ))}
          </span>
          {exercise.muscles.slice(0, 4).map((muscle) => (
            <Chip key={muscle} tone="muted">
              {muscle}
            </Chip>
          ))}
          {item.eachSide && <Chip tone="warn">Each side</Chip>}
          {exercise.equipment.includes('wall') && <Chip tone="muted">Wall</Chip>}
          {exercise.equipment.some((tag) => tag.startsWith('optional')) && (
            <Chip tone="warn">Optional support</Chip>
          )}
        </div>

        <div className="workout__target">
          <div>
            <span className="eyebrow">Target</span>
            <strong>
              {isTimedActivity
                ? formatDuration(holdTarget)
                : `${item.sets} ${item.sets === 1 ? 'set' : 'sets'} × ${holdTarget ? `${holdTarget} seconds` : `${repTarget || 'your best'} reps`}`}
            </strong>
          </div>
          {exercise.tempo && <Chip tone="muted">Tempo {exercise.tempo}</Chip>}
          {item.tempo && <Chip tone="muted">{item.tempo}</Chip>}
        </div>

        {item.note && <p className="workout__note">{item.note}</p>}
        {item.eachSide && <p className="workout__note">Do both sides before logging the reps or time for one side.</p>}

        <ExerciseDemonstration exercise={exercise} />

        <div className="set-tracker">
          {Array.from({ length: item.sets }).map((_, setNumber) => {
            const record = logged.find((set) => set.setIndex === setNumber + 1)
            return (
              <div key={setNumber} className={`set-pill ${record ? 'is-done' : ''} ${nextSetIndex === setNumber + 1 ? 'is-current' : ''}`}>
                <span className="set-pill__number">Set {setNumber + 1}</span>
                {record ? (
                  <>
                    <strong className="mono">
                      {record.holdSeconds ? formatDuration(record.holdSeconds) : `${record.reps} reps`}
                    </strong>
                    <button
                      className="set-pill__remove"
                      aria-label={`Remove set ${setNumber + 1}`}
                      onClick={() => void removeSet(record)}
                      disabled={busy}
                    >
                      <Icon name="x" size={12} />
                    </button>
                  </>
                ) : (
                  <span className="muted">{nextSetIndex === setNumber + 1 ? 'Next' : '—'}</span>
                )}
              </div>
            )
          })}
        </div>

        {holdTarget > 0 && (
          <div className={`hold-timer ${holdEndsAt ? 'is-running' : ''}`}>
            <div className="hold-timer__dial">
              <span className="mono">{holdEndsAt ? formatClock(holdRemaining) : holdComplete ? 'Done' : formatClock(holdTarget)}</span>
              <small>{isWalk ? 'walk timer' : isTimedActivity ? 'activity timer' : 'hold timer'}</small>
            </div>
            {holdEndsAt ? (
              <Button
                variant="ghost"
                icon="pause"
                onClick={() => {
                  // Measure against the wall clock: background tabs throttle render ticks,
                  // so a state-derived remaining value can be stale.
                  const remaining = Math.ceil((holdEndsAt - Date.now()) / 1000)
                  const held = Math.min(holdTarget, Math.max(0, holdTarget - remaining))
                  setHoldEndsAt(null)
                  openLogger({ hold: held })
                }}
              >
                Stop and log
              </Button>
            ) : (
              <Button
                variant="outline"
                icon="clock"
                onClick={() => {
                  primeTimerCue()
                  setHoldComplete(false)
                  setHoldEndsAt(Date.now() + holdTarget * 1000)
                }}
              >
                {isTimedActivity ? `Start ${formatDuration(holdTarget)} timer` : `Start ${holdTarget}s hold`}
              </Button>
            )}
          </div>
        )}

        {restEndsAt && (
          <div className="rest-timer" role="status">
            <div>
              <span className="eyebrow">Rest</span>
              <strong className="mono">{formatClock(restRemaining)}</strong>
            </div>
            <div className="row">
              <Button
                size="sm"
                variant="quiet"
                onClick={() => setRestEndsAt(Date.now() + (restRemaining + 15) * 1000)}
              >
                +15s
              </Button>
              <Button size="sm" variant="outline" icon="check" onClick={() => setRestEndsAt(null)}>
                Skip rest
              </Button>
            </div>
          </div>
        )}

        <div className="workout__actions">
          <Button variant="primary" size="lg" icon="check" onClick={() => openLogger()} disabled={logged.length >= item.sets && !holdEndsAt}>
            Log set
          </Button>
          <Button variant="outline" icon="info" onClick={() => setModal('technique')}>
            Technique
          </Button>
          <Button variant="quiet" icon="edit" onClick={() => setModal('modify')}>
            Modify
          </Button>
        </div>

        <div className="workout__nav">
          <Button variant="quiet" onClick={() => goTo(index - 1)} disabled={index === 0}>
            Previous
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              if (index === items.length - 1) setModal('finish')
              else goTo(index + 1)
            }}
          >
            {index === items.length - 1 ? 'Last exercise' : 'Skip / next'}
          </Button>
        </div>
      </div>

      <Modal
        open={modal === 'log'}
        onClose={() => setModal(null)}
        eyebrow={`Set ${Math.min(logged.length + 1, item.sets)} of ${item.sets}`}
        title={exercise.name}
        footer={
          <div className="row row--end">
            <Button variant="quiet" onClick={() => setModal(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void saveSet()} loading={busy}>
              Save set
            </Button>
          </div>
        }
      >
        <div className="set-form">
          <Field label="Repetitions" hint={repTarget ? `Target ${repTarget}${item.eachSide ? ' each side' : ''}` : 'Leave 0 for a pure hold'}>
            <input
              type="number"
              min={0}
              max={500}
              value={draft.reps}
              onChange={(event) => setDraft({ ...draft, reps: Math.max(0, Number(event.target.value) || 0) })}
            />
          </Field>
          <Field label={isTimedActivity ? 'Time (seconds)' : 'Hold (seconds)'} hint={holdTarget ? `Target ${formatDuration(holdTarget)}` : 'Leave 0 for repetition work'}>
            <input
              type="number"
              min={0}
              max={3600}
              value={draft.hold}
              onChange={(event) => setDraft({ ...draft, hold: Math.max(0, Number(event.target.value) || 0) })}
            />
          </Field>
        </div>
        <Rating
          label="Difficulty"
          value={draft.difficulty}
          onChange={(value) => setDraft({ ...draft, difficulty: value })}
          low="Easy"
          high="Maximal"
        />
        <Rating
          label="Form quality"
          value={draft.form}
          onChange={(value) => setDraft({ ...draft, form: value })}
          low="Broke down"
          high="Clean"
        />
        <p className="fine-print">
          Honest ratings protect you. The system will not recommend progression on poor form or high
          difficulty.
        </p>
      </Modal>

      <Modal open={modal === 'technique'} onClose={() => setModal(null)} title={exercise.name} eyebrow="Form guide">
        <div className="technique">
          <ExerciseDemonstration exercise={exercise} showFallback={false} />
          <div>
            <span className="eyebrow">Starting position</span>
            <p>{exercise.startingPosition}</p>
          </div>
          <div>
            <span className="eyebrow">Execution</span>
            <ol>
              {exercise.execution.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
          <div>
            <span className="eyebrow">Breathing</span>
            <p>{exercise.breathing}</p>
          </div>
          <div>
            <span className="eyebrow">Common mistakes</span>
            <ul>
              {exercise.mistakes.map((mistake) => (
                <li key={mistake}>{mistake}</li>
              ))}
            </ul>
          </div>
          <div>
            <span className="eyebrow">Safety</span>
            <ul>
              {exercise.safety.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
          {exercise.equipmentNote && <Notice tone="info">{exercise.equipmentNote}</Notice>}
          <Notice tone="warn">Stop the set if your form breaks down or you feel sharp pain.</Notice>
        </div>
      </Modal>

      <Modal open={modal === 'modify'} onClose={() => setModal(null)} title="Modify this exercise" eyebrow="Adjust, never force">
        <p className="muted">
          {session.journey ? 'Use fewer reps or a shorter hold if you need to. Your skill variations are managed in Pathways.' : 'Changing the variation here only applies to this session. Use Pathways to change your long-term progression.'}
        </p>
        <div className="modify-options">
          {!session.journey && exercise.easierId && (
            <button
              className="modify-option"
              onClick={() => {
                setOverrideId(exercise.easierId!)
                setModal(null)
              }}
            >
              <span className="eyebrow">Easier</span>
              <strong>{exerciseById(exercise.easierId)?.name}</strong>
              <span className="muted">{exerciseById(exercise.easierId)?.startingPosition}</span>
            </button>
          )}
          {!session.journey && exercise.harderId && (
            <button
              className="modify-option"
              onClick={() => {
                setOverrideId(exercise.harderId!)
                setModal(null)
              }}
            >
              <span className="eyebrow">Harder (only if earned)</span>
              <strong>{exerciseById(exercise.harderId)?.name}</strong>
              <span className="muted">{exerciseById(exercise.harderId)?.startingPosition}</span>
            </button>
          )}
          {!session.journey && !exercise.easierId && !exercise.harderId && (
            <p className="muted">No listed variations. Reduce the reps or hold time instead.</p>
          )}
        </div>
        <div className="row">
          <Button
            variant="outline"
            onClick={() => {
              setDraft({
                reps: repTarget ? Math.max(1, Math.round(repTarget / 2)) : 0,
                hold: holdTarget ? Math.round(holdTarget / 2) : 0,
                difficulty: 3,
                form: 4,
              })
              setModal('log')
            }}
          >
            Reduce volume and continue
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              setModal(null)
              navigate('/pathways')
            }}
          >
            Open pathways
          </Button>
        </div>
      </Modal>

      <Modal
        open={modal === 'finish'}
        onClose={() => setModal(null)}
        title="Finish workout"
        eyebrow="Session report"
        footer={
          <div className="row row--end">
            <Button variant="quiet" onClick={() => setModal(null)} disabled={busy}>
              Keep training
            </Button>
            <Button
              variant="primary"
              onClick={() => void completeWorkout()}
              loading={busy}
              disabled={completedSets === 0}
            >
              Complete workout
            </Button>
          </div>
        }
      >
        <p className="muted">
          {completedSets === 0
            ? 'No sets logged yet. Log at least one set to finish, or exit and cancel the session.'
            : `${completedSets} of ${totalSets} sets logged. Saving now ends the session.`}
        </p>
        {completedSets > 0 && session.journey?.kind === 'programme' && !completedPrescription(day, sets) && (
          <Notice tone="info">You can save this workout for weekly activity. Complete every planned set to advance the programme.</Notice>
        )}
        <Rating label="Session difficulty" value={finishForm.difficulty} onChange={(value) => setFinishForm({ ...finishForm, difficulty: value })} low="Easy" high="Maximal" />
        <Rating label="Energy" value={finishForm.energy} onChange={(value) => setFinishForm({ ...finishForm, energy: value })} low="Empty" high="Fresh" />
        <Rating label="Soreness" value={finishForm.soreness} onChange={(value) => setFinishForm({ ...finishForm, soreness: value })} low="None" high="High" />
        <Field label="Session notes (optional)">
          <textarea
            rows={3}
            value={finishForm.notes}
            maxLength={2000}
            placeholder="What felt strong? What needs attention next time?"
            onChange={(event) => setFinishForm({ ...finishForm, notes: event.target.value })}
          />
        </Field>
      </Modal>

      <Confirm
        open={modal === 'cancel'}
        title="Cancel this workout?"
        message="Cancelling removes this workout from your active session. You can start the same programme day again."
        confirmLabel="Cancel workout"
        onConfirm={() => void cancelWorkout()}
        onClose={() => setModal(null)}
        danger
        busy={busy}
      />
    </div>
  )
}

