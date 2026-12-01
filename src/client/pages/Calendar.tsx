import { useEffect, useState } from 'react'
import { WEEKDAYS } from '../../shared/program'
import type { Bootstrap, JourneyCalendarDay } from '../../shared/types'
import { Icon } from '../components/icons'
import { Button, Chip, Loading, Panel, Stat } from '../components/ui'
import { useApp } from '../context'
import { api, dateFromKey, formatDuration, localTodayKey, withUserTime } from '../lib'

const statusLabels = {
  completed: 'Workout logged',
  active: 'Workout in progress',
  rest: 'Recovery logged',
  open: 'No activity logged',
}

function monthLabel(key: string): string {
  return dateFromKey(`${key}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

function shiftMonth(key: string, delta: number): string {
  const date = dateFromKey(`${key}-01`)
  date.setMonth(date.getMonth() + delta)
  return localTodayKey(date).slice(0, 7)
}

export function CalendarView({ data }: { data: Bootstrap }) {
  const { setError, navigate } = useApp()
  const today = localTodayKey()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [days, setDays] = useState<JourneyCalendarDay[] | null>(null)
  const [selected, setSelected] = useState(today)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setDays(null)
    setFailed(false)
    void api<{ days: JourneyCalendarDay[] }>(withUserTime(`/api/calendar?month=${month}`), { signal: controller.signal })
      .then((response) => setDays(response.days))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setFailed(true)
        setError(error instanceof Error ? error.message : 'Could not load the calendar.')
      })
    return () => controller.abort()
  }, [month, setError])

  const selectedDay = days?.find((day) => day.date === selected)
  const firstWeekday = (days?.[0]?.weekday ?? 1) - 1
  const completedThisMonth = days?.filter((day) => day.status === 'completed').length
  const recoveryThisMonth = days?.filter((day) => day.status === 'rest').length

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>Training calendar</h1>
          <p>See the workouts and recovery days you logged. Your next programme day is the same whenever you return.</p>
        </div>
        <div className="row">
          <Button variant="quiet" size="sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
            <Icon name="chevron" size={16} className="flip" />
          </Button>
          <span className="month-label" aria-live="polite">{monthLabel(month)}</span>
          <Button variant="quiet" size="sm" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">
            <Icon name="chevron" size={16} />
          </Button>
        </div>
      </header>

      <div className="stat-grid stat-grid--four">
        <Stat label="Active days" value={completedThisMonth ?? '—'} note="this month" icon="check" accent />
        <Stat label="Recovery days" value={recoveryThisMonth ?? '—'} note="this month" icon="heart" />
        <Stat label="Programme" value={`${data.journey.completed}/${data.journey.total}`} note="workouts completed" icon="paths" />
        <Stat label="Weekly goal" value={`${data.dashboard.week.completedDays}/${data.dashboard.week.goalDays}`} note="active days this week" icon="target" />
      </div>

      {!days ? (!failed && <Loading label="Loading calendar" />) : (
        <Panel className="calendar-panel">
          <div className="calendar" aria-label={`${monthLabel(month)} calendar`}>
            {WEEKDAYS.map((day) => (
              <div key={day} className="calendar__weekday">{day.slice(0, 3)}</div>
            ))}
            {Array.from({ length: firstWeekday }).map((_, index) => (
              <div key={index} className="calendar__blank" aria-hidden="true" />
            ))}
            {days.map((day) => {
              const programmeDay = day.sessions.find((session) => session.programmeDay)?.programmeDay
              return (
                <button
                  key={day.date}
                  type="button"
                  className={`calendar__day is-${day.status} ${selected === day.date ? 'is-selected' : ''} ${today === day.date ? 'is-today' : ''}`}
                  onClick={() => setSelected(day.date)}
                  aria-label={`${day.date}, ${statusLabels[day.status]}${programmeDay ? `, Day ${programmeDay}` : ''}`}
                  aria-current={today === day.date ? 'date' : undefined}
                  aria-pressed={selected === day.date}
                >
                  <span className="calendar__number">{Number(day.date.slice(-2))}</span>
                  {programmeDay && <span className="calendar__plan">Day {programmeDay}</span>}
                  {day.status !== 'open' && <span className="calendar__session" aria-hidden="true"><Icon name={day.status === 'rest' ? 'heart' : day.status === 'active' ? 'clock' : 'check'} size={13} /></span>}
                </button>
              )
            })}
          </div>
          <div className="calendar__legend">
            <span><Icon name="check" size={14} /> Workout</span>
            <span><Icon name="clock" size={14} /> In progress</span>
            <span><Icon name="heart" size={14} /> Recovery</span>
          </div>
        </Panel>
      )}

      {selectedDay && (
        <Panel eyebrow={selectedDay.date} title={statusLabels[selectedDay.status]}>
          {selectedDay.sessions.length > 0 && (
            <ul className="session-list">
              {selectedDay.sessions.map((session) => (
                <li key={session.id}>
                  <div>
                    <strong>{session.dayName}</strong>
                    {session.durationSeconds > 0 && <span className="muted">{formatDuration(session.durationSeconds)}</span>}
                  </div>
                  {session.programmeDay && <Chip tone="accent">Day {session.programmeDay} completed</Chip>}
                </li>
              ))}
            </ul>
          )}
          {selectedDay.status === 'active' ? (
            <Button variant="primary" icon="play" onClick={() => navigate('/train')}>Resume workout</Button>
          ) : selectedDay.date === today && (
            <Button variant="outline" onClick={() => navigate('/')}>View today’s workout</Button>
          )}
        </Panel>
      )}
    </div>
  )
}
