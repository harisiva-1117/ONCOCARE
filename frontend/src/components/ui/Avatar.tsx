import type { ReactNode } from 'react'
import { initialsOf } from '@/utils/formatters'

export function Avatar({
  name,
  size = 'md',
}: {
  name: string | null | undefined
  size?: 'md' | 'lg'
}) {
  return (
    <span className={`avatar${size === 'lg' ? ' avatar--lg' : ''}`} aria-hidden="true">
      {initialsOf(name)}
    </span>
  )
}

/** Circular avatar + name/role block used by the topbar and patient header. */
export function UserBlock({
  name,
  role,
  email,
  size = 'md',
}: {
  name: string | null | undefined
  role: string | null | undefined
  email?: string | null
  size?: 'md' | 'lg'
}) {
  return (
    <div className="row">
      <Avatar name={name} size={size} />
      <div className="stack-sm" style={{ gap: 0 }}>
        <span className="truncate" style={{ fontWeight: 600 }}>
          {name ?? 'Unknown user'}
        </span>
        {email ? <span className="xsmall subtle truncate">{email}</span> : null}
        {role ? <span className="xsmall subtle" style={{ textTransform: 'capitalize' }}>{role}</span> : null}
      </div>
    </div>
  )
}

/** Small coloured icon container used inside KPI tiles and list rows. */
export function SoftIcon({
  tone,
  children,
}: {
  tone: 'info' | 'success' | 'warning' | 'danger' | 'primary' | 'purple' | 'neutral'
  children: ReactNode
}) {
  return <span className={`kpi__icon icon-soft--${tone}`}>{children}</span>
}