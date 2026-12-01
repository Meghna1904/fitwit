import { useState, type FormEvent } from 'react'
import { exerciseById } from '../../shared/catalog'
import { JOURNEY_PHASES } from '../../shared/journey'
import { PROGRAM } from '../../shared/program'
import type { Bootstrap, Dashboard, JourneyState, JourneyWorkoutKind, PlanItem } from '../../shared/types'
import { useApp } from '../context'
import { api, formatDuration, localTodayKey, percent, withUserTime } from '../lib'
import { Button, Meter, Notice, Panel, Rating } from './ui'

export function JourneyProgress({ journey }: { journey: JourneyState }) {
  return (
    <Panel title="Programme progress">
      <Meter value={journey.completed} max={journey.total} label={`${journey.completed} of ${journey.total} workouts completed · ${percent(journey.completed, journey.total)}%`} />
      <div className="journey-phases">
        {JOURNEY_PHASES.map((phase, phaseIndex) => (
          <div key={phase.name} className="journey-phase">
            <h3>{phase.name}</h3>
            <span className="muted">{phase.minutes} min</span>
            <ol className="journey-days" aria-label={`${phase.name} workout days`}>
              {phase.durations.map((_, position) => {
                const day = phaseIndex * 7 + position + 1
                const done = day <= journey.completed
                const next = day === journey.nextDay?.index
                return (
                  <li key={day} className={done ? 'is-complete' : next ? 'is-next' : ''}
                    aria-current={next ? 'step' : undefined}
                    aria-label={`Day ${day}${done ? ', completed' : next ? ', next' : ''}`}>
                    {day}
                  </li>
                )
              })}
            </ol>
          </div>
        ))}
      </div>
    </Panel>
  )
}

export function WeeklyConsistency({ week }: { week: Dashboard['week'] }) {
  return (
    <Panel title="Weekly consistency">
      <Meter value={week.completedDays} max={week.goalDays} label={`${week.completedDays} of ${week.goalDays} active days`} />
      <p className="muted">Monday to Sunday · {week.sessions} {week.sessions === 1 ? 'workout' : 'workouts'}. Aim for 3–5 active days at a pace that works for you.</p>
    </Panel>
  )
}

function DailyCheckIn({ entry }: { entry: JourneyState['todayCheckIn'] }) {
  const { refresh, setError } = useApp()
  const [ratings, setRatings] = useState(() => ({
    energy: entry?.energy ?? 3,
    sleep: entry?.sleep ?? 3,
    soreness: entry?.soreness ?? 1,
    difficulty: entry?.difficulty ?? 3,
  }))
  const [saving, setSaving] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api('/api/journal', { json: { ...ratings, entryDate: localTodayKey(), notes: entry?.notes ?? '' } })
      await refresh(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save today’s check-in.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <details className="journey-check-in">
      <summary>{entry ? 'Update today’s check-in' : 'Optional energy and recovery check-in'}</summary>
      <form className="stack" onSubmit={(event) => void save(event)}>
        <Rating label="Energy" value={ratings.energy} onChange={(energy) => setRatings({ ...ratings, energy })} low="Low" high="High" />
        <Rating label="Sleep quality" value={ratings.sleep} onChange={(sleep) => setRatings({ ...ratings, sleep })} low="Poor" high="Good" />
        <Rating label="Soreness" value={ratings.soreness} onChange={(soreness) => setRatings({ ...ratings, soreness })} low="None" high="High" />
        <Rating label="Recent workout difficulty" value={ratings.difficulty} onChange={(difficulty) => setRatings({ ...ratings, difficulty })} low="Easy" high="Hard" />
        <div><Button type="submit" variant="outline" size="sm" loading={saving}>Save check-in</Button></div>
      </form>
    </details>
  )
}

function ExercisePreview({ items }: { items: PlanItem[] }) {
  return (
    <ul className="journey-preview">
      {items.map((item) => (
        <li key={item.exerciseId}>
          <span>{exerciseById(item.exerciseId)?.name ?? item.exerciseId}</span>
          <span className="mono muted">{item.sets} × {item.hold ? formatDuration(item.hold) : `${item.reps} reps`}{item.eachSide ? ' per side' : ''}</span>
        </li>
      ))}
    </ul>
  )
}

export function JourneyWorkout({ data }: { data: Bootstrap }) {
  const { navigate, refresh, setError } = useApp()
  const [busy, setBusy] = useState<JourneyWorkoutKind | 'recovery' | null>(null)
  const { nextDay, recommendation, recoveryLogged, workedOutToday, todayCheckIn } = data.journey
  const recovery = recommendation.kind === 'recovery'
  const easier = recommendation.kind === 'minimum'

  async function start(kind: JourneyWorkoutKind) {
    setBusy(kind)
    setError('')
    try {
      await api(withUserTime('/api/sessions'), { json: { kind, dayIndex: nextDay?.index, overrideRecovery: recovery } })
      await refresh(true)
      navigate('/train')
    } catch (error) {
      await refresh(true)
      setError(error instanceof Error ? error.message : 'Could not start the workout.')
    } finally {
      setBusy(null)
    }
  }

  async function logRecovery() {
    setBusy('recovery')
    setError('')
    try {
      await api(withUserTime('/api/journey/recovery'), { method: 'POST' })
      await refresh(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not log recovery.')
    } finally {
      setBusy(null)
    }
  }

  const active = data.activeSession
  const workout = active?.journey?.day ?? (active ? PROGRAM.find((day) => day.index === active.dayIndex) : nextDay)
  const title = active?.dayName ?? nextDay?.name ?? 'Programme complete'
  const eyebrow = active ? 'In progress' : nextDay ? `${nextDay.phase} · Next workout` : undefined
  const extraItems = workout?.items.slice(4) ?? []

  return (
    <Panel title={title} eyebrow={eyebrow} glow>
      {workout && (
        <>
          <p className="muted">About {workout.exerciseMinutes} min{active && !active.journey ? ' before the walk' : ''}.</p>
          {!active && <p className="muted">An easy walk is optional and separate from the workout.</p>}
        </>
      )}
      {!nextDay && !active && <p>You completed all {data.journey.total} programme workouts. Your history is in Calendar.</p>}
      {workedOutToday && !active && <Notice tone="success">Today’s activity is saved. {nextDay ? 'You can train again tomorrow.' : ''}</Notice>}
      {!workedOutToday && !active && recommendation.reason && (
        <Notice tone={recovery ? 'info' : 'warn'} title={recovery ? 'Recovery today' : 'Try a shorter workout'}>{recommendation.reason}</Notice>
      )}
      <div className="row">
        {active ? (
          <Button variant="primary" icon="play" onClick={() => navigate('/train')}>Resume workout</Button>
        ) : !workedOutToday && (
          <>
            {recovery && !recoveryLogged && <Button variant="primary" loading={busy === 'recovery'} disabled={busy !== null} onClick={() => void logRecovery()}>Log recovery day</Button>}
            {nextDay && <Button variant={recovery || easier ? 'outline' : 'primary'} icon="play" loading={busy === 'programme'} disabled={busy !== null} onClick={() => void start('programme')}>{recovery ? `Start Day ${nextDay.index} anyway` : `Start Day ${nextDay.index}`}</Button>}
            <Button variant={easier ? 'primary' : 'quiet'} loading={busy === 'minimum'} disabled={busy !== null} onClick={() => void start('minimum')}>
              {data.journey.minimumMinutes}-min minimum workout{recovery ? ' anyway' : ''}
            </Button>
            {!recovery && <Button variant="quiet" loading={busy === 'recovery'} disabled={busy !== null} onClick={() => void logRecovery()}>Log recovery day</Button>}
          </>
        )}
      </div>
      {!workedOutToday && !active && <DailyCheckIn key={todayCheckIn?.id ?? 'new'} entry={todayCheckIn} />}
      {workout && <ExercisePreview items={workout.items.slice(0, 4)} />}
      {extraItems.length > 0 && (
        <details className="journey-check-in">
          <summary>{extraItems.length} more {extraItems.length === 1 ? 'exercise' : 'exercises'}</summary>
          <ExercisePreview items={extraItems} />
        </details>
      )}
    </Panel>
  )
}
