import type { ReactNode } from 'react'
import { Card } from './Card'
import { Link } from 'react-router-dom'

/**
 * Dashboard KPI tile. `to` makes the whole tile a link; without it the tile is
 * plain, which keeps decorative statistics out of the tab order.
 */
export function KpiCard({
  label,
  value,
  hint,
  tone = 'primary',
  icon,
  to,
}: {
  label: string
  value: ReactNode
  hint?: string
  tone?: 'info' | 'success' | 'warning' | 'danger' | 'primary' | 'purple' | 'neutral'
  icon?: ReactNode
  to?: string
}) {
  const body = (
    <>
      <div className="kpi__top">
        <span className="kpi__label">{label}</span>
        {icon ? (
          <span className={`kpi__icon icon-soft--${tone}`} aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>
      <span className="kpi__value">{value}</span>
      {hint ? <span className="kpi__hint">{hint}</span> : null}
    </>
  )

  if (to) {
    return (
      <Link to={to} className="kpi" style={{ textDecoration: 'none' }}>
        {body}
      </Link>
    )
  }

  return <div className="kpi" style={{ cursor: 'default' }}>{body}</div>
}

/** Dense stat row used inside dashboard cards. */
export function StatStrip({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <div className="stat-strip">
      {items.map((item) => (
        <div className="stat-strip__cell" key={item.label}>
          <div className="stat-strip__value">{item.value}</div>
          <div className="stat-strip__label">{item.label}</div>
        </div>
      ))}
    </div>
  )
}

/** Generic list row with a trailing slot, used across dashboards. */
export function ListRow({
  icon,
  title,
  meta,
  trailing,
  to,
}: {
  icon?: ReactNode
  title: ReactNode
  meta?: ReactNode
  trailing?: ReactNode
  to?: string
}) {
  const content = (
    <>
      {icon ? <span className="doc-row__icon">{icon}</span> : null}
      <div className="list-item__body">
        <div className="list-item__title truncate">{title}</div>
        {meta ? <div className="list-item__meta">{meta}</div> : null}
      </div>
      {trailing ? <div className="list-item__trailing">{trailing}</div> : null}
    </>
  )

  if (to) {
    return (
      <Link
        to={to}
        className="list-item"
        style={{ color: 'inherit', textDecoration: 'none' }}
      >
        {content}
      </Link>
    )
  }

  return <div className="list-item">{content}</div>
}

/** Section wrapper that keeps list spacing consistent. */
export function ListPanel({
  title,
  action,
  empty,
  children,
}: {
  title: string
  action?: ReactNode
  empty: string
  children: ReactNode
}) {
  const isEmpty = Array.isArray(children) ? children.length === 0 : !children

  return (
    <Card
      title={title}
      action={action}
      flush
    >
      <div style={{ padding: '0 20px' }}>
        {isEmpty ? <p className="muted small" style={{ padding: '18px 0' }}>{empty}</p> : children}
      </div>
    </Card>
  )
}