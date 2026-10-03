import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export type MetricTone = 'info' | 'success' | 'warning' | 'danger' | 'primary' | 'purple' | 'neutral'

interface MetricCardProps {
  label: string
  value: ReactNode
  /** Context line under the value, e.g. "Registered under your care". */
  caption?: string
  /** Back-compat alias for `caption`. */
  hint?: string
  tone?: MetricTone
  icon?: ReactNode
  /**
   * Directional note, e.g. "12% this month". Only pass this when the backend
   * actually supplied a comparison - the component never derives one.
   */
  trend?: { label: string; direction: 'up' | 'down' | 'flat' }
  /** Makes the whole tile a link. Omit for non-interactive tiles. */
  to?: string
  /** Optional sparkline rendered in the card's visual corner. */
  spark?: ReactNode
}

/**
 * Premium clinical metric tile.
 *
 * Every value passed in comes from the API; the card itself computes nothing,
 * so a number on screen is always a number the backend returned. In particular
 * no percentage or delta is synthesised here - `trend` must be supplied by the
 * caller from real data or left out entirely.
 */
export function MetricCard({
  label,
  value,
  caption,
  hint,
  tone = 'primary',
  icon,
  trend,
  to,
  spark,
}: MetricCardProps) {
  const context = caption ?? hint

  const body = (
    <>
      <div className="kpi__head">
        <span className="kpi__label">{label}</span>
        {icon ? (
          <span className={`kpi__icon icon-soft--${tone}`} aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>

      <span className="kpi__value">{value}</span>

      {trend ? (
        <span className={`kpi__trend kpi__trend--${trend.direction}`}>{trend.label}</span>
      ) : null}

      {context ? <span className="kpi__caption">{context}</span> : null}
      {spark ? <span className="kpi__spark">{spark}</span> : null}
    </>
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
 * Tiny inline sparkline.
 *
 * `points` are y-values in arbitrary units; the component only maps them onto a
 * fixed box, so it never implies a unit the backend did not supply. Callers
 * must pass a real series - never a decorative squiggle.
 */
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
