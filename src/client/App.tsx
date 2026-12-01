import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ApiSession, Bootstrap } from '../shared/types'
import { Icon } from './components/icons'
import { AccountForm, SignOut } from './components/Account'
import { Button, Loading } from './components/ui'
import { AppContext, ROUTES, useApp } from './context'
import { api, withUserTime } from './lib'
import { AchievementsView } from './pages/Achievements'
import { CalendarView } from './pages/Calendar'
import { DashboardView } from './pages/Dashboard'
import { JournalView } from './pages/Journal'
import { LibraryView } from './pages/Library'
import { PathwaysView } from './pages/Pathways'
import { SettingsView } from './pages/Settings'
import { TrainView } from './pages/Train'

export default function App() {
  const [session, setSession] = useState<ApiSession | null>(null)
  const [data, setData] = useState<Bootstrap | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [path, setPath] = useState(() => `${location.pathname}${location.search}`)

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setBusy(true)
    try {
      const next = await api<Bootstrap>(withUserTime('/api/bootstrap'))
      setData(next)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your training data.')
    } finally {
      setBusy(false)
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const current = await api<ApiSession>('/api/session')
        if (!live) return
        setSession(current)
        if (current.user) await refresh(true)
      } catch (err) {
        if (live) {
          setError(err instanceof Error ? err.message : 'Could not reach Fitweb.');
          setLoading(false)
        }
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [refresh])

  useEffect(() => {
    const onPop = () => setPath(`${location.pathname}${location.search}`)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((next: string) => {
    if (`${location.pathname}${location.search}` !== next) history.pushState(null, '', next)
    setPath(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const value = useMemo(
    () => ({
      data,
      session,
      loading,
      busy,
      error,
      setError,
      path,
      navigate,
      refresh,
    }),
    [data, session, loading, busy, error, path, navigate, refresh],
  )

  return (
    <AppContext.Provider value={value}>
      <Shell />
    </AppContext.Provider>
  )
}

function Shell() {
  const { data, session, loading, error, setError, path, navigate, refresh } = useApp()
  const [menuOpen, setMenuOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() => document.documentElement.dataset.theme === 'dark')

  function toggleTheme() {
    const next = darkMode ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute(
      'content', next === 'dark' ? '#101419' : '#fdf7f5',
    )
    setDarkMode(next === 'dark')
    try {
      localStorage.setItem('fitweb-theme', next)
    } catch {
      // The current page keeps the selected theme when storage is unavailable.
    }
  }

  const themeToggle = (
    <button
      className="icon-btn theme-toggle"
      type="button"
      aria-label="Dark mode"
      aria-pressed={darkMode}
      title="Dark mode"
      onClick={toggleTheme}
    >
      <Icon name="moon" size={18} />
    </button>
  )

  useEffect(() => {
    setMenuOpen(false)
  }, [path])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const route = path.split('?')[0] ?? '/'
  const focusMode = route === '/train' && Boolean(data?.activeSession)

  if (loading && !data)
    return (
      <div className="splash">
        <div className="splash__mark">
          <span>FIT</span>
          <span>WEB</span>
        </div>
        <Loading label="Opening your training space" />
      </div>
    )

  if (!session?.user)
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <div className="auth-card__top">
            <div className="splash__mark">
              <span>FIT</span>
              <span>WEB</span>
            </div>
            {themeToggle}
          </div>
          <span className="eyebrow">Beginner-friendly home training</span>
          <h1>Your training record is private.</h1>
          <p>
            Sign in to keep your workouts, gentle progression and journal in an account only you
            can read. Nothing is ever opened anonymously.
          </p>
          {session?.mode === 'neon' ? <AccountForm /> : session?.mode === 'freebuff' ? (
            <a className="btn btn--primary btn--lg" href="/auth/freebuff/signin?returnTo=%2F">
              <span>Sign in with Freebuff</span>
              <Icon name="arrow" size={17} />
            </a>
          ) : (
            <div className="notice notice--warn">
              <strong>Sign-in is not configured</strong>
              <span>This deployment is still being set up. Try again once the owner completes setup.</span>
            </div>
          )}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    )

  if (!data)
    return (
      <div className="splash">
        <div className="splash__mark">
          <span>FIT</span>
          <span>WEB</span>
        </div>
        {error ? (
          <div className="auth-card auth-card--inline">
            <h2>Could not open your record</h2>
            <p className="muted">{error}</p>
            <Button variant="primary" onClick={() => void refresh()}>
              Try again
            </Button>
          </div>
        ) : (
          <Loading label="Loading your gentle plan" />
        )}
      </div>
    )

  const page = (() => {
    switch (route) {
      case '/train':
        return <TrainView data={data} />
      case '/pathways':
        return <PathwaysView data={data} />
      case '/library':
        return <LibraryView data={data} />
      case '/calendar':
        return <CalendarView data={data} />
      case '/journal':
        return <JournalView data={data} />
      case '/achievements':
        return <AchievementsView data={data} />
      case '/settings':
        return <SettingsView data={data} />
      default:
        return <DashboardView data={data} />
    }
  })()

  return (
    <div className={`shell ${focusMode ? 'is-focus' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar__top">
          <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate('/') }}>
            <span className="brand__mark">
              <Icon name="bolt" size={18} />
            </span>
            <span className="brand__word">
              FIT<span>WEB</span>
            </span>
          </a>
          {themeToggle}
        </div>

        <nav className="nav" aria-label="Main navigation">
          {ROUTES.map((item) => {
            const active = route === item.path
            return (
              <a
                key={item.path}
                href={item.path}
                className={`nav__item ${active ? 'is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  navigate(item.path)
                }}
              >
                <Icon name={item.icon} size={17} />
                <span>{item.label}</span>
                {item.path === '/train' && data.activeSession && <i className="nav__dot" />}
              </a>
            )
          })}
        </nav>

        <div className="sidebar__foot">
          <button className="hunter-chip" onClick={() => navigate('/achievements')}>
            <span className="hunter-chip__rank">{data.dashboard.level.rank}</span>
            <span>
              <strong>Level {data.dashboard.level.level}</strong>
              <small>{data.dashboard.level.xp.toLocaleString()} XP</small>
            </span>
            <Icon name="chevron" size={14} />
          </button>
          <div className="sidebar__account">
            <span className="account-name">{data.dashboard.profile.displayName}</span>
            {session.mode === 'local' ? (
              <span className="mono muted">dev session</span>
            ) : (
              <SignOut mode={session.mode} />
            )}
          </div>
        </div>
      </aside>

      <div className="shell__main">
        <header className="mobile-bar">
          <a
            className="brand brand--small"
            href="/"
            onClick={(event) => {
              event.preventDefault()
              navigate('/')
            }}
          >
            <span className="brand__word">
              FIT<span>WEB</span>
            </span>
          </a>
          <div className="row">
            {themeToggle}
            <span className="hunter-chip__rank">{data.dashboard.level.rank}</span>
            <button
              className="icon-btn"
              aria-label="Open navigation"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" size={20} />
            </button>
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <Icon name="info" size={16} />
            <span>{error}</span>
            <button className="icon-btn" aria-label="Dismiss error" onClick={() => setError('')}>
              <Icon name="x" size={14} />
            </button>
          </div>
        )}

        <main className={`app-main ${focusMode ? 'app-main--focus' : ''}`}>{page}</main>

        <nav className="mobile-nav" aria-label="Quick navigation">
          {ROUTES.slice(0, 5).map((item) => (
            <a
              key={item.path}
              href={item.path}
              className={route === item.path ? 'is-active' : ''}
              onClick={(event) => {
                event.preventDefault()
                navigate(item.path)
              }}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
      </div>

      {menuOpen && (
        <div className="drawer-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="drawer" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Navigation">
            <div className="drawer__head">
              <span className="eyebrow">Navigate</span>
              <button className="icon-btn" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>
                <Icon name="x" size={18} />
              </button>
            </div>
            {ROUTES.map((item) => (
              <a
                key={item.path}
                href={item.path}
                className={`drawer__item ${route === item.path ? 'is-active' : ''}`}
                onClick={(event) => {
                  event.preventDefault()
                  navigate(item.path)
                }}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
              </a>
            ))}
            <div className="drawer__foot">
              {session.mode === 'local' ? (
                <span className="mono muted">Local preview identity</span>
              ) : (
                <SignOut mode={session.mode} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
