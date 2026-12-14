import type { FC } from 'react'
import { MEDICAL_ASSETS } from '@/assets/medical'

export type AnatomyVariant =
  | 'knee'
  | 'spine'
  | 'hip'
  | 'shoulder'
  | 'musculoskeletal'
  | 'mobility'
  | 'wellness'
  | 'ai'
  | 'abstract'
  | 'default'

interface AnatomyVisualProps {
  variant?: AnatomyVariant
  /** Accessible label. Omit for purely decorative use. */
  ariaLabel?: string
  className?: string
  /** Enables subtle ambient float motion. Disabled under reduced-motion. */
  animated?: boolean
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** Optional portal context so patient recovery visuals use light-background renders. */
  portal?: 'doctor' | 'patient'
}

function assetForVariant(variant: AnatomyVariant, portal?: 'doctor' | 'patient'): string {
  if (variant === 'mobility' || (portal === 'patient' && variant === 'musculoskeletal')) {
    return MEDICAL_ASSETS.patientRehabilitation
  }
  if (portal === 'patient' && (variant === 'knee' || variant === 'wellness' || variant === 'default')) {
    return MEDICAL_ASSETS.patientKneeRecovery
  }
  switch (variant) {
    case 'knee':
      return MEDICAL_ASSETS.doctorKneeJoint
    case 'spine':
      return MEDICAL_ASSETS.doctorSpineVisual
    case 'hip':
      return MEDICAL_ASSETS.doctorHipJoint
    case 'wellness':
      return MEDICAL_ASSETS.patientKneeRecovery
    case 'musculoskeletal':
    case 'shoulder':
    case 'abstract':
    case 'default':
    default:
      return MEDICAL_ASSETS.doctorFullBodyAnatomy
  }
}

export const AnatomyVisual: FC<AnatomyVisualProps> = ({
  variant = 'default',
  ariaLabel,
  className = '',
  animated = true,
  size = 'lg',
  portal,
}) => {
  const classes = [
    'anatomy',
    `anatomy--${variant}`,
    `anatomy--${size}`,
    animated ? 'anatomy--animated' : '',
    portal === 'patient' ? 'anatomy--light' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const src = assetForVariant(variant, portal)

  return (
    <div
      className={classes}
      aria-hidden={!ariaLabel}
      aria-label={ariaLabel}
      role={ariaLabel ? 'img' : undefined}
    >
      <img
        src={src}
        alt={ariaLabel ?? ''}
        className="anatomy__img"
        draggable={false}
        loading="eager"
      />
    </div>
  )
}

export default AnatomyVisual
