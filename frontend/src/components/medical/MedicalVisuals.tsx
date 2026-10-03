/**
 * Reusable medical visual surfaces.
 *
 * Every composition in the product is one of these named wrappers around the
 * original inline `AnatomyVisual` SVG, so the doctor (dark) and patient (light)
 * portals share a single set of medical components instead of duplicating
 * markup per theme.
 *
 * Rules these components uphold:
 *  - the artwork is decorative, so it is `aria-hidden` and never carries text;
 *  - real information (captions, provenance, goals) lives outside the hidden
 *    region and stays in the accessibility tree;
 *  - no component accepts or renders invented clinical data.
 */
import type { ComponentProps, ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { AnatomyVisual } from './AnatomyVisual'

type Variant = ComponentProps<typeof AnatomyVisual>['variant']
type Size = ComponentProps<typeof AnatomyVisual>['size']

/**
 * Large anatomy figure for a doctor hero or patient header.
 *
 * `title`/`parts` render the JointVisualization callout; omit them for a clean
 * figure. Anatomy part names are anatomical labels for the illustration - they
 * describe the drawing, not a diagnosis about the patient.
 */
export function AnatomyHero({
  variant = 'knee',
  size = 'xl',
  animated = true,
  title,
  parts,
  linkLabel,
}: {
  variant?: Variant
  size?: Size
  animated?: boolean
  title?: string
  parts?: string[]
  linkLabel?: string
}) {
  const hasCallout = Boolean(title && parts && parts.length > 0)

  return (
    <div className="anatomy-hero">
      <div className="anatomy-hero__figure" aria-hidden="true">
        <AnatomyVisual variant={variant} size={size} animated={animated} />
      </div>

      {hasCallout ? (
        <div className="hero__callout">
          <JointVisualization title={title!} parts={parts!} linkLabel={linkLabel} />
        </div>
      ) : null}
    </div>
  )
}

/**
 * Labelled anatomical callout: a title, the parts shown, and an optional link.
 *
 * Separate from AnatomyHero so it can also be dropped into a card or panel
 * without dragging the large figure along with it.
 */
export function JointVisualization({
  title,
  parts,
  linkLabel,
}: {
  title: string
  parts: string[]
  linkLabel?: string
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
        <span className="joint-viz__link">
          {linkLabel}
          <ArrowRight size={12} aria-hidden="true" />
        </span>
      ) : null}
    </div>
  )
}

/**
 * Framed panel for a clinical image with a caption.
 *
 * Used where an uploaded scan or report image is shown alongside its metadata.
 * The caption is real text and stays outside the decorative figure.
 */
export function ClinicalImagePanel({
  variant = 'abstract',
  caption,
  size = 'lg',
  children,
}: {
  variant?: Variant
  /** Real metadata for the image. Never a generated description. */
  caption?: ReactNode
  size?: Size
  /** Optional content rendered under the figure, e.g. a document list. */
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

/**
 * Patient recovery hero figure - warmer bloom than the doctor anatomy hero, so
 * the patient portal reads calmer without forking the component.
 */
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
        <AnatomyVisual variant={variant} size={size} animated={animated} />
      </div>
    </div>
  )
}

/**
 * Movement / mobility figure for patient-facing panels.
 *
 * A named alias rather than a second component so the patient mobility artwork
 * stays a single definition shared by the dashboard, progress page and header.
 */
export function MobilityVisualization({
  size = 'md',
  animated = true,
}: {
  size?: Size
  animated?: boolean
}) {
  return (
    <div className="recovery-illustration" aria-hidden="true">
      <AnatomyVisual variant="mobility" size={size} animated={animated} />
    </div>
  )
}

/**
 * Small inline wellbeing figure for compact panels and empty states.
 */
export function RecoveryIllustration({
  variant = 'wellness',
  size = 'sm',
}: {
  variant?: Variant
  size?: Size
}) {
  return (
    <div className="recovery-illustration" aria-hidden="true">
      <AnatomyVisual variant={variant} size={size} animated={false} />
    </div>
  )
}

/**
 * Patient "Your focus area" card.
 *
 * `region` must come from text that literally appears in the patient's own
 * record (see utils/focusArea.ts). When no region can be derived the card says
 * so rather than guessing, and `evidence` is always shown so the label is
 * traceable back to the record it came from.
 *
 * `goals` are generic recovery categories, not clinical findings.
 */
export function FocusAreaCard({
  region,
  evidence,
  goals = ['Mobility', 'Strength', 'Recovery'],
}: {
  region: string | null
  evidence: string | null
  goals?: string[]
}) {
  return (
    <div className="focus-card">
      <p className="focus-card__label">Your focus area</p>

      {region ? (
        <p className="focus-card__area">{region}</p>
      ) : (
        <p className="focus-card__area focus-card__area--empty">Not specified yet</p>
      )}

      {evidence ? (
        <p className="focus-card__source truncate" title={evidence}>
          From your record: “{evidence}”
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
