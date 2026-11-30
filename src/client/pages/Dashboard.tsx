import { useState } from 'react'
import type { Bootstrap } from '../../shared/types'
import { EASY_WALK_ID } from '../../shared/program'
import { Icon } from '../components/icons'
import { BarChart } from '../components/charts'
import { Button, Chip, Empty, Meter, Panel, Ring } from '../components/ui'
import { useApp } from '../context'
import { api, formatDuration, percent, relativeDays } from '../lib'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 5) return 'Still awake'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function DashboardView({ data }: { data: Bootstrap }) {
  const { navigate, refresh, setError } = useApp()
  const [starting, setStarting] = useState(false)
  const dashboard = data.dashboard
  const { level, today } = dashboard

  async function startSession(dayIndex: number) {
    if (today.activeSessionId) {
      navigate('/train')
      return
    }
    setStarting(true)
    setError('')
    try {
      await api('/api/sessions', { json: { dayIndex } })
      await refresh(true)
      navigate('/train')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the workout.')
    } finally {
      setStarting(false)
    }
  }

  const weeklyBars = [
    { label: 'Sessions', value: dashboard.week.sessions },
    { label: 'Days', value: dashboard.week.completedDays },
    { label: 'Minutes', value: dashboard.week.minutes },
    { label: 'Streak', value: dashboard.streak },
  ]

  return (
    <div className="stack">
      <section className="status-hero">
        <div className="status-hero__glow" aria-hidden="true" />
        <div className="status-hero__main">
          <span className="eyebrow">
            <span className="pulse-dot" aria-hidden="true" /> Today's check-in
          </span>
          <h1>
            {greeting()}, {dashboard.profile.displayName}.
          </h1>
          <p className="status-hero__sub">
            {today.completedToday
              ? 'Today is logged. Recovery is now part of the work.'
              : today.isRestDay
                ? 'A scheduled recovery day. Mobility and sleep are training too.'
                : 'Your next session is short and gentle. Start where you are and keep every rep easy to control.'}
          </p>
          <div className="status-hero__meta">
            <Chip tone="accent" icon="flame">
              {dashboard.streak} day streak
            </Chip>
            <Chip tone="muted" icon="target">
              {dashboard.totalWorkouts} sessions logged
            </Chip>
          </div>
        </div>

        <div className="level-block">
          <div className="level-hex">
            <span className="level-hex__rank">{level.rank}</span>
            <span className="level-hex__label">rank</span>
          </div>
          <div className="level-block__info">
            <div className="level-block__row">
              <span className="eyebrow">Fitness level</span>
              <strong className="level-block__number">{level.level}</strong>
            </div>
            <Meter
              value={level.into}
              max={level.needed}
              label={`${level.into} / ${level.needed} XP to level ${level.level + 1}`}
              height={8}
            />
            <span className="mono muted">{dashboard.level.xp.toLocaleString()} lifetime XP</span>
          </div>
        </div>
      </section>

      <div className="dash-grid">
                  <Panel eyebrow="Today's plan" title={today.dayName}
          className="dash-today"
          glow
          action={
            <Chip tone={today.isRestDay || today.completedToday ? 'muted' : 'accent'}>
              {today.activeSessionId
                ? 'In progress'
                : today.completedToday
                  ? 'Completed'
                  : today.isRestDay
                    ? 'Recovery'
                    : 'Scheduled'}
            </Chip>
          }
        >
          <div className="today-body">
            {today.isRestDay ? (
              <div className="rest-block">
                <span className="rest-block__icon">
                  <Icon name="heart" size={22} />
                </span>
                <div>
                  <h3>Recover on purpose</h3>
                  <p>
                    Walk, breathe, do gentle mobility. No hard sets today. If you feel good, you can
                    still train — but the plan does not demand it.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <p className="muted">About {today.exerciseMinutes} min of exercise, including warm-up, followed by an easy walk.</p>
                <div className="today-exercises">
                  {today.exercises.map((exercise) => (
                    <div key={exercise.exerciseId} className="today-exercise">
                      <span>{exercise.name}</span>
                      <span className="mono muted">
                        {exercise.exerciseId === EASY_WALK_ID && exercise.hold
                          ? formatDuration(exercise.hold)
                          : `${exercise.sets} × ${exercise.hold ? formatDuration(exercise.hold) : exercise.reps ?? '—'}${exercise.eachSide ? ' / side' : ''}`}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="today-actions">
                  <Button
                    size="lg"
                    variant="primary"
                    icon="play"
                    loading={starting}
                    onClick={() => void startSession(today.dayIndex)}
                  >
                    {today.activeSessionId
                      ? 'Resume workout'
                      : today.completedToday
                        ? 'Train again'
                        : 'Start workout'}
                  </Button>
                  <Button variant="quiet" onClick={() => navigate('/train')}>
                    Change day
                  </Button>
                </div>
              </>
            )}
            {today.isRestDay && (
              <Button variant="outline" icon="bolt" onClick={() => navigate('/train')}>
                Browse training days
              </Button>
            )}
          </div>
        </Panel>

        <Panel eyebrow="This week" title="Consistency" className="dash-week">
          <div className="week-head">
            <Ring
              value={percent(dashboard.week.completedDays, dashboard.week.goalDays)}
              size={92}
              center={
                <span className="ring__count">
                  {dashboard.week.completedDays}
                  <small>/{dashboard.week.goalDays}</small>
                </span>
              }
            />
            <div className="week-copy">
              <p>
                {dashboard.week.completedDays >= dashboard.week.goalDays
                  ? 'Weekly target met. Extra sessions are optional, not required.'
                  : `${dashboard.week.goalDays - dashboard.week.completedDays} scheduled day${
                      dashboard.week.goalDays - dashboard.week.completedDays === 1 ? '' : 's'
                    } left this week.`}
              </p>
              <span className="mono muted">
                {dashboard.week.minutes} min trained · best streak {dashboard.bestStreak} days
              </span>
            </div>
          </div>
          <BarChart data={weeklyBars} height={110} />
        </Panel>
      </div>

      <div className="dash-grid">
                  <Panel eyebrow="Weekly challenge" title="This week's challenge"
          action={
            <Button variant="quiet" size="sm" onClick={() => navigate('/achievements')}>
              Achievements
            </Button>
          }
        >
          {dashboard.weeklyChallenge ? (
            <div className="quest">
              <span className="quest__icon">
                <Icon name="spark" size={20} />
              </span>
              <h3>{dashboard.weeklyChallenge.name}</h3>
              <p>{dashboard.weeklyChallenge.description}</p>
              <Meter
                value={dashboard.weeklyChallenge.progress}
                max={dashboard.weeklyChallenge.target}
                showValue
                label={dashboard.weeklyChallenge.unit}
                height={7}
              />
              <div className="quest__foot">
                <Chip tone={dashboard.weeklyChallenge.claimed ? 'accent' : 'muted'}>
                  {dashboard.weeklyChallenge.claimed ? 'Completed' : `${dashboard.weeklyChallenge.xp} XP`}
                </Chip>
              </div>
            </div>
          ) : (
            <Empty title="No quest this week" message="A new weekly challenge appears each week." />
          )}
        </Panel>

        <Panel
          eyebrow="History"
          title="Recent sessions"
          action={
            <Button variant="quiet" size="sm" onClick={() => navigate('/calendar')}>
              Calendar
            </Button>
          }
        >
          {dashboard.recentSessions.length ? (
            <ul className="session-list">
              {dashboard.recentSessions.map((session) => (
                <li key={session.id}>
                  <div>
                    <strong>{session.dayName}</strong>
                    <span className="muted">
                      {relativeDays(session.startedAt)} · {formatDuration(session.durationSeconds)}
                    </span>
                  </div>
                  <span className="mono accent">+{session.xpAwarded} XP</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="bolt" title="No sessions yet" message="Your first workout marks the beginning of the record." />
          )}
        </Panel>
      </div>

      <p className="fine-print">
        Level and XP reflect logged effort, not medical fitness. Measured sets and subjective ratings
        are always shown separately.
      </p>
    </div>
  )
}
