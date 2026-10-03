import type { ReactNode } from 'react'

export function Card({
  title,
  action,
  subtitle,
  flush = false,
  children,
  className = '',
}: {
  title?: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  flush?: boolean
  children: ReactNode
  className?: string
}) {
  const classes = ['card', className].filter(Boolean).join(' ')

  return (
    <section className={classes}>
      {(title || action) && (
        <header className="card__header">
          <div className="card__title">
            {title}
            {subtitle ? <span className="xsmall subtle">{subtitle}</span> : null}
          </div>
          {action}
        </header>
      )}
      <div className={`card__body${flush ? ' card__body--flush' : ''}`}>{children}</div>
    </section>
  )
}

export function CardFooter({ children }: { children: ReactNode }) {
  return <footer className="card__footer">{children}</footer>
}