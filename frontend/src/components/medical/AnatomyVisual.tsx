import { useId, type FC } from 'react'

/**
 * Medical visual system.
 *
 * All artwork is original inline SVG. Two deliberate decisions:
 *
 * 1. THEME-AWARE BY CONSTRUCTION. Every paint reference is a CSS custom
 *    property (`var(--an-bone-1)`, ...). Because inline SVG inherits custom
 *    properties from the document, the same component renders correctly on the
 *    near-black doctor surfaces and the light patient surfaces without a second
 *    set of components and without JS theme branching.
 *
 * 2. NO FLAT ILLUSTRATION. Each joint is built from layered geometry - bone
 *    gradients with a specular highlight and rim light, translucent cartilage
 *    and meniscus, an atmospheric glow, and a soft contact shadow - to read as
 *    a medical-imaging style 3D visualisation rather than a clipart icon.
 *
 * Gradients get ids namespaced per instance via useId, so several visuals can
 * coexist on one page without cross-referencing each other's defs.
 */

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
  /** Enables the subtle float/pulse motion. Disabled under reduced-motion. */
  animated?: boolean
  size?: 'sm' | 'md' | 'lg' | 'xl'
}

export const AnatomyVisual: FC<AnatomyVisualProps> = ({
  variant = 'default',
  ariaLabel,
  className = '',
  animated = true,
  size = 'lg',
}) => {
  const uid = useId().replace(/:/g, '')

  const classes = ['anatomy', `anatomy--${variant}`, `anatomy--${size}`, animated ? 'anatomy--animated' : '', className]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes} aria-hidden={!ariaLabel} aria-label={ariaLabel} role={ariaLabel ? 'img' : undefined}>
      {variant === 'knee' && <Knee uid={uid} />}
      {variant === 'spine' && <Spine uid={uid} />}
      {variant === 'hip' && <Hip uid={uid} />}
      {variant === 'shoulder' && <Shoulder uid={uid} />}
      {variant === 'musculoskeletal' && <Musculoskeletal uid={uid} />}
      {variant === 'mobility' && <Mobility uid={uid} />}
      {variant === 'wellness' && <Wellness uid={uid} />}
      {variant === 'ai' && <AI uid={uid} />}
      {variant === 'abstract' && <Abstract uid={uid} />}
      {variant === 'default' && <DefaultJoint uid={uid} />}
    </div>
  )
}

/* ------------------------------------------------------------------ knee --
   The doctor hero. Femoral condyles + patella + tibial plateau with cartilage
   wash and meniscus wedges, lit from the upper left. */
const Knee: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 420 440" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="38%" r="62%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="55%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-bone`} x1="18%" y1="4%" x2="82%" y2="96%">
        <stop offset="0%" stopColor="var(--an-bone-hi)" />
        <stop offset="38%" stopColor="var(--an-bone-1)" />
        <stop offset="72%" stopColor="var(--an-bone-2)" />
        <stop offset="100%" stopColor="var(--an-bone-3)" />
      </linearGradient>
      <linearGradient id={`${uid}-bone-deep`} x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stopColor="var(--an-bone-1)" />
        <stop offset="100%" stopColor="var(--an-bone-3)" />
      </linearGradient>
      <radialGradient id={`${uid}-spec`} cx="34%" cy="26%" r="42%">
        <stop offset="0%" stopColor="var(--an-spec)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-cart`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="var(--an-cartilage-1)" />
        <stop offset="100%" stopColor="var(--an-cartilage-2)" />
      </linearGradient>
      <filter id={`${uid}-soft`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="9" />
      </filter>
      <filter id={`${uid}-drop`} x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="12" stdDeviation="14" floodColor="var(--an-shadow)" floodOpacity="0.55" />
      </filter>
    </defs>

    {/* atmospheric glow + contact shadow */}
    <ellipse cx="210" cy="190" rx="190" ry="180" fill={`url(#${uid}-atm)`} />
    <ellipse cx="210" cy="404" rx="128" ry="20" fill="var(--an-contact)" filter={`url(#${uid}-soft)`} />

    {/* translucent soft tissue envelope */}
    <g opacity="var(--an-tissue-op)">
      <path
        d="M210 44 C286 44 330 118 330 214 C330 316 282 384 210 384 C138 384 90 316 90 214 C90 118 134 44 210 44 Z"
        fill="var(--an-tissue)"
        filter={`url(#${uid}-soft)`}
      />
    </g>

    <g filter={`url(#${uid}-drop)`}>
      {/* femur shaft + condyles */}      <path
        d="M172 52 C160 108 158 152 168 186 C176 214 192 226 210 226 C228 226 244 214 252 186 C262 152 260 108 248 52 Z"
        fill={`url(#${uid}-bone)`}
      />
      <path
        d="M150 176 C150 224 176 244 210 244 C244 244 270 224 270 176 C270 158 252 150 210 150 C168 150 150 158 150 176 Z"
        fill={`url(#${uid}-bone)`}
      />
      {/* patella */}
      <path d="M210 168 C232 168 244 184 240 204 C236 224 224 234 210 234 C196 234 184 224 180 204 C176 184 188 168 210 168 Z" fill={`url(#${uid}-bone)`} />
      {/* tibial plateau + shaft */}
      <path
        d="M154 286 L266 286 C276 286 280 300 276 314 C270 340 258 372 250 396 L170 396 C162 372 150 340 144 314 C140 300 144 286 154 286 Z"
        fill={`url(#${uid}-bone-deep)`}
      />
    </g>

    {/* cartilage wash over the bearing surfaces */}
    <g opacity="var(--an-cartilage-op)">
      <path d="M152 244 C176 258 244 258 268 244 L266 262 C242 274 178 274 154 262 Z" fill={`url(#${uid}-cart)`} />
      <path d="M156 282 L264 282 L262 296 L158 296 Z" fill={`url(#${uid}-cart)`} />
    </g>

    {/* meniscus wedges */}
    <g fill="var(--an-meniscus)">
      <path d="M158 268 C176 274 190 278 200 278 C192 284 172 284 158 278 Z" />
      <path d="M262 268 C244 274 230 278 220 278 C228 284 248 284 262 278 Z" />
    </g>

    {/* specular + rim light */}
    <ellipse cx="176" cy="120" rx="46" ry="70" fill={`url(#${uid}-spec)`} />
    <path
      d="M172 52 C160 108 158 152 168 186"
      stroke="var(--an-rim)"
      strokeWidth="3"
      fill="none"
      strokeLinecap="round"
      opacity="0.85"
    />
    <path
      d="M248 52 C260 108 262 152 252 186"
      stroke="var(--an-rim)"
      strokeWidth="2"
      fill="none"
      strokeLinecap="round"
      opacity="0.4"
    />

    {/* joint-space marker */}
    <path d="M160 268 L260 268" stroke="var(--an-accent-line)" strokeWidth="2" strokeDasharray="5 9" strokeLinecap="round" />
  </svg>
)

/* ----------------------------------------------------------------- spine -- */
const Spine: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 320 460" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="34%" r="64%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="55%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-bone`} x1="16%" y1="0%" x2="84%" y2="100%">
        <stop offset="0%" stopColor="var(--an-bone-hi)" />
        <stop offset="42%" stopColor="var(--an-bone-1)" />
        <stop offset="100%" stopColor="var(--an-bone-3)" />
      </linearGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="10" />
      </filter>
    </defs>
    <ellipse cx="160" cy="200" rx="150" ry="190" fill={`url(#${uid}-atm)`} />
    <g opacity="var(--an-tissue-op)">
      <path d="M160 40 C216 40 244 110 244 210 C244 320 216 400 160 400 C104 400 76 320 76 210 C76 110 104 40 160 40 Z" fill="var(--an-tissue)" filter={`url(#${uid}-soft)`} />
    </g>
    {/* vertebral bodies */}
    {Array.from({ length: 11 }).map((_, i) => {
      const y = 68 + i * 31
      const w = 46 - i * 1.6
      return (
        <g key={i}>
          <rect x={160 - w / 2} y={y} width={w} height="20" rx="8" fill={`url(#${uid}-bone)`} />
          <rect x={160 - w / 2} y={y + 20} width={w} height="5" rx="2.5" fill="var(--an-disc)" />
        </g>
      )
    })}
    {/* sacrum */}
    <path d="M132 418 L188 418 C196 418 198 430 192 440 C186 450 176 456 160 456 C144 456 134 450 128 440 C122 430 124 418 132 418 Z" fill={`url(#${uid}-bone)`} />
    <path d="M146 74 C136 150 134 250 140 350" stroke="var(--an-rim)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.7" />
    {/* nerve roots */}
    <g stroke="var(--an-nerve)" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.85">
      {Array.from({ length: 9 }).map((_, i) => (
        <path key={i} d={`M${118 + i * 1.2} ${96 + i * 31} C${92 + i * 1.6} ${120 + i * 31} ${92 + i * 1.6} ${150 + i * 31} ${112 + i * 1.4} ${166 + i * 31}`} />
      ))}
    </g>
  </svg>
)

/* ------------------------------------------------------------------- hip -- */
const Hip: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 360 360" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="40%" r="64%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="55%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-bone`} x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stopColor="var(--an-bone-hi)" />
        <stop offset="44%" stopColor="var(--an-bone-1)" />
        <stop offset="100%" stopColor="var(--an-bone-3)" />
      </linearGradient>
      <radialGradient id={`${uid}-spec`} cx="36%" cy="30%" r="40%">
        <stop offset="0%" stopColor="var(--an-spec)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="10" />
      </filter>
    </defs>
    <ellipse cx="180" cy="170" rx="165" ry="155" fill={`url(#${uid}-atm)`} />
    <g opacity="var(--an-tissue-op)">
      <circle cx="180" cy="180" r="140" fill="var(--an-tissue)" filter={`url(#${uid}-soft)`} />
    </g>
    {/* iliac wing + acetabulum + femur */}
    <path d="M112 96 C150 60 226 60 254 106 C266 124 258 146 238 154 C214 164 152 164 126 152 C104 142 100 116 112 96 Z" fill={`url(#${uid}-bone)`} />
    <path d="M138 148 C164 130 214 130 238 150 C248 158 246 172 234 176 C210 184 166 184 142 174 C130 170 130 156 138 148 Z" fill="var(--an-cartilage-1)" opacity="var(--an-cartilage-op)" />
    <circle cx="186" cy="188" r="42" fill={`url(#${uid}-bone)`} />
    <path d="M186 226 L206 226 C214 226 216 238 212 250 L192 330 L162 330 L156 250 C154 238 162 226 170 226 Z" fill={`url(#${uid}-bone)`} />
    <ellipse cx="168" cy="164" rx="26" ry="18" fill={`url(#${uid}-spec)`} />
    <path d="M112 96 C150 60 226 60 254 106" stroke="var(--an-rim)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.7" />
  </svg>
)

/* --------------------------------------------------------------- shoulder -- */
const Shoulder: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 360 360" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="38%" r="64%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="55%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-bone`} x1="18%" y1="0%" x2="82%" y2="100%">
        <stop offset="0%" stopColor="var(--an-bone-hi)" />
        <stop offset="44%" stopColor="var(--an-bone-1)" />
        <stop offset="100%" stopColor="var(--an-bone-3)" />
      </linearGradient>
      <radialGradient id={`${uid}-spec`} cx="34%" cy="28%" r="40%">
        <stop offset="0%" stopColor="var(--an-spec)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="10" />
      </filter>
    </defs>
    <ellipse cx="180" cy="176" rx="160" ry="150" fill={`url(#${uid}-atm)`} />
    <g opacity="var(--an-tissue-op)">
      <circle cx="180" cy="180" r="138" fill="var(--an-tissue)" filter={`url(#${uid}-soft)`} />
    </g>
    {/* acromion + clavicle */}
    <path d="M96 118 C132 88 214 88 246 116 C256 124 252 138 238 140 C210 144 130 144 106 140 C92 138 88 126 96 118 Z" fill={`url(#${uid}-bone)`} />
    <path d="M74 104 C112 84 156 80 178 88 C186 91 186 101 178 104 C150 112 108 116 80 114 C68 113 66 107 74 104 Z" fill={`url(#${uid}-bone)`} />
    {/* humeral head + shaft */}
    <circle cx="188" cy="196" r="52" fill={`url(#${uid}-bone)`} />
    <path d="M172 244 L204 244 C214 244 216 258 212 272 L198 330 L176 330 L170 272 C168 258 172 244 172 244 Z" fill={`url(#${uid}-bone)`} />
    <ellipse cx="166" cy="172" rx="28" ry="20" fill={`url(#${uid}-spec)`} />
    <circle cx="188" cy="196" r="52" fill="none" stroke="var(--an-rim)" strokeWidth="2.5" opacity="0.55" />
    <path d="M188 144 A52 52 0 0 0 136 196" stroke="var(--an-rim)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
  </svg>
)

/* -------------------------------------------------------- musculoskeletal -- */
const Musculoskeletal: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 380 440" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="32%" r="66%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="55%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-bone`} x1="18%" y1="0%" x2="82%" y2="100%">
        <stop offset="0%" stopColor="var(--an-bone-hi)" />
        <stop offset="44%" stopColor="var(--an-bone-1)" />
        <stop offset="100%" stopColor="var(--an-bone-3)" />
      </linearGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="11" />
      </filter>
    </defs>
    <ellipse cx="190" cy="210" rx="170" ry="200" fill={`url(#${uid}-atm)`} />
    <g opacity="var(--an-tissue-op)">
      <path d="M190 34 C256 34 288 116 288 224 C288 336 248 412 190 412 C132 412 92 336 92 224 C92 116 124 34 190 34 Z" fill="var(--an-tissue)" filter={`url(#${uid}-soft)`} />
    </g>
    {/* skull + spine */}
    <circle cx="190" cy="76" r="34" fill={`url(#${uid}-bone)`} />
    <path d="M182 112 L182 268 M198 112 L198 268" stroke={`url(#${uid}-bone)`} strokeWidth="11" strokeLinecap="round" />
    {/* ribs */}
    <g fill="none" stroke={`url(#${uid}-bone)`} strokeWidth="8" strokeLinecap="round" opacity="0.95">
      <path d="M182 132 C146 152 136 196 142 240" />
      <path d="M198 132 C234 152 244 196 238 240" />
      <path d="M182 158 C152 178 146 214 152 254" />
      <path d="M198 158 C228 178 234 214 228 254" />
    </g>
    {/* arms */}
    <path d="M176 124 L132 176 M204 124 L248 176" stroke={`url(#${uid}-bone)`} strokeWidth="10" strokeLinecap="round" />
    <path d="M132 176 L112 250 M248 176 L268 250" stroke={`url(#${uid}-bone)`} strokeWidth="8" strokeLinecap="round" />
    <path d="M112 250 L100 306 M268 250 L280 306" stroke={`url(#${uid}-bone)`} strokeWidth="7" strokeLinecap="round" />
    {/* pelvis + legs, knee highlighted */}
    <path d="M148 262 L232 262 C242 262 244 276 238 288 C226 306 206 314 190 314 C174 314 154 306 142 288 C136 276 138 262 148 262 Z" fill={`url(#${uid}-bone)`} />
    <path d="M162 306 L152 356 M218 306 L228 356" stroke={`url(#${uid}-bone)`} strokeWidth="14" strokeLinecap="round" />
    <g>
      <circle cx="150" cy="366" r="16" fill="var(--an-focus-ring)" />
      <circle cx="230" cy="366" r="16" fill="var(--an-focus-ring)" />
      <circle cx="150" cy="366" r="9" fill={`url(#${uid}-bone)`} />
      <circle cx="230" cy="366" r="9" fill={`url(#${uid}-bone)`} />
    </g>
    <path d="M152 382 L146 424 M228 382 L234 424" stroke={`url(#${uid}-bone)`} strokeWidth="11" strokeLinecap="round" />
    <path d="M170 118 C158 190 158 240 164 292" stroke="var(--an-rim)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.6" />
  </svg>
)

/* --------------------------------------------------------------- mobility --
   Patient recovery: a figure mid-movement with the working joint ringed. */
const Mobility: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 380 400" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="52%" cy="36%" r="66%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="52%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-body`} x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stopColor="var(--an-body-hi)" />
        <stop offset="46%" stopColor="var(--an-body-1)" />
        <stop offset="100%" stopColor="var(--an-body-2)" />
      </linearGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="12" />
      </filter>
    </defs>
    <ellipse cx="196" cy="196" rx="172" ry="186" fill={`url(#${uid}-atm)`} />
    {/* ground reflection */}
    <ellipse cx="196" cy="366" rx="126" ry="16" fill="var(--an-contact)" filter={`url(#${uid}-soft)`} />

    <g>
      {/* head + torso */}
      <circle cx="168" cy="82" r="27" fill={`url(#${uid}-body)`} />
      <path d="M150 112 C140 160 138 208 146 244 C154 274 178 286 194 280 C212 272 220 244 216 208 C212 160 202 112 150 112 Z" fill={`url(#${uid}-body)`} />
      {/* leading leg, bent at the knee (the focus joint) */}
      <path d="M186 268 L214 300" stroke={`url(#${uid}-body)`} strokeWidth="18" strokeLinecap="round" />
      <path d="M214 300 L196 344" stroke={`url(#${uid}-body)`} strokeWidth="16" strokeLinecap="round" />
      {/* trailing leg, extended */}
      <path d="M162 274 L146 320" stroke={`url(#${uid}-body)`} strokeWidth="18" strokeLinecap="round" />
      <path d="M146 320 L136 358" stroke={`url(#${uid}-body)`} strokeWidth="15" strokeLinecap="round" />
      {/* arms */}
      <path d="M152 128 L118 168" stroke={`url(#${uid}-body)`} strokeWidth="13" strokeLinecap="round" />
      <path d="M212 130 L252 112" stroke={`url(#${uid}-body)`} strokeWidth="13" strokeLinecap="round" />
      {/* focus ring on the working knee */}
      <circle cx="214" cy="300" r="26" fill="var(--an-focus-ring)" />
      <circle cx="214" cy="300" r="26" fill="none" stroke="var(--an-focus-line)" strokeWidth="2.5" />
      <circle cx="214" cy="300" r="12" fill={`url(#${uid}-body)`} />
      {/* motion arc, suggests the movement without animating it */}
      <path
        d="M236 268 C258 282 258 318 236 332"
        fill="none"
        stroke="var(--an-accent-line)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="6 8"
      />
    </g>
    <path d="M150 112 C142 152 140 196 146 230" stroke="var(--an-rim)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.55" />
  </svg>
)

/* --------------------------------------------------------------- wellness -- */
const Wellness: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 360 360" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="46%" r="64%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="52%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-body`} x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stopColor="var(--an-body-hi)" />
        <stop offset="48%" stopColor="var(--an-body-1)" />
        <stop offset="100%" stopColor="var(--an-body-2)" />
      </linearGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="10" />
      </filter>
    </defs>
    <ellipse cx="180" cy="176" rx="160" ry="156" fill={`url(#${uid}-atm)`} />
    <g>
      <path
        d="M180 76 C142 76 112 106 112 144 C112 178 132 200 148 218 C160 232 164 250 164 276 L196 276 C196 250 200 232 212 218 C228 200 248 178 248 144 C248 106 218 76 180 76 Z"
        fill={`url(#${uid}-body)`}
      />
      <path d="M148 218 C160 232 164 250 164 276 M212 218 C200 232 196 250 196 276" stroke="var(--an-heart-line)" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path
        d="M180 118 C162 118 148 132 148 150 C148 166 160 178 172 186 C176 189 180 187 180 183 L180 168"
        fill="none"
        stroke="var(--an-heart-line)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M156 138 L170 138 M170 138 L170 152 M170 138 L182 138" fill="none" stroke="var(--an-heart-line)" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="160" cy="106" rx="34" ry="22" fill="var(--an-spec-soft)" />
    </g>
    <circle cx="180" cy="176" r="146" fill="none" stroke="var(--an-accent-line)" strokeWidth="1.5" strokeDasharray="4 12" opacity="0.6" />
  </svg>
)

/* --------------------------------------------------------------------- ai --
   Clinical intelligence mark: concentric signal rings around a core. */
const AI: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 360 360" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="50%" r="64%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="52%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-core`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="var(--an-ai-1)" />
        <stop offset="100%" stopColor="var(--an-ai-2)" />
      </linearGradient>
    </defs>
    <ellipse cx="180" cy="180" rx="160" ry="160" fill={`url(#${uid}-atm)`} />
    <g>
      <circle cx="180" cy="180" r="66" fill={`url(#${uid}-core)`} opacity="0.24" />
      <circle cx="180" cy="180" r="92" fill="none" stroke="var(--an-ai-line)" strokeWidth="2" strokeDasharray="10 16" opacity="0.6" />
      <circle cx="180" cy="180" r="122" fill="none" stroke="var(--an-ai-line)" strokeWidth="1.5" strokeDasharray="18 24" opacity="0.38" />
      <circle cx="180" cy="180" r="48" fill={`url(#${uid}-core)`} />
      <g stroke="var(--an-ai-line)" strokeWidth="5" strokeLinecap="round" opacity="0.9">
        <path d="M180 152 L180 208 M152 180 L208 180" />
      </g>
      <circle cx="180" cy="180" r="14" fill="var(--an-ai-core)" />
      <circle cx="180" cy="88" r="5" fill="var(--an-ai-line)" />
      <circle cx="272" cy="180" r="5" fill="var(--an-ai-line)" />
      <circle cx="180" cy="272" r="5" fill="var(--an-ai-line)" />
      <circle cx="88" cy="180" r="5" fill="var(--an-ai-line)" />
    </g>
  </svg>
)

/* ---------------------------------------------------------------- abstract -- */
const Abstract: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 360 360" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="46%" r="66%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="52%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-shell`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="var(--an-body-hi)" />
        <stop offset="100%" stopColor="var(--an-body-2)" />
      </linearGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="9" />
      </filter>
    </defs>
    <ellipse cx="180" cy="180" rx="158" ry="158" fill={`url(#${uid}-atm)`} />
    <g>
      <ellipse cx="180" cy="180" rx="118" ry="86" fill="var(--an-tissue)" filter={`url(#${uid}-soft)`} opacity="var(--an-tissue-op)" />
      <path d="M180 92 C246 92 300 130 300 180 C300 230 246 268 180 268 C114 268 60 230 60 180 C60 130 114 92 180 92 Z" fill={`url(#${uid}-shell)`} opacity="0.5" />
      <ellipse cx="180" cy="180" rx="72" ry="52" fill="var(--an-focus-ring)" />
      <ellipse cx="180" cy="180" rx="34" ry="24" fill={`url(#${uid}-shell)`} />
      <path d="M180 92 C246 92 300 130 300 180" stroke="var(--an-rim)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.6" />
    </g>
  </svg>
)

/* ----------------------------------------------------------------- default -- */
const DefaultJoint: FC<{ uid: string }> = ({ uid }) => (
  <svg viewBox="0 0 340 400" className="anatomy__svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id={`${uid}-atm`} cx="50%" cy="34%" r="66%">
        <stop offset="0%" stopColor="var(--an-glow-core)" />
        <stop offset="52%" stopColor="var(--an-glow-mid)" />
        <stop offset="100%" stopColor="var(--an-glow-0)" />
      </radialGradient>
      <linearGradient id={`${uid}-bone`} x1="18%" y1="0%" x2="82%" y2="100%">
        <stop offset="0%" stopColor="var(--an-bone-hi)" />
        <stop offset="44%" stopColor="var(--an-bone-1)" />
        <stop offset="100%" stopColor="var(--an-bone-3)" />
      </linearGradient>
      <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="11" />
      </filter>
    </defs>
    <ellipse cx="170" cy="190" rx="156" ry="190" fill={`url(#${uid}-atm)`} />
    <g opacity="var(--an-tissue-op)">
      <path d="M170 30 C234 30 266 110 266 214 C266 322 228 396 170 396 C112 396 74 322 74 214 C74 110 106 30 170 30 Z" fill="var(--an-tissue)" filter={`url(#${uid}-soft)`} />
    </g>
    <circle cx="170" cy="72" r="32" fill={`url(#${uid}-bone)`} />
    <path d="M162 106 L162 250 M178 106 L178 250" stroke={`url(#${uid}-bone)`} strokeWidth="10" strokeLinecap="round" />
    <path d="M140 132 L94 190 M200 132 L246 190" stroke={`url(#${uid}-bone)`} strokeWidth="9" strokeLinecap="round" />
    <path d="M94 190 L76 268 M246 190 L264 268" stroke={`url(#${uid}-bone)`} strokeWidth="8" strokeLinecap="round" />
    <path d="M162 250 L146 320 M178 250 L194 320" stroke={`url(#${uid}-bone)`} strokeWidth="11" strokeLinecap="round" />
    <g>
      <circle cx="144" cy="330" r="15" fill="var(--an-focus-ring)" />
      <circle cx="196" cy="330" r="15" fill="var(--an-focus-ring)" />
      <circle cx="144" cy="330" r="8" fill={`url(#${uid}-bone)`} />
      <circle cx="196" cy="330" r="8" fill={`url(#${uid}-bone)`} />
    </g>
    <path d="M146 346 L140 382 M194 346 L200 382" stroke={`url(#${uid}-bone)`} strokeWidth="10" strokeLinecap="round" />
    <path d="M162 108 C154 176 154 224 158 268" stroke="var(--an-rim)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.6" />
  </svg>
)

export default AnatomyVisual
