import { numberFormat } from '../lib'

type Point = { label: string; value: number }

export function BarChart({
  data,
  unit = '',
  height = 150,
  tone = 'accent',
}: {
  data: Point[]
  unit?: string
  height?: number
  tone?: 'accent' | 'dim'
}) {
  const max = Math.max(1, ...data.map((point) => point.value))
  const barWidth = 100 / Math.max(data.length, 1)
  const labelEvery = data.length > 10 ? Math.ceil(data.length / 6) : 1
  return (
    <div className="chart" role="img" aria-label={`Bar chart: ${data.map((d) => `${d.label} ${d.value}${unit}`).join(', ')}`}>
      <div className="chart__plot" style={{ height }}>
        {[0.25, 0.5, 0.75, 1].map((line) => (
          <span key={line} className="chart__grid" style={{ bottom: `${line * 100}%` }} />
        ))}
        {data.map((point, index) => (
          <div
            key={`${point.label}-${index}`}
            className={`chart__bar chart__bar--${tone}`}
            style={{
              left: `${index * barWidth}%`,
              width: `${barWidth * 0.58}%`,
              height: `${Math.max(1.5, (point.value / max) * 100)}%`,
            }}
            title={`${point.label}: ${numberFormat.format(point.value)}${unit}`}
          >
            <span className="chart__bar-value">
              {point.value > 0 ? numberFormat.format(point.value) : ''}
            </span>
          </div>
        ))}
      </div>
      <div className="chart__axis">
        {data.map((point, index) => (
          <span key={`${point.label}-axis-${index}`}>
            {index % labelEvery === 0 ? point.label : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

export function LineChart({
  data,
  unit = '',
  height = 190,
  showArea = true,
}: {
  data: Point[]
  unit?: string
  height?: number
  showArea?: boolean
}) {
  const width = 640
  const padding = { top: 18, right: 14, bottom: 24, left: 30 }
  const max = Math.max(1, ...data.map((point) => point.value))
  const innerWidth = width - padding.left - padding.right
  const innerHeight = height - padding.top - padding.bottom
  const step = data.length > 1 ? innerWidth / (data.length - 1) : 0
  const coordinates = data.map((point, index) => ({
    x: padding.left + index * step,
    y: padding.top + innerHeight - (point.value / max) * innerHeight,
    ...point,
  }))
  const line = coordinates
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ')
  const area = coordinates.length
    ? `${line} L${coordinates[coordinates.length - 1]!.x.toFixed(1)},${padding.top + innerHeight} L${coordinates[0]!.x.toFixed(1)},${padding.top + innerHeight} Z`
    : ''
  const labelEvery = Math.max(1, Math.ceil(data.length / 6))

  return (
    <div className="chart chart--line">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Line chart: ${data.map((d) => `${d.label} ${d.value}${unit}`).join(', ')}`}
        style={{ width: '100%', height: 'auto' }}
      >
        <defs>
          <linearGradient id="line-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((line) => (
          <g key={line}>
            <line
              x1={padding.left}
              x2={width - padding.right}
              y1={padding.top + innerHeight - innerHeight * line}
              y2={padding.top + innerHeight - innerHeight * line}
              stroke="var(--line)"
              strokeDasharray={line === 0 ? undefined : '3 6'}
            />
            <text
              x={2}
              y={padding.top + innerHeight - innerHeight * line + 4}
              fill="var(--grey-3)"
              fontSize="9"
              fontFamily="var(--mono)"
            >
              {numberFormat.format(Math.round(max * line))}
            </text>
          </g>
        ))}
        {showArea && area && <path d={area} fill="url(#line-fill)" />}
        {line && <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />}
        {coordinates.map((point) => (
          <circle key={`${point.label}-${point.x}`} cx={point.x} cy={point.y} r="3" fill="var(--bg)" stroke="var(--accent)" strokeWidth="2">
            <title>{`${point.label}: ${point.value}${unit}`}</title>
          </circle>
        ))}
        {data.map((point, index) =>
          index % labelEvery === 0 ? (
            <text
              key={`label-${index}`}
              x={padding.left + index * step}
              y={height - 6}
              fill="var(--grey-3)"
              fontSize="9"
              textAnchor="middle"
              fontFamily="var(--mono)"
            >
              {point.label}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  )
}

export function MiniBars({ values, tone = 'accent' }: { values: number[]; tone?: 'accent' | 'dim' }) {
  const max = Math.max(1, ...values)
  return (
    <span className={`mini-bars mini-bars--${tone}`} aria-hidden="true">
      {values.map((value, index) => (
        <span key={index} style={{ height: `${Math.max(8, (value / max) * 100)}%` }} />
      ))}
    </span>
  )
}
