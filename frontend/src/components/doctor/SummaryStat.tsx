import type { ReactNode } from 'react'

/**
 * A compact at-a-glance stat.
 *
 * Deliberately not a link: the summary row reports state, and each tile has its
 * own affordance elsewhere on the page (a matching record tab, for example).
 * Making the value itself clickable would imply a target that does not exist.
 */
export function SummaryStat({
  icon,
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  icon: ReactNode
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'neutral' | 'primary' | 'success' | 'warning'
}) {
  return (
    <div className={`stat stat--${tone}`}>
      <span className="stat__icon" aria-hidden="true">
        {icon}
      </span>
      <div className="stat__body">
        <p className="stat__label">{label}</p>
        <p className="stat__value">{value}</p>
        {hint ? <p className="stat__hint">{hint}</p> : null}
      </div>
    </div>
  )
}
