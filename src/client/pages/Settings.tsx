import { useState } from 'react'
import type { Bootstrap } from '../../shared/types'
import { Icon } from '../components/icons'
import { SignOut } from '../components/Account'
import { Button, Chip, Field, Notice, Panel } from '../components/ui'
import { useApp } from '../context'
import { api, formatDate } from '../lib'

export function SettingsView({ data }: { data: Bootstrap }) {
  const { session, refresh, setError, navigate } = useApp()
  const [name, setName] = useState(data.dashboard.profile.displayName)
  const [goal, setGoal] = useState(data.plan.weeklyGoal)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  async function save() {
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await api('/api/profile', { method: 'PUT', json: { displayName: name, weeklyGoal: goal } })
      await refresh(true)
      setSaved(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save your profile.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <span className="eyebrow">Account</span>
          <h1>Settings</h1>
          <p>Your preferences, data controls and the boundaries of this gentle programme.</p>
        </div>
      </header>

      <div className="dash-grid">
        <Panel eyebrow="Profile" title="Identity">
          <Field label="Display name" hint="Shown only to you.">
            <input
              type="text"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Weekly training goal" hint="Scheduled days per week. The default split uses 5.">
            <input
              type="number"
              min={1}
              max={7}
              value={goal}
              onChange={(event) => setGoal(Math.max(1, Math.min(7, Number(event.target.value) || 1)))}
            />
          </Field>
          <div className="row">
            <Button variant="primary" onClick={() => void save()} loading={busy}>
              Save changes
            </Button>
            <Button variant="quiet" icon="calendar" onClick={() => navigate('/calendar')}>
              Weekly schedule
            </Button>
          </div>
          {saved && <Notice tone="success">Settings saved.</Notice>}
          <p className="fine-print">
            Member since {formatDate(data.dashboard.profile.createdAt, 'long')} · Account ID{' '}
            <span className="mono">{data.dashboard.profile.sub.slice(0, 12)}…</span>
          </p>
        </Panel>

        <Panel eyebrow="Data" title="Own your record">
          <p className="muted">
            Every workout, set, rating, journal entry and measurement lives in your account’s own
            database rows. Export a complete JSON backup at any time.
          </p>
          <div className="row">
            <a className="btn btn--outline btn--md" href="/api/export" download>
              <Icon name="download" size={17} />
              <span>Export all data</span>
            </a>
            <Button variant="quiet" icon="lock" onClick={() => navigate('/journal')}>
              Journal & measurements
            </Button>
          </div>
          <Notice tone="info" title="Storage">
            Your account ID keeps your training log, journal, and measurements separate from other accounts.
          </Notice>
          <p className="fine-print">
            Use Export to save a copy of your training data.
          </p>
        </Panel>
      </div>

      <div className="dash-grid">
        <Panel eyebrow="Account" title="Access">
          {session?.mode === 'local' ? (
            <>
              <Chip tone="accent">Local preview identity</Chip>
              <p className="muted">
                This development session uses a preview identity. Hosted builds require sign-in.
              </p>
            </>
          ) : session?.user ? (
            <>
              <p className="muted">
                Signed in as{' '}
                <strong>{session.user.name || session.user.email || session.user.sub}</strong>. Private
                routes authenticate every request and reject cross-origin writes.
              </p>
              <SignOut mode={session.mode} outline />
            </>
          ) : (
            <p className="muted">Not signed in.</p>
          )}
        </Panel>

        <Panel eyebrow="Safety" title="Train responsibly">
          <ul className="guidance-list">
            <li>Start with Day 1 and repeat it as often as you like. There is no rush.</li>
            <li>Two or three sets at an easy pace is plenty for the first few weeks.</li>
            <li>Never train through sharp pain, joint swelling or dizziness.</li>
            <li>All progress suggestions are optional — staying on the same variation is a win.</li>
            <li>Recovery ratings are self-reported, not medical assessments.</li>
          </ul>
          <Notice tone="warn" title="Not medical advice">
            Fitweb is a training and journaling tool. It cannot diagnose injuries or replace a
            physiotherapist, doctor or qualified coach. If something hurts persistently, stop and seek
            professional advice.
          </Notice>
        </Panel>
      </div>

      <Panel eyebrow="About" title="Fitweb">
        <p className="muted max-copy">
          A calm, beginner-first home training space built around five short pathways: upper body,
          lower body and glutes, core, gentle skills, and mobility & posture. Every session takes
          about twenty minutes, needs no equipment, and starts at the easiest variation. Progress
          only appears once measured, repeated, well-rated sets agree — and you can always choose to
          stay where you are.
        </p>
        <div className="about-tags">
          <Chip tone="muted">No gym equipment needed</Chip>
          <Chip tone="muted">Beginner programme</Chip>
          <Chip tone="muted">Private per-account data</Chip>
          <Chip tone="muted">Suggestions are optional</Chip>
        </div>
      </Panel>
    </div>
  )
}
