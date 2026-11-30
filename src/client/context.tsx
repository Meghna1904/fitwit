import { createContext, useContext } from 'react'
import type { ApiSession, Bootstrap } from '../shared/types'

export type AppState = {
  data: Bootstrap | null
  session: ApiSession | null
  loading: boolean
  error: string
  setError: (message: string) => void
  path: string
  navigate: (path: string) => void
  refresh: (quiet?: boolean) => Promise<void>
  busy: boolean
}

export const AppContext = createContext<AppState | null>(null)

export function useApp(): AppState {
  const context = useContext(AppContext)
  if (!context) throw new Error('AppContext is missing')
  return context
}

export const ROUTES = [
  { path: '/', label: 'Status', icon: 'grid' as const },
  { path: '/train', label: 'Training', icon: 'bolt' as const },
  { path: '/pathways', label: 'Pathways', icon: 'paths' as const },
  { path: '/library', label: 'Library', icon: 'book' as const },
  { path: '/calendar', label: 'Calendar', icon: 'calendar' as const },
  { path: '/journal', label: 'Journal', icon: 'pen' as const },
  { path: '/achievements', label: 'Achievements', icon: 'trophy' as const },
  { path: '/settings', label: 'Settings', icon: 'gear' as const },
]
