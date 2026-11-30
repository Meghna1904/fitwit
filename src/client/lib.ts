export function localTodayKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function withUserTime(path: string): string {
  const now = new Date()
  const separator = path.includes('?') ? '&' : '?'
  return `${path}${separator}today=${localTodayKey(now)}&tz=${now.getTimezoneOffset()}`
}

export async function api<T>(path: string, options?: RequestInit & { json?: unknown }): Promise<T> {
  const init: RequestInit = { ...options }
  if (options?.json !== undefined) {
    init.method = options.method ?? 'POST'
    init.headers = { 'Content-Type': 'application/json', ...(options.headers ?? {}) }
    init.body = JSON.stringify(options.json)
  }
  const response = await fetch(path, init)
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null
  if (!response.ok)
    throw new Error(
      body?.error ||
        (response.status === 401
          ? 'Please sign in again.'
          : 'That request could not be completed. Please try again.'),
    )
  if (!body) throw new Error('The server returned an empty response.')
  return body
}

export const numberFormat = new Intl.NumberFormat()

export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function formatDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return `${Math.round(totalSeconds)}s`
  const minutes = Math.floor(totalSeconds / 60)
  if (minutes < 60) return `${minutes}m ${Math.round(totalSeconds % 60)}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

export function formatDate(ms: number, style: 'short' | 'long' = 'short'): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(style === 'long' ? { year: 'numeric' } : {}),
  })
}

export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function dateFromKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year!, month! - 1, day!)
}

export function shiftKey(key: string, days: number): string {
  const date = dateFromKey(key)
  date.setDate(date.getDate() + days)
  return localTodayKey(date)
}

export function percent(value: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)))
}

export function relativeDays(ms: number): string {
  const days = Math.round((Date.now() - ms) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return formatDate(ms)
}

/**
 * Holds the screen wake lock until the returned cleanup runs. Browsers drop the lock
 * whenever the page is hidden, so it is requested again when the page comes back.
 */
export function keepScreenAwake(): () => void {
  let sentinel: WakeLockSentinel | null = null
  let disposed = false

  async function acquire(): Promise<void> {
    if (disposed || document.visibilityState !== 'visible') return
    if (sentinel && !sentinel.released) return
    try {
      const next = await navigator.wakeLock?.request('screen')
      if (disposed) void next?.release().catch(() => {})
      else sentinel = next ?? null
    } catch {
      // Unsupported or denied (permissions policy, power saving) — the workout still works.
    }
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') void acquire()
  }

  void acquire()
  document.addEventListener('visibilitychange', onVisibilityChange)
  return () => {
    disposed = true
    document.removeEventListener('visibilitychange', onVisibilityChange)
    void sentinel?.release().catch(() => {})
    sentinel = null
  }
}

let audioContext: AudioContext | null = null

/** Call from a user gesture so the timer completion cue is allowed to play later. */
export function primeTimerCue(): void {
  try {
    audioContext ??= new AudioContext()
    if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {})
  } catch {
    audioContext = null
  }
}

/** Short two-tone beep plus a vibration pattern when a hold or rest timer reaches zero. */
export function signalTimerDone(): void {
  navigator.vibrate?.([220, 110, 220])
  void playTimerCue()
}

async function playTimerCue(): Promise<void> {
  const context = audioContext
  if (!context) return
  // Some browsers suspend audio while hidden; try once more before giving up.
  if (context.state === 'suspended') await context.resume().catch(() => {})
  if (context.state === 'closed') return

  const start = context.currentTime
  for (const [offset, frequency] of [[0, 880], [0.22, 1180]] as const) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start + offset)
    gain.gain.exponentialRampToValueAtTime(0.2, start + offset + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start + offset)
    oscillator.stop(start + offset + 0.2)
  }
}

export function weekdayName(weekday: number): string {
  return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][
    (weekday + 6) % 7
  ]!
}
