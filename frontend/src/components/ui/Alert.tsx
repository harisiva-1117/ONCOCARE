import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'

type Variant = 'error' | 'warning' | 'info' | 'success'

const ICONS: Record<Variant, ReactNode> = {
  error: <XCircle size={18} aria-hidden="true" />,
  warning: <AlertTriangle size={18} aria-hidden="true" />,
  info: <Info size={18} aria-hidden="true" />,
  success: <CheckCircle2 size={18} aria-hidden="true" />,
}

/**
 * Inline feedback banner. Errors and warnings are announced assertively so
 * screen-reader users are told about form/API problems immediately.
 */
export function Alert({
  variant = 'error',
  children,
  action,
}: {
  variant?: Variant
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div
      className={`alert alert--${variant}`}
      role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
    >
      <span className="alert__icon">{ICONS[variant]}</span>
      <div className="grow">{children}</div>
      {action}
    </div>
  )
}