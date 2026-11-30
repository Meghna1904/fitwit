import { createAuthClient } from '@neon/auth'
import { useState, type FormEvent } from 'react'
import type { ApiSession } from '../../shared/types'
import { useApp } from '../context'
import { Button, Field } from './ui'

const auth = createAuthClient(new URL('/api/auth', window.location.origin).href)

export function AccountForm() {
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const email = String(values.get('email') ?? '').trim()
    const password = String(values.get('password') ?? '')
    setBusy(true)
    setMessage('')
    try {
      const result = creating
        ? await auth.signUp.email({ email, password, name: String(values.get('name') ?? '').trim() })
        : await auth.signIn.email({ email, password })
      if (result.error) throw new Error(result.error.message || 'Could not sign in.')
      if (creating && !result.data?.token) {
        setCreating(false)
        setMessage('Account created. Sign in to open your training plan.')
      } else {
        window.location.reload()
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" onSubmit={(event) => void submit(event)}>
      {creating && (
        <Field label="Name" htmlFor="account-name">
          <input id="account-name" name="name" autoComplete="name" required maxLength={80} />
        </Field>
      )}
      <Field label="Email" htmlFor="account-email">
        <input id="account-email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" htmlFor="account-password">
        <input id="account-password" name="password" type="password" minLength={8}
          autoComplete={creating ? 'new-password' : 'current-password'} required />
      </Field>
      {message && <p role="status">{message}</p>}
      <Button type="submit" variant="primary" loading={busy}>
        {creating ? 'Create account' : 'Sign in'}
      </Button>
      <button className="link-button" type="button" disabled={busy} onClick={() => {
        setCreating(!creating)
        setMessage('')
      }}>
        {creating ? 'Already have an account? Sign in' : 'New to Fitweb? Create an account'}
      </button>
    </form>
  )
}

export function SignOut({ mode, outline = false }: { mode: ApiSession['mode']; outline?: boolean }) {
  const { setError } = useApp()
  const [busy, setBusy] = useState(false)

  async function signOut() {
    setBusy(true)
    try {
      const result = await auth.signOut()
      if (result.error) throw new Error(result.error.message || 'Could not sign out.')
      window.location.assign('/')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not sign out.')
      setBusy(false)
    }
  }

  return (
    <form method="post" action="/auth/freebuff/signout" onSubmit={(event) => {
      if (mode !== 'neon') return
      event.preventDefault()
      void signOut()
    }}>
      {outline
        ? <Button type="submit" variant="outline" icon="signout" loading={busy}>Sign out</Button>
        : <button className="link-button" disabled={busy}>Sign out</button>}
    </form>
  )
}
