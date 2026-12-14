import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export type MetricTone = 'info' | 'success' | 'warning' | 'danger' | 'primary' | 'purple' | 'neutral'

interface MetricCardProps {
  label: string
  value: ReactNode
  caption?: string
  hint?: string
  tone?: MetricTone
  icon?: ReactNode
  to?: string
  /** Optional miniature visualization built strictly from real API counts. */
  miniBars?: { label: string; value: number }[]
  spark?: ReactNode
}

export function MetricCard({
  label,
  value,
  caption,
  hint,
  tone = 'primary',
  icon,
  to,
  miniBars,
  spark,
}: MetricCardProps) {
  const context = caption ?? hint

  const body = (
    <div className="kpi__inner">
      <div className="kpi__head">
        <span className="kpi__title-group">
          {icon ? (
            <span className={`kpi__icon icon-soft--${tone}`} aria-hidden="true">
              {icon}
            </span>
          ) : null}
          <span className="kpi__label">{label}</span>
        </span>
      </div>

      <div className="kpi__main">
        <div className="kpi__nums">
          <span className="kpi__value">{value}</span>
          {context ? <span className="kpi__caption">{context}</span> : null}
        </div>

        {miniBars && miniBars.length > 0 ? (
          <MiniBarSpark bars={miniBars} tone={tone} />
        ) : spark ? (
          <span className="kpi__spark">{spark}</span>
        ) : null}
      </div>
    </div>
  )

  if (to) {
    return (
      <Link to={to} className="kpi kpi--link" style={{ textDecoration: 'none' }}>
        {body}
      </Link>
    )
  }

  return <div className="kpi">{body}</div>
}

/**
 * Miniature bar chart representing real API category counts (never fabricated trends).
 */
export function MiniBarSpark({
  bars,
  tone = 'primary',
}: {
  bars: { label: string; value: number }[]
  tone?: MetricTone
}) {
  const max = Math.max(1, ...bars.map((b) => b.value))
  const toneColor =
    tone === 'success'
      ? 'var(--c-success)'
      : tone === 'warning'
        ? 'var(--c-warning)'
        : tone === 'purple'
          ? 'var(--c-purple)'
          : tone === 'info'
            ? 'var(--c-info)'
            : 'var(--c-primary)'

  return (
    <div className="kpi__minibars" aria-hidden="true">
      {bars.map((bar, idx) => {
        const pct = Math.max(14, Math.round((bar.value / max) * 100))
        return (
          <span
            key={`${bar.label}-${idx}`}
            className="kpi__minibar"
            style={{
              height: `${pct}%`,
              background: idx === bars.length - 1 ? toneColor : `color-mix(in srgb, ${toneColor} 48%, transparent)`,
            }}
            title={`${bar.label}: ${bar.value}`}
          />
        )
      })}
    </div>
  )
}

export function Sparkline({ points, tone }: { points: number[]; tone?: string }) {
  if (points.length < 2) return null

  const max = Math.max(...points)
  const min = Math.min(...points)
  const span = max - min || 1
  const width = 72
  const height = 22
  const step = width / (points.length - 1)

  const coords = points.map((point, index) => {
    const x = index * step
    const y = height - ((point - min) / span) * height
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })

  const stroke = tone ? `var(--c-${tone})` : 'currentColor'

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      preserveAspectRatio="none"
      className="sparkline"
      aria-hidden="true"
    >
      <polyline
        points={coords.join(' ')}
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
    </svg>
  )
}

export default MetricCard
