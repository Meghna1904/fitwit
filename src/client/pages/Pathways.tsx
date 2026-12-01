import { useEffect, useMemo, useState } from 'react'
import { PATHWAYS, PATHWAY_ORDER, exerciseById } from '../../shared/catalog'
import type { Analytics, Bootstrap, Pathway, SkillView } from '../../shared/types'
import { BarChart, LineChart } from '../components/charts'
import { Icon } from '../components/icons'
import {
  Button,
  Chip,
  Empty,
  Field,
  Loading,
  Meter,
  Modal,
  Notice,
  Panel,
  Stat,
} from '../components/ui'
import { useApp } from '../context'
import { ExerciseDemonstration } from '../illustrations/ExerciseDemonstration'
import { api, formatDate, formatDuration, percent, withUserTime } from '../lib'

type HistoryPoint = {
  date: number
  bestReps: number
  bestHold: number
  sets: number
  difficulty: number | null
  form: number | null
}

type HistoryResponse = {
  exercise: { id: string; name: string }
  points: HistoryPoint[]
}

const STATUS_COPY: Record<SkillView['recommendation']['status'], { label: string; tone: 'accent' | 'muted' | 'warn' }> = {
  ready: { label: 'Ready to advance', tone: 'accent' },
  building: { label: 'Building', tone: 'muted' },
  hold: { label: 'Hold this level', tone: 'warn' },
  deload: { label: 'Deload recommended', tone: 'warn' },
  max: { label: 'Chain mastered', tone: 'accent' },
}

export function PathwaysView({ data }: { data: Bootstrap }) {
  const { path, refresh, setError, navigate } = useApp()
  const initialPathway = useMemo(() => {
    const query = path.split('?')[1]
    const value = new URLSearchParams(query ?? '').get('pathway')
    return PATHWAY_ORDER.includes(value as Pathway) ? (value as Pathway) : 'upper'
  }, [path])

  const [tab, setTab] = useState<'pathways' | 'analytics'>('pathways')
  const [pathway, setPathway] = useState<Pathway>(initialPathway)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<SkillView | null>(null)
  const [targets, setTargets] = useState({ sets: 3, reps: 0, hold: 0 })
  const [busy, setBusy] = useState(false)
  const [analytics, setAnalytics] = useState<Analytics | null>(null)
  const [analyticsError, setAnalyticsError] = useState('')
  const [exerciseId, setExerciseId] = useState('')
  const [history, setHistory] = useState<HistoryResponse | null>(null)

  useEffect(() => setPathway(initialPathway), [initialPathway])

  useEffect(() => {
    if (tab !== 'analytics' || analytics) return
    void (async () => {
      try {
        setAnalytics(await api<Analytics>(withUserTime('/api/analytics')))
      } catch (error) {
        setAnalyticsError(error instanceof Error ? error.message : 'Could not load analytics.')
      }
    })()
  }, [tab, analytics])

  const skillViews = data.skills.filter((view) => view.skill.pathway === pathway)
  const recoveryRecommended = data.journey.recommendation.kind === 'recovery'

  async function practise(view: SkillView) {
    if (data.activeSession) {
      navigate('/train')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(withUserTime('/api/sessions'), { json: { kind: 'skill', skillId: view.skill.id, overrideRecovery: recoveryRecommended } })
      await refresh(true)
      navigate('/train')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start skill practice.')
    } finally {
      setBusy(false)
    }
  }

  async function act(view: SkillView, action: string, extra?: Record<string, unknown>) {
    setBusy(true)
    setError('')
    try {
      await api(`/api/skills/${view.skill.id}/progress`, { json: { action, ...extra } })
      await refresh(true)
      setAdjusting(null)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update progression.')
    } finally {
      setBusy(false)
    }
  }

  async function loadHistory(id: string) {
    return api<HistoryResponse>(`/api/exercises/${id}/history`)
  }

  useEffect(() => {
    if (!exerciseId) return
    let live = true
    void (async () => {
      try {
        const next = await loadHistory(exerciseId)
        if (live) setHistory(next)
      } catch {
        if (live) setHistory(null)
      }
    })()
    return () => {
      live = false
    }
  }, [exerciseId])

  const progress = data.dashboard.pathways.find((entry) => entry.pathway === pathway)

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>Development paths</h1>
          <p>
            Progression is measured by cleared variations and logged performance — never by a
            composite “fitness score”.
          </p>
        </div>
        <div className="segmented" role="tablist" aria-label="Pathways or analytics">
          <button role="tab" aria-selected={tab === 'pathways'} className={tab === 'pathways' ? 'is-active' : ''} onClick={() => setTab('pathways')}>
            Pathways
          </button>
          <button role="tab" aria-selected={tab === 'analytics'} className={tab === 'analytics' ? 'is-active' : ''} onClick={() => setTab('analytics')}>
            Analytics
          </button>
        </div>
      </header>

      {tab === 'pathways' ? (
        <>
          <div className="pathway-tabs" role="tablist" aria-label="Pathway">
            {PATHWAY_ORDER.map((key) => {
              const entry = data.dashboard.pathways.find((item) => item.pathway === key)
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={pathway === key}
                  className={`pathway-tab ${pathway === key ? 'is-active' : ''}`}
                  onClick={() => setPathway(key)}
                >
                  <span className="eyebrow">{PATHWAYS[key].short}</span>
                  <strong>{entry ? percent(entry.cleared, entry.total) : 0}%</strong>
                  <Meter value={entry?.cleared ?? 0} max={entry?.total ?? 1} height={4} />
                </button>
              )
            })}
          </div>

          <Panel
            eyebrow={PATHWAYS[pathway].short}
            title={PATHWAYS[pathway].name}
            action={
              progress && (
                <div className="row">
                  <Chip tone="muted">{progress.cleared}/{progress.total} variations</Chip>
                  <Chip tone={progress.trend >= 0 ? 'accent' : 'warn'}>
                    {progress.trend >= 0 ? '+' : ''}
                    {progress.trend}% sets / 30d
                  </Chip>
                </div>
              )
            }
          >
            <p className="muted max-copy">{PATHWAYS[pathway].description}</p>
            <div className="focus-chips">
              {PATHWAYS[pathway].focus.map((focus) => (
                <Chip key={focus} tone="muted">
                  {focus}
                </Chip>
              ))}
            </div>
          </Panel>

          <div className="skill-list">
            {skillViews.map((view) => {
              const status = STATUS_COPY[view.recommendation.status]
              const isOpen = expanded === view.skill.id
              return (
                <article key={view.skill.id} className={`skill-card ${isOpen ? 'is-open' : ''}`}>
                  <button className="skill-card__head" onClick={() => setExpanded(isOpen ? null : view.skill.id)} aria-expanded={isOpen}>
                    <div className="skill-card__title">
                      <span className="eyebrow">{view.skill.name}</span>
                      <strong>{view.currentExercise.name}</strong>
                      <span className="muted">{view.skill.summary}</span>
                    </div>
                    <div className="skill-card__meta">
                      <Chip tone={status.tone}>{status.label}</Chip>
                      <span className="mono muted">
                        {view.position}/{view.chainLength}
                      </span>
                      <Icon name="chevron" size={16} className={isOpen ? 'is-rotated' : ''} />
                    </div>
                  </button>
                  <Meter value={view.position} max={view.chainLength} height={5} />

                  {isOpen && (
                    <div className="skill-card__body">
                      <ExerciseDemonstration exercise={view.currentExercise} />
                      <div className="skill-cols">
                        <div>
                          <span className="eyebrow">Recommendation</span>
                          <p>{view.recommendation.message}</p>
                          <ul className="reason-list">
                            {view.recommendation.reasons.map((reason) => (
                              <li key={reason}>{reason}</li>
                            ))}
                          </ul>
                          <div className="row">
                            <Chip tone="muted">Confidence {view.recommendation.confidence}%</Chip>
                            {view.recommendation.suggestedTargets && (
                              <Chip tone="muted">
                                Suggested: {view.recommendation.suggestedTargets.sets} ×{' '}
                                {view.recommendation.suggestedTargets.hold
                                  ? `${view.recommendation.suggestedTargets.hold}s`
                                  : `${view.recommendation.suggestedTargets.reps ?? '—'} reps`}
                              </Chip>
                            )}
                          </div>
                        </div>
                        <div>
                          <span className="eyebrow">Current target</span>
                          <p className="mono">
                            {view.state.targetSets} sets ×{' '}
                            {view.state.targetHold ? `${view.state.targetHold}s` : `${view.state.targetReps ?? '—'} reps`}
                          </p>
                          <span className="eyebrow">Best measured</span>
                          <p className="mono">
                            {view.state.bestHold ? `${view.state.bestHold}s hold` : ''}
                            {view.state.bestHold && view.state.bestReps ? ' · ' : ''}
                            {view.state.bestReps ? `${view.state.bestReps} reps` : ''}
                            {!view.state.bestHold && !view.state.bestReps ? 'No sets logged yet' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="chain">
                        {view.skill.chain.map((exerciseId, chainIndex) => {
                          const exercise = exerciseById(exerciseId)
                          const state =
                            chainIndex < view.position - 1
                              ? 'cleared'
                              : chainIndex === view.position - 1
                                ? 'current'
                                : 'locked'
                          return (
                            <div key={exerciseId} className={`chain__item is-${state}`}>
                              <span className="chain__dot" aria-hidden="true">
                                {state === 'cleared' ? <Icon name="check" size={11} /> : chainIndex + 1}
                              </span>
                              <div>
                                <strong>{exercise?.name ?? exerciseId}</strong>
                                <span className="muted">
                                  Difficulty {exercise?.difficulty} · {exercise?.category}
                                  {exercise?.optional ? ' · optional equipment' : ''}
                                </span>
                              </div>
                              {state === 'current' && <Chip tone="accent">Now</Chip>}
                            </div>
                          )
                        })}
                      </div>

                      {view.history.length > 0 && (
                        <div className="skill-history">
                          <span className="eyebrow">Recent sessions at this variation</span>
                          <ul>
                            {view.history.slice(0, 5).map((point) => (
                              <li key={point.date}>
                                <span>{formatDate(point.date)}</span>
                                <span className="mono">
                                  {point.bestHold ? `${point.bestHold}s` : `${point.bestReps} reps`} × {point.sets}
                                </span>
                                <span className="muted">
                                  {point.difficulty ? `difficulty ${point.difficulty}/5` : 'unrated'}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="skill-actions">
                        <Button variant="outline" size="sm" icon="play" disabled={busy || data.journey.workedOutToday} onClick={() => void practise(view)}>
                          {data.activeSession ? 'Resume workout' : recoveryRecommended ? 'Practise variation anyway' : 'Practise this variation'}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          icon="arrow"
                          disabled={busy || view.recommendation.status !== 'ready' || !view.recommendation.nextExerciseId}
                          onClick={() => void act(view, 'accept')}
                        >
                          Accept progression
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => void act(view, 'stay')} disabled={busy}>
                          Stay here
                        </Button>
                        <Button
                          variant="quiet"
                          size="sm"
                          onClick={() => void act(view, 'repeat-previous')}
                          disabled={busy || view.position === 1}
                        >
                          Repeat previous
                        </Button>
                        <Button
                          variant="quiet"
                          size="sm"
                          onClick={() => void act(view, 'choose-easier')}
                          disabled={busy || view.position === 1}
                        >
                          Choose easier
                        </Button>
                        <Button
                          variant="quiet"
                          size="sm"
                          icon="info"
                          onClick={() => void act(view, 'discomfort')}
                          disabled={busy}
                        >
                          Report discomfort
                        </Button>
                        <Button
                          variant="quiet"
                          size="sm"
                          icon="edit"
                          onClick={() => {
                            setAdjusting(view)
                            setTargets({
                              sets: view.state.targetSets,
                              reps: view.state.targetReps ?? 0,
                              hold: view.state.targetHold ?? 0,
                            })
                          }}
                        >
                          Adjust targets
                        </Button>
                      </div>
                      {view.skill.id === 'handstand' && (
                        <Notice tone="warn" title="Handstand safety">
                          Never practise handstands to exhaustion or without a clear landing space. Wall
                          support is required until you can exit safely. Freestanding work is optional and
                          never a milestone.
                        </Notice>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        </>
      ) : (
        <AnalyticsTab
          analytics={analytics}
          error={analyticsError}
          exerciseId={exerciseId}
          history={history}
          onSelectExercise={setExerciseId}
        />
      )}

      <Modal
        open={Boolean(adjusting)}
        onClose={() => setAdjusting(null)}
        title="Adjust targets"
        eyebrow={adjusting?.currentExercise.name}
        footer={
          <div className="row row--end">
            <Button variant="quiet" onClick={() => setAdjusting(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => {
                if (!adjusting) return
                void act(adjusting, 'adjust-targets', {
                  targets: {
                    sets: targets.sets,
                    reps: targets.reps || null,
                    hold: targets.hold || null,
                  },
                })
              }}
            >
              Save targets
            </Button>
          </div>
        }
      >
        <p className="muted">
          Targets are yours to set. Choose something you can repeat with clean form across three
          sessions — not a one-off maximum.
        </p>
        <div className="set-form">
          <Field label="Sets">
            <input
              type="number"
              min={1}
              max={10}
              value={targets.sets}
              onChange={(event) => setTargets({ ...targets, sets: Number(event.target.value) || 1 })}
            />
          </Field>
          <Field label="Repetitions" hint="0 for hold-only work">
            <input
              type="number"
              min={0}
              max={500}
              value={targets.reps}
              onChange={(event) => setTargets({ ...targets, reps: Number(event.target.value) || 0 })}
            />
          </Field>
          <Field label="Hold (seconds)" hint="0 for repetition work">
            <input
              type="number"
              min={0}
              max={3600}
              value={targets.hold}
              onChange={(event) => setTargets({ ...targets, hold: Number(event.target.value) || 0 })}
            />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

function AnalyticsTab({
  analytics,
  error,
  exerciseId,
  history,
  onSelectExercise,
}: {
  analytics: Analytics | null
  error: string
  exerciseId: string
  history: HistoryResponse | null
  onSelectExercise: (id: string) => void
}) {
  if (error) return <Notice tone="danger">{error}</Notice>
  if (!analytics) return <Loading label="Reading your logged data" />

  const weekData = analytics.weekly.map((week) => ({
    label: formatDate(new Date(`${week.week}T12:00:00`).getTime()),
    value: week.sessions,
  }))
  const repsData = analytics.weekly.map((week) => ({
    label: formatDate(new Date(`${week.week}T12:00:00`).getTime()),
    value: week.reps,
  }))
  const holdData = analytics.weekly.map((week) => ({
    label: formatDate(new Date(`${week.week}T12:00:00`).getTime()),
    value: week.holdSeconds,
  }))

  return (
    <div className="stack">
      <div className="stat-grid">
        <Stat label="Exercises tracked" value={analytics.exerciseCount} icon="book" />
        <Stat label="Sessions / 8 weeks" value={analytics.weekly.reduce((total, week) => total + week.sessions, 0)} icon="bolt" />
        <Stat label="Total reps / 30d" value={Object.values(analytics.repsByPathway).reduce((a, b) => a + b, 0)} icon="paths" />
        <Stat label="Hold time / 30d" value={formatDuration(Object.values(analytics.holdSecondsByPathway).reduce((a, b) => a + b, 0))} icon="clock" />
      </div>

      <div className="dash-grid">
        <Panel eyebrow="Measured" title="Sessions per week">
          <BarChart data={weekData} height={160} />
        </Panel>
        <Panel eyebrow="Measured" title="Repetitions per week">
          <LineChart data={repsData} height={190} unit=" reps" />
        </Panel>
      </div>

      <Panel eyebrow="Measured" title="Hold seconds per week">
        <LineChart data={holdData} height={190} unit="s" />
        <p className="fine-print">
          Only sets saved during completed sessions are counted. In-progress or cancelled sessions
          never contribute.
        </p>
      </Panel>

      <div className="dash-grid">
        <Panel eyebrow="Pathways" title="Where you are improving">
          <ul className="pathway-list">
            {analytics.pathways.map((entry) => (
              <li key={entry.pathway} className="pathway-row pathway-row--static">
                <div className="pathway-row__top">
                  <span>{PATHWAYS[entry.pathway].name}</span>
                  <span className={`mono ${entry.trend >= 0 ? 'accent' : 'warn-text'}`}>
                    {entry.trend >= 0 ? '+' : ''}
                    {entry.trend}%
                  </span>
                </div>
                <Meter value={entry.cleared} max={entry.total} height={5} />
                <span className="muted mono">
                  {entry.sessionsLast30} sessions · {entry.setsLast30} sets in 30 days
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel eyebrow="Distribution" title="Measured work by pathway">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Pathway</th>
                <th scope="col">Reps</th>
                <th scope="col">Hold</th>
              </tr>
            </thead>
            <tbody>
              {PATHWAY_ORDER.map((pathway) => (
                <tr key={pathway}>
                  <th scope="row">{PATHWAYS[pathway].short}</th>
                  <td className="mono">{analytics.repsByPathway[pathway].toLocaleString()}</td>
                  <td className="mono">{formatDuration(analytics.holdSecondsByPathway[pathway])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="fine-print">
            Some pathways may appear less often in your recent workouts. This is measured
            volume, not a judgement of fitness.
          </p>
        </Panel>
      </div>

      <Panel eyebrow="Exercise history" title="Look at one exercise">
        <div className="history-picker">
          <Field label="Exercise">
            <select value={exerciseId} onChange={(event) => onSelectExercise(event.target.value)}>
              <option value="">Choose an exercise…</option>
              {analytics.exercises.map((exercise) => (
                <option key={exercise.exerciseId} value={exercise.exerciseId}>
                  {exercise.name} ({exercise.sessions} sessions)
                </option>
              ))}
            </select>
          </Field>
          {history && (
            <div className="history-meta">
              <Chip tone="muted">{history.points.length} sessions</Chip>
              <Chip tone="muted">
                Best {Math.max(...history.points.map((point) => (point.bestHold ? point.bestHold : point.bestReps)), 0)}
                {history.points[0]?.bestHold ? 's' : ' reps'}
              </Chip>
            </div>
          )}
        </div>

        {!exerciseId ? (
          <Empty icon="paths" title="Pick an exercise" message="See its complete performance history, measured set by set." />
        ) : !history ? (
          <Loading label="Loading history" />
        ) : !history.points.length ? (
          <Empty title="No history yet" message="Complete a session with this exercise to build the chart." />
        ) : (
          <>
            <LineChart
              data={[...history.points].reverse().map((point) => ({
                label: formatDate(point.date),
                value: point.bestHold || point.bestReps,
              }))}
              unit={history.points[0]?.bestHold ? 's' : ' reps'}
              height={220}
            />
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Sets</th>
                  <th scope="col">Best</th>
                  <th scope="col">Difficulty</th>
                  <th scope="col">Form</th>
                </tr>
              </thead>
              <tbody>
                {history.points.slice(0, 10).map((point) => (
                  <tr key={`${point.date}-${point.sets}`}>
                    <th scope="row">{formatDate(point.date)}</th>
                    <td>{point.sets}</td>
                    <td className="mono">{point.bestHold ? `${point.bestHold}s` : `${point.bestReps} reps`}</td>
                    <td>{point.difficulty ? `${point.difficulty}/5` : '—'}</td>
                    <td>{point.form ? `${point.form}/5` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="fine-print">
              Difficulty and form are subjective self-ratings. Repetitions and hold seconds are measured
              values. They are shown separately for that reason.
            </p>
          </>
        )}
      </Panel>
    </div>
  )
}

