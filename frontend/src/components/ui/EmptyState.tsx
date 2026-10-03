import type { ReactNode } from 'react'
import { AnatomyVisual } from '@/components/medical/AnatomyVisual'
import { Button } from './Button'

type AnatomyVariant = React.ComponentProps<typeof AnatomyVisual>['variant']

/**
 * Consistent "nothing here yet" state for every list and table.
 *
 * When no `icon` is supplied the state falls back to a small clinical
 * illustration. It renders above the message rather than behind it, so the
 * copy keeps full contrast.
 */
export function EmptyState({
  title = 'Nothing to show yet',
  body,
  actionLabel,
  onAction,
  icon,
  illustration,
}: {
  title?: string
  body?: string
  actionLabel?: string
  onAction?: () => void
  icon?: ReactNode
  /** Small clinical illustration shown when no `icon` is given. */
  illustration?: AnatomyVariant
}) {
  return (
    <div className="empty-state">
      {icon ? (
        <span className="empty-state__icon">{icon}</span>
      ) : (
        <AnatomyVisual variant={illustration ?? 'abstract'} size="sm" animated />
      )}
      <p className="empty-state__title">{title}</p>
      {body ? <p className="empty-state__body muted">{body}</p> : null}
      {actionLabel && onAction ? (
        <Button variant="secondary" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}