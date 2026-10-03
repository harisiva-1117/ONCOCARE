import { humanise } from '@/utils/formatters'

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'purple'

/**
 * Status pill. Accepts any backend enum value; unknown values degrade to a
 * neutral pill rather than disappearing.
 */
export function Badge({
  value,
  label,
  tone,
  dot = true,
}: {
  value?: string | null
  label?: string
  tone?: Tone
  dot?: boolean
}) {
  const resolved = tone ?? 'neutral'
  return (
    <span className={`badge badge--${resolved}`}>
      {dot && <span className="badge__dot" aria-hidden="true" />}
      {label ?? humanise(value)}
    </span>
  )
}