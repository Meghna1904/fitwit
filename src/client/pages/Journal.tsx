import { useState } from 'react'
import { RECOVERY_GUIDANCE } from '../../shared/xp'
import type { Bootstrap } from '../../shared/types'
import { Icon } from '../components/icons'
import {
  Button,
  Chip,
  Confirm,
  Empty,
  Field,
  Notice,
  Panel,
  Rating,
} from '../components/ui'
import { useApp } from '../context'
import { api, formatDate, localTodayKey } from '../lib'

export function JournalView({ data }: { data: Bootstrap }) {
  const { refresh, setError } = useApp()
  const [entry, setEntry] = useState({
    entryDate: localTodayKey(),
    energy: 3,
    sleep: 3,
    soreness: 2,
    difficulty: 3,
    notes: '',
  })
  const [advice, setAdvice] = useState('')
  const [busy, setBusy] = useState(false)
  const [measurement, setMeasurement] = useState({
    measuredAt: localTodayKey(),
    weightKg: '',
    waistCm: '',
    chestCm: '',
    armCm: '',
    thighCm: '',
    notes: '',
  })
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'journal' | 'measurement'; id: string } | null>(null)

  async function saveEntry() {
    setBusy(true)
    setError('')
    try {
      const response = await api<{ recovery: string }>('/api/journal', { json: entry })
      setAdvice(response.recovery)
      await refresh(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the journal entry.')
    } finally {
      setBusy(false)
    }
  }

  async function saveMeasurement() {
    setBusy(true)
    setError('')
    try {
      await api('/api/measurements', {
        json: {
          measuredAt: measurement.measuredAt,
          weightKg: measurement.weightKg ? Number(measurement.weightKg) : null,
          waistCm: measurement.waistCm ? Number(measurement.waistCm) : null,
          chestCm: measurement.chestCm ? Number(measurement.chestCm) : null,
          armCm: measurement.armCm ? Number(measurement.armCm) : null,
          thighCm: measurement.thighCm ? Number(measurement.thighCm) : null,
          notes: measurement.notes,
        },
      })
      setMeasurement({
        measuredAt: localTodayKey(),
        weightKg: '',
        waistCm: '',
        chestCm: '',
        armCm: '',
        thighCm: '',
        notes: '',
      })
      await refresh(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the measurement.')
    } finally {
      setBusy(false)
    }
  }

  async function removeItem() {
    if (!confirmDelete) return
    setBusy(true)
    try {
      const path =
        confirmDelete.kind === 'journal'
          ? `/api/journal/${confirmDelete.id}`
          : `/api/measurements/${confirmDelete.id}`
      await api(path, { method: 'DELETE' })
      setConfirmDelete(null)
      await refresh(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not delete that entry.')
    } finally {
      setBusy(false)
    }
  }

  const latest = data.journal[0]

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <span className="eyebrow">Recovery & journal</span>
          <h1>Listen to the body</h1>
          <p>
            Record how training actually felt. Recovery entries are reflections, not medical data, and
            none of this is a diagnosis.
          </p>
        </div>
      </header>

      <div className="dash-grid">
        <Panel eyebrow="Daily check-in" title="How did it feel?">
          <div className="set-form set-form--single">
            <Field label="Date">
              <input
                type="date"
                value={entry.entryDate}
                max={localTodayKey()}
                onChange={(event) => setEntry({ ...entry, entryDate: event.target.value })}
              />
            </Field>
          </div>
          <Rating label="Energy" value={entry.energy} onChange={(value) => setEntry({ ...entry, energy: value })} low="Empty" high="Fresh" />
          <Rating label="Sleep quality" value={entry.sleep} onChange={(value) => setEntry({ ...entry, sleep: value })} low="Poor" high="Excellent" />
          <Rating label="Muscle soreness" value={entry.soreness} onChange={(value) => setEntry({ ...entry, soreness: value })} low="None" high="High" />
          <Rating label="Workout difficulty" value={entry.difficulty} onChange={(value) => setEntry({ ...entry, difficulty: value })} low="Easy" high="Maximal" />
          <Field label="Recovery notes">
            <textarea
              rows={4}
              maxLength={2000}
              value={entry.notes}
              placeholder="Sleep, stress, joints that feel off, what you want to change next session…"
              onChange={(event) => setEntry({ ...entry, notes: event.target.value })}
            />
          </Field>
          <Button variant="primary" onClick={() => void saveEntry()} loading={busy}>
            Save check-in
          </Button>
          {advice && (
            <Notice tone="info" title="Suggested recovery">
              {advice}
            </Notice>
          )}
        </Panel>

        <div className="stack">
          <Panel eyebrow="Rest days" title="Guidance">
            <ul className="guidance-list">
              {RECOVERY_GUIDANCE.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <Notice tone="warn">
              Do not train through sharp pain, joint swelling or dizziness. Seek professional advice
              for persistent symptoms — this app cannot assess injuries.
            </Notice>
          </Panel>

          {latest && (
            <Panel eyebrow="Latest check-in" title={formatDate(latest.createdAt, 'long')}>
              <div className="rating-summary">
                {[
                  ['Energy', latest.energy],
                  ['Sleep', latest.sleep],
                  ['Soreness', latest.soreness],
                  ['Difficulty', latest.difficulty],
                ].map(([label, value]) => (
                  <div key={label as string}>
                    <span className="eyebrow">{label}</span>
                    <strong className="mono">{value}/5</strong>
                  </div>
                ))}
              </div>
              {latest.notes && <p className="muted">{latest.notes}</p>}
            </Panel>
          )}
        </div>
      </div>

      <div className="dash-grid">
        <Panel eyebrow="Body" title="Measurements (optional)">
          <div className="set-form">
            <Field label="Date">
              <input
                type="date"
                value={measurement.measuredAt}
                max={localTodayKey()}
                onChange={(event) => setMeasurement({ ...measurement, measuredAt: event.target.value })}
              />
            </Field>
            <Field label="Weight (kg)">
              <input
                type="number"
                step="0.1"
                value={measurement.weightKg}
                onChange={(event) => setMeasurement({ ...measurement, weightKg: event.target.value })}
              />
            </Field>
            <Field label="Waist (cm)">
              <input
                type="number"
                step="0.1"
                value={measurement.waistCm}
                onChange={(event) => setMeasurement({ ...measurement, waistCm: event.target.value })}
              />
            </Field>
            <Field label="Chest (cm)">
              <input
                type="number"
                step="0.1"
                value={measurement.chestCm}
                onChange={(event) => setMeasurement({ ...measurement, chestCm: event.target.value })}
              />
            </Field>
            <Field label="Arm (cm)">
              <input
                type="number"
                step="0.1"
                value={measurement.armCm}
                onChange={(event) => setMeasurement({ ...measurement, armCm: event.target.value })}
              />
            </Field>
            <Field label="Thigh (cm)">
              <input
                type="number"
                step="0.1"
                value={measurement.thighCm}
                onChange={(event) => setMeasurement({ ...measurement, thighCm: event.target.value })}
              />
            </Field>
          </div>
          <Field label="Note (optional)">
            <input
              type="text"
              maxLength={500}
              value={measurement.notes}
              placeholder="Morning, same scale, relaxed…"
              onChange={(event) => setMeasurement({ ...measurement, notes: event.target.value })}
            />
          </Field>
          <Button variant="outline" onClick={() => void saveMeasurement()} loading={busy}>
            Add measurement
          </Button>

          {data.measurements.length ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Weight</th>
                  <th scope="col">Waist</th>
                  <th scope="col">Chest</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {data.measurements.slice(0, 8).map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.measuredAt}</th>
                    <td className="mono">{row.weightKg ?? '—'}</td>
                    <td className="mono">{row.waistCm ?? '—'}</td>
                    <td className="mono">{row.chestCm ?? '—'}</td>
                    <td>
                      <button
                        className="table-action"
                        aria-label="Delete measurement"
                        onClick={() => setConfirmDelete({ kind: 'measurement', id: row.id })}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty icon="scale" title="No measurements yet" message="Optional. Track what helps you, ignore what does not." />
          )}
        </Panel>

        <Panel eyebrow="History" title="Journal entries">
          {data.journal.length ? (
            <ul className="journal-list">
              {data.journal.map((row) => (
                <li key={row.id}>
                  <div className="journal-list__head">
                    <strong>{row.entryDate}</strong>
                    <div className="row">
                      <Chip tone="muted">Energy {row.energy}/5</Chip>
                      <Chip tone="muted">Sleep {row.sleep}/5</Chip>
                      <Chip tone="muted">Soreness {row.soreness}/5</Chip>
                      <button
                        className="table-action"
                        aria-label="Delete journal entry"
                        onClick={() => setConfirmDelete({ kind: 'journal', id: row.id })}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                  {row.notes && <p>{row.notes}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="pen" title="Nothing written yet" message="A check-in takes under a minute and makes the next session smarter." />
          )}
        </Panel>
      </div>

      <Confirm
        open={Boolean(confirmDelete)}
        title="Delete this entry?"
        message="This removes it permanently from your account. Journal notes and measurements cannot be recovered after deletion."
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void removeItem()}
        onClose={() => setConfirmDelete(null)}
      />
    </div>
  )
}
