import { useEffect, useState } from 'react'
import { WEEKDAYS } from '../../shared/program'
import type { Bootstrap, Schedule } from '../../shared/types'
import { Icon } from '../components/icons'
import { Button, Chip, Loading, Meter, Notice, Panel, Stat } from '../components/ui'
import { useApp } from '../context'
import { api, formatDuration, localTodayKey, withUserTime } from '../lib'

type CalendarDay = {
  date: string
  weekday: number
  planDayIndex: number
  planName: string | null
  sessions: { id: string; dayIndex: number; dayName: string; durationSeconds: number; xp: number }[]
  status: 'completed' | 'planned' | 'rest' | 'missed' | 'active'
  rescheduled: boolean
}

function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number)
  return new Date(year!, month! - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })
}

function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split('-').map(Number)
  const date = new Date(year!, month! - 1 + delta, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function CalendarView({ data }: { data: Bootstrap }) {
  const { refresh, setError, navigate } = useApp()
  const [month, setMonth] = useState(localTodayKey().slice(0, 7))
  const [days, setDays] = useState<CalendarDay[] | null>(null)
  const [selected, setSelected] = useState<string | null>(localTodayKey())
  const [schedule, setSchedule] = useState<Schedule>(data.plan.schedule)
  const [saving, setSaving] = useState(false)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    let live = true
    setDays(null)
    void (async () => {
      try {
        const response = await api<{ days: CalendarDay[] }>(
          withUserTime(`/api/calendar?month=${month}`),
        )
        if (live) setDays(response.days)
      } catch (error) {
        if (live) setError(error instanceof Error ? error.message : 'Could not load the calendar.')
      }
    })()
    return () => {
      live = false
    }
  }, [month, setError])

  useEffect(() => setSchedule(data.plan.schedule), [data.plan.schedule])

  const selectedDay = days?.find((day) => day.date === selected) ?? null
  const firstWeekday = days?.length
    ? (new Date(`${days[0]!.date}T12:00:00`).getDay() + 6) % 7
    : 0
  const completedThisMonth = days?.filter((day) => day.status === 'completed').length ?? 0
  const missedThisMonth = days?.filter((day) => day.status === 'missed').length ?? 0

  async function saveSchedule() {
    setSaving(true)
    setError('')
    try {
      await api('/api/plan/schedule', { method: 'PUT', json: { schedule } })
      await refresh(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the schedule.')
    } finally {
      setSaving(false)
    }
  }

  async function startDay(dayIndex: number) {
    setStarting(true)
    setError('')
    try {
      await api('/api/sessions', { json: { dayIndex } })
      await refresh(true)
      navigate('/train')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the session.')
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <span className="eyebrow">Schedule</span>
          <h1>Training calendar</h1>
          <p>
            The five-day split is the default. Missed sessions stay missed — they are never pushed
            into recovery days automatically.
          </p>
        </div>
        <div className="row">
          <Button variant="quiet" size="sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
            <Icon name="chevron" size={16} className="flip" />
          </Button>
          <span className="month-label">{monthLabel(month)}</span>
          <Button variant="quiet" size="sm" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">
            <Icon name="chevron" size={16} />
          </Button>
        </div>
      </header>

      <div className="stat-grid stat-grid--four">
        <Stat label="Completed" value={completedThisMonth} note="this month" icon="check" accent />
        <Stat label="Missed" value={missedThisMonth} note="scheduled days" icon="info" />
        <Stat label="Current streak" value={data.dashboard.streak} note="days kept" icon="flame" />
        <Stat label="Weekly goal" value={`${data.dashboard.week.completedDays}/${data.plan.weeklyGoal}`} note="this week" icon="target" />
      </div>

      {!days ? (
        <Loading label="Loading calendar" />
      ) : (
        <Panel className="calendar-panel">
          <div className="calendar" role="grid" aria-label={`${monthLabel(month)} calendar`}>
            {WEEKDAYS.map((day) => (
              <div key={day} className="calendar__weekday" role="columnheader">
                {day.slice(0, 3)}
              </div>
            ))}
            {Array.from({ length: firstWeekday }).map((_, index) => (
              <div key={`blank-${index}`} className="calendar__blank" />
            ))}
            {days.map((day) => {
              const number = Number(day.date.slice(-2))
              const isToday = day.date === localTodayKey()
              return (
                <button
                  key={day.date}
                  role="gridcell"
                  className={`calendar__day is-${day.status} ${selected === day.date ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
                  onClick={() => setSelected(day.date)}
                  aria-label={`${day.date}: ${day.status}${day.planName ? `, ${day.planName}` : ''}`}
                >
                  <span className="calendar__number">{number}</span>
                  {day.planName && (
                    <span className="calendar__plan">{day.planName.split('—')[1]?.trim() ?? day.planName}</span>
                  )}
                  {day.sessions.length > 0 && (
                    <span className="calendar__session">
                      <Icon name="check" size={11} /> {day.sessions.length}
                    </span>
                  )}
                  {day.rescheduled && <span className="calendar__flag">moved</span>}
                </button>
              )
            })}
          </div>
          <div className="calendar__legend">
            <span><i className="dot dot--accent" /> completed</span>
            <span><i className="dot dot--line" /> planned</span>
            <span><i className="dot dot--warn" /> missed</span>
            <span><i className="dot dot--grey" /> recovery</span>
          </div>
        </Panel>
      )}

      {selectedDay && (
        <Panel
          eyebrow={selectedDay.date}
          title={selectedDay.planName ?? (selectedDay.weekday > 5 ? 'Recovery day' : 'Rest day')}
          action={<Chip tone={selectedDay.status === 'completed' ? 'accent' : selectedDay.status === 'missed' ? 'warn' : 'muted'}>{selectedDay.status}</Chip>}
        >
          {selectedDay.sessions.length > 0 ? (
            <ul className="session-list">
              {selectedDay.sessions.map((session) => (
                <li key={session.id}>
                  <div>
                    <strong>{session.dayName}</strong>
                    <span className="muted">
                      {formatDuration(session.durationSeconds)} · {session.xp} XP
                    </span>
                  </div>
                  <Chip tone="accent">Logged</Chip>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              {selectedDay.status === 'missed'
                ? 'This scheduled session was not completed. It stays in the record as missed — no guilt mechanic, no forced make-up day.'
                : 'No session logged for this date.'}
            </p>
          )}
          <div className="row">
            <Button
              variant="primary"
              icon="play"
              loading={starting}
              onClick={() => void startDay(selectedDay.planDayIndex || 1)}
            >
              {selectedDay.sessions.length ? 'Train another session' : 'Start this day'}
            </Button>
            <Button variant="quiet" onClick={() => navigate('/train')}>
              Choose a different day
            </Button>
          </div>
        </Panel>
      )}

      <Panel eyebrow="Weekly template" title="Customise training days">
        <div className="schedule-editor">
          {WEEKDAYS.map((label, index) => {
            const key = String(index + 1)
            return (
              <label key={key} className="schedule-row">
                <span>{label}</span>
                <select
                  value={schedule[key] ?? 0}
                  onChange={(event) => setSchedule({ ...schedule, [key]: Number(event.target.value) })}
                >
                  <option value={0}>Recovery</option>
                  {data.plan.days.map((day) => (
                    <option key={day.index} value={day.index}>
                      {day.name.replace(`Day ${day.index} — `, `Day ${day.index}: `)}
                    </option>
                  ))}
                </select>
              </label>
            )
          })}
        </div>
        <div className="schedule-summary">
          <Meter
            value={WEEKDAYS.filter((_, index) => (schedule[String(index + 1)] ?? 0) > 0).length}
            max={7}
            label="Training days per week"
            showValue
          />
        </div>
        <Notice tone="info">
          Scheduling the same day twice in a week is allowed. Changing days never deletes completed
          history.
        </Notice>
        <Button variant="primary" onClick={() => void saveSchedule()} loading={saving}>
          Save weekly template
        </Button>
      </Panel>
    </div>
  )
}
