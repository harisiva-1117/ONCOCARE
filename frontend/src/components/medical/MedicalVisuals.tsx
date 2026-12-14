import type { ComponentProps, ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { AnatomyVisual } from './AnatomyVisual'

type Variant = ComponentProps<typeof AnatomyVisual>['variant']
type Size = ComponentProps<typeof AnatomyVisual>['size']

/**
 * Large 3D anatomy figure for a doctor hero or patient header.
 */
export function AnatomyHero({
  variant = 'knee',
  size = 'xl',
  animated = true,
  portal = 'doctor',
  title,
  parts,
  linkLabel,
  onOpen3D,
}: {
  variant?: Variant
  size?: Size
  animated?: boolean
  portal?: 'doctor' | 'patient'
  title?: string
  parts?: string[]
  linkLabel?: string
  onOpen3D?: () => void
}) {
  const hasCallout = Boolean(title && parts && parts.length > 0)

  return (
    <div className="anatomy-hero">
      <div className="anatomy-hero__figure" aria-hidden="true">
        <AnatomyVisual variant={variant} size={size} animated={animated} portal={portal} />
      </div>

      {hasCallout ? (
        <div className="hero__callout">
          <JointVisualization
            title={title!}
            parts={parts!}
            linkLabel={linkLabel}
            onAction={onOpen3D}
          />
        </div>
      ) : null}
    </div>
  )
}

/**
 * Labelled anatomical callout: a title, the parts shown, and an optional action link.
 */
export function JointVisualization({
  title,
  parts,
  linkLabel,
  onAction,
}: {
  title: string
  parts: string[]
  linkLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="joint-viz">
      <p className="joint-viz__title">{title}</p>
      <ul className="joint-viz__parts">
        {parts.map((part) => (
          <li key={part}>{part}</li>
        ))}
      </ul>
      {linkLabel ? (
        onAction ? (
          <button type="button" className="joint-viz__link joint-viz__btn" onClick={onAction}>
            <span>{linkLabel}</span>
            <ArrowRight size={12} aria-hidden="true" />
          </button>
        ) : (
          <span className="joint-viz__link">
            {linkLabel}
            <ArrowRight size={12} aria-hidden="true" />
          </span>
        )
      ) : null}
    </div>
  )
}

export function ClinicalImagePanel({
  variant = 'abstract',
  caption,
  size = 'lg',
  children,
}: {
  variant?: Variant
  caption?: ReactNode
  size?: Size
  children?: ReactNode
}) {
  return (
    <figure className="clinical-image-panel">
      <div aria-hidden="true">
        <AnatomyVisual variant={variant} size={size} animated={false} />
      </div>
      {caption ? (
        <figcaption className="clinical-image-panel__caption">{caption}</figcaption>
      ) : null}
      {children}
    </figure>
  )
}

export function RecoveryHero({
  variant = 'mobility',
  size = 'xl',
  animated = true,
}: {
  variant?: Variant
  size?: Size
  animated?: boolean
}) {
  return (
    <div className="recovery-hero">
      <div className="recovery-hero__figure" aria-hidden="true">
        <AnatomyVisual variant={variant} size={size} animated={animated} portal="patient" />
      </div>
    </div>
  )
}

export function MobilityVisualization({
  size = 'md',
  animated = true,
}: {
  size?: Size
  animated?: boolean
}) {
  return (
    <div className="recovery-illustration" aria-hidden="true">
      <AnatomyVisual variant="mobility" size={size} animated={animated} portal="patient" />
    </div>
  )
}

export function RecoveryIllustration({
  variant = 'wellness',
  size = 'sm',
}: {
  variant?: Variant
  size?: Size
}) {
  return (
    <div className="recovery-illustration" aria-hidden="true">
      <AnatomyVisual variant={variant} size={size} animated={false} portal="patient" />
    </div>
  )
}

/**
 * Patient "Your Focus Area" card (Screen 8 reference).
 */
export function FocusAreaCard({
  region,
  evidence,
  goals = ['Mobility', 'Strength', 'Pain Relief', 'Recovery'],
}: {
  region: string | null
  evidence: string | null
  goals?: string[]
}) {
  return (
    <div className="focus-card">
      <p className="focus-card__label">Your Focus Area</p>

      {region ? (
        <p className="focus-card__area">{region}</p>
      ) : (
        <p className="focus-card__area focus-card__area--empty">General Recovery</p>
      )}

      {evidence ? (
        <p className="focus-card__source truncate" title={evidence}>
          {evidence}
        </p>
      ) : null}

      {goals.length > 0 ? (
        <ul className="focus-card__goals">
          {goals.map((goal) => (
            <li key={goal}>{goal}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
