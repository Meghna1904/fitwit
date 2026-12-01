import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { Icon, type IconName } from './icons'

export function Panel({
  eyebrow,
  title,
  action,
  children,
  className = '',
  glow = false,
}: {
  eyebrow?: string
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  glow?: boolean
}) {
  return (
    <section className={`panel ${glow ? 'panel--glow' : ''} ${className}`.trim()}>
      {(title || eyebrow || action) && (
        <header className="panel__head">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            {title && <h2 className="panel__title">{title}</h2>}
          </div>
          {action && <div className="panel__action">{action}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <header className="page-head">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </header>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger' | 'quiet'
  size?: 'sm' | 'md' | 'lg'
  icon?: IconName
  loading?: boolean
}

export function Button({
  variant = 'outline',
  size = 'md',
  icon,
  loading = false,
  children,
  className = '',
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`btn btn--${variant} btn--${size} ${className}`.trim()}
    >
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} size={size === 'sm' ? 15 : 17} /> : null}
      {children && <span>{children}</span>}
    </button>
  )
}

export function IconButton({
  icon,
  label,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return (
    <button {...rest} className={`icon-btn ${className}`.trim()} aria-label={label} title={label}>
      <Icon name={icon} size={17} />
    </button>
  )
}

export function Chip({
  children,
  tone = 'default',
  icon,
}: {
  children: ReactNode
  tone?: 'default' | 'accent' | 'warn' | 'muted' | 'danger'
  icon?: IconName
}) {
  return (
    <span className={`chip chip--${tone}`}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  )
}

export function Meter({
  value,
  max,
  label,
  showValue = false,
  tone = 'accent',
  height = 6,
}: {
  value: number
  max: number
  label?: string
  showValue?: boolean
  tone?: 'accent' | 'dim' | 'warn'
  height?: number
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  return (
    <div className="meter">
      {(label || showValue) && (
        <div className="meter__meta">
          {label && <span>{label}</span>}
          {showValue && (
            <span className="mono">
              {Math.round(value)} / {Math.round(max)}
            </span>
          )}
        </div>
      )}
      <div
        className={`meter__track meter__track--${tone}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(Math.min(value, max))}
        aria-label={label ?? 'Progress'}
        style={{ height }}
      >
        <span style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  )
}

export function Ring({
  value,
  size = 84,
  stroke = 6,
  center,
  label,
  tone = 'accent',
}: {
  value: number
  size?: number
  stroke?: number
  center?: ReactNode
  label?: string
  tone?: 'accent' | 'dim'
}) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--line)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone === 'accent' ? 'var(--accent)' : 'var(--grey-2)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dasharray 600ms var(--ease)' }}
        />
      </svg>
      <div className="ring__center">{center ?? `${Math.round(clamped)}%`}</div>
      {label && <span className="ring__label">{label}</span>}
    </div>
  )
}

export function Stat({
  label,
  value,
  note,
  icon,
  accent = false,
}: {
  label: string
  value: ReactNode
  note?: string
  icon?: IconName
  accent?: boolean
}) {
  const valueText = typeof value === 'string' || typeof value === 'number' ? String(value) : null
  const digits = valueText?.split(/(\d)/)
  return (
    <div className={`stat ${accent ? 'stat--accent' : ''}`}>
      <span className="stat__label">
        {icon && <Icon name={icon} size={13} />}
        {label}
      </span>
      <strong className="stat__value">
        {digits && digits.length > 1 ? (
          <>
            <span className="visually-hidden">{valueText}</span>
            <span aria-hidden="true">
              {digits.map((part, index) => index % 2 === 0 ? part : (
                <span className="stat__digit" key={index}>{part}</span>
              ))}
            </span>
          </>
        ) : value}
      </strong>
      {note && <span className="stat__note">{note}</span>}
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  eyebrow?: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className={`modal ${wide ? 'modal--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={panelRef}
      >
        <header className="modal__head">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2 id={titleId}>{title}</h2>
          </div>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__foot">{footer}</footer>}
      </div>
    </div>
  )
}

export function Confirm({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onClose,
  danger = false,
  busy = false,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  onConfirm: () => void
  onClose: () => void
  danger?: boolean
  busy?: boolean
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="row row--end">
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Keep going
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="muted">{message}</p>
    </Modal>
  )
}

export function Empty({
  icon = 'spark',
  title,
  message,
  action,
}: {
  icon?: IconName
  title: string
  message: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <Icon name={icon} size={22} />
      </span>
      <h3>{title}</h3>
      <p>{message}</p>
      {action}
    </div>
  )
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function Notice({
  tone = 'info',
  children,
  title,
}: {
  tone?: 'info' | 'warn' | 'danger' | 'success'
  children: ReactNode
  title?: string
}) {
  return (
    <div className={`notice notice--${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      {title && <strong>{title}</strong>}
      <span>{children}</span>
    </div>
  )
}

export function Rating({
  label,
  value,
  onChange,
  low,
  high,
}: {
  label: string
  value: number | null
  onChange: (value: number) => void
  low?: string
  high?: string
}) {
  return (
    <div className="rating">
      <div className="rating__head">
        <span>{label}</span>
        <span className="mono muted">{value ? `${value}/5` : '—'}</span>
      </div>
      <div className="rating__options" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            key={rating}
            type="button"
            className={`rating__dot ${value === rating ? 'is-active' : ''}`}
            aria-pressed={value === rating}
            aria-label={`${label}: ${rating} out of 5`}
            onClick={() => onChange(rating)}
          >
            {rating}
          </button>
        ))}
      </div>
      {(low || high) && (
        <div className="rating__scale">
          <span>{low}</span>
          <span>{high}</span>
        </div>
      )}
    </div>
  )
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string
  hint?: string
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      className={`toggle ${checked ? 'is-on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}
