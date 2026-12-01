export type IconName =
  | 'grid'
  | 'bolt'
  | 'paths'
  | 'book'
  | 'calendar'
  | 'pen'
  | 'trophy'
  | 'gear'
  | 'play'
  | 'check'
  | 'pause'
  | 'x'
  | 'arrow'
  | 'flame'
  | 'clock'
  | 'chevron'
  | 'plus'
  | 'trash'
  | 'download'
  | 'signout'
  | 'lock'
  | 'camera'
  | 'menu'
  | 'target'
  | 'info'
  | 'spark'
  | 'shield'
  | 'refresh'
  | 'edit'
  | 'rotate'
  | 'scale'
  | 'heart'
  | 'moon'

const paths: Record<IconName, string> = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  bolt: 'M13 2 5 13h5l-1 9 8-11h-5l1-9Z',
  paths: 'M4 19V7l6 4 6-8 4 4M4 19h16M9 19v-4M15 19v-7',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5ZM4 20.5A2.5 2.5 0 0 1 6.5 18H20',
  calendar: 'M4 6h16v14H4zM8 3v5M16 3v5M4 10h16M8 14h2M14 14h2M8 17h2',
  pen: 'M4 20h4L20 8l-4-4L4 16v4ZM14 6l4 4',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3M12 13v4M9 21h6M10 17h4',
  gear: 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8',
  play: 'M7 4l13 8-13 8V4Z',
  check: 'M4 12.5 9.5 18 20 6',
  pause: 'M8 4v16M16 4v16',
  x: 'M5 5l14 14M19 5 5 19',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  flame: 'M12 3c1 4 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 2 2 2 2 3.5C11 9 10 6 12 3Z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3.5 2',
  chevron: 'M8 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  download: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  signout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3V8ZM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 11.5v1',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v6M12 7.5v.5',
  spark: 'M12 2l2 7 7 3-7 3-2 7-2-7-7-3 7-3 2-7Z',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6l8-3ZM9 12l2 2 4-4',
  refresh: 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5',
  edit: 'M4 20h4L20 8l-4-4L4 16v4ZM14 6l4 4',
  rotate: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  scale: 'M12 3v18M5 8h14M7 8l-3 6h6L7 8ZM17 8l-3 6h6l-3-6Z',
  heart: 'M12 20s-7-4.5-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.5-7 9-7 9Z',
  moon: 'M20.8 14.2A9 9 0 0 1 9.8 3.2a9 9 0 1 0 11 11Z',
}

export function Icon({
  name,
  size = 18,
  className,
}: {
  name: IconName
  size?: number
  className?: string
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  )
}
