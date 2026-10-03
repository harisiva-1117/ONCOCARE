/**
 * ClinicalHeroVisual - the premium medical render that anchors the login hero.
 *
 * Why hand-built SVG rather than a bitmap:
 *  - the brief forbids stock imagery and "placeholder skeleton" drawings, and
 *    asks for a realistic, semi-transparent, volumetric orthopaedic render;
 *  - a bitmap cannot react to the Doctor/Patient switch, cannot inherit the
 *    theme, and cannot be recoloured or re-lit;
 *  - SVG stays crisp at any viewport and adds nothing to the bundle budget.
 *
 * Composition per variant (shared atmosphere, different anatomy and accent):
 *  doctor  - standing translucent figure, spine + hip + knee lit cyan, with a
 *            restrained orange-red inflammation accent on the knee: clinical
 *            intelligence / diagnostic read.
 *  patient - the same figure mid-stride, knee and femur lit teal with motion
 *            arcs: recovery and mobility.
 *
 * Every gradient/filter id is namespaced with `useId` because both variants are
 * mounted at once to crossfade, and duplicate SVG ids would make the second
 * instance silently reuse the first one's paint servers.
 */
import { useId } from 'react'

export type HeroVariant = 'doctor' | 'patient'

interface ClinicalHeroVisualProps {
  variant: HeroVariant
  className?: string
}

const PARTICLES = [
  [18, 22, 1.6, 0], [82, 14, 1.1, 3.2], [64, 34, 1.9, 1.4], [30, 62, 1.3, 5.1],
  [74, 58, 1.7, 2.3], [12, 78, 1.2, 4.4], [88, 74, 1.5, 0.9], [52, 12, 1.1, 3.8],
  [40, 86, 1.4, 1.9], [70, 88, 1.2, 5.6], [24, 44, 1.0, 2.7], [92, 44, 1.3, 4.9],
] as const

/** Stacked vertebrae for the spine, drawn as one path for cheapness. */
function Vertebrae({ id, glow }: { id: string; glow: string }) {
  const rows = [168, 186, 204, 222, 240, 258, 276, 294, 312, 330]
  return (
    <g>
      {rows.map((y, i) => (
        <g key={y} opacity={0.5 + (i / rows.length) * 0.5}>
          {/* centrum */}
          <rect
            x={248}
            y={y}
            width={24}
            height={13}
            rx={5}
            fill={`url(#${id}-bone)`}
            stroke={glow}
            strokeOpacity={0.5}
            strokeWidth={0.9}
          />
          {/* spinous process pointing back - reads as depth, not a flat ladder */}
          <path
            d={`M260 ${y + 13} l-7 9 h14 z`}
            fill={`url(#${id}-bone)`}
            opacity={0.75}
          />
          {/* transverse wings */}
          <path
            d={`M248 ${y + 4} l-9 -3 v7 z`}
            fill={`url(#${id}-bone)`}
            opacity={0.6}
          />
          <path
            d={`M272 ${y + 4} l9 -3 v7 z`}
            fill={`url(#${id}-bone)`}
            opacity={0.6}
          />
        </g>
      ))}
      {/* glowing spinal canal running through the column */}
      <rect
        x={257}
        y={164}
        width={6}
        height={182}
        rx={3}
        fill={`url(#${id}-canal)`}
        opacity={0.85}
      />
    </g>
  )
}

/** Femoral head in the acetabulum: the hip articulation. */
function HipJoint({ id, glow }: { id: string; glow: string }) {
  return (
    <g>
      <path
        d="M232 352 q28 -16 56 0 l-6 26 q-22 -12 -44 0 z"
        fill={`url(#${id}-bone)`}
        stroke={glow}
        strokeOpacity={0.45}
        strokeWidth={1}
      />
      <circle cx={260} cy={368} r={15} fill={`url(#${id}-joint)`} />
      <circle
        cx={260}
        cy={368}
        r={15}
        fill="none"
        stroke={glow}
        strokeOpacity={0.85}
        strokeWidth={1.4}
      />
      <circle
        cx={260}
        cy={368}
        r={23}
        fill="none"
        stroke={glow}
        strokeOpacity={0.3}
        strokeWidth={1}
        className="cv-pulse"
      />
    </g>
  )
}

/**
 * The knee: femoral condyles, patella and tibial plateau.
 * `accent` adds the doctor-only inflammation highlight.
 */
function KneeJoint({
  id,
  glow,
  accent,
  cx = 260,
  cy = 470,
}: {
  id: string
  glow: string
  accent?: boolean
  cx?: number
  cy?: number
}) {
  return (
    <g>
      {/* femoral shaft + condyles */}
      <path
        d={`M${cx - 15} ${cy - 86} h30 v52 q0 16 -15 20 q-15 -4 -15 -20 z`}
        fill={`url(#${id}-bone)`}
        stroke={glow}
        strokeOpacity={0.4}
        strokeWidth={1}
      />
      <ellipse
        cx={cx - 9}
        cy={cy - 16}
        rx={14}
        ry={17}
        fill={`url(#${id}-bone)`}
        stroke={glow}
        strokeOpacity={0.55}
        strokeWidth={1.1}
      />
      <ellipse
        cx={cx + 9}
        cy={cy - 16}
        rx={14}
        ry={17}
        fill={`url(#${id}-bone)`}
        stroke={glow}
        strokeOpacity={0.55}
        strokeWidth={1.1}
      />
      {/* patella */}
      <ellipse cx={cx} cy={cy - 2} rx={8} ry={10} fill={`url(#${id}-joint)`} opacity={0.95} />
      {/* tibial plateau + shaft */}
      <path
        d={`M${cx - 22} ${cy + 14} h44 l-7 20 h-30 z`}
        fill={`url(#${id}-bone)`}
        stroke={glow}
        strokeOpacity={0.45}
        strokeWidth={1}
      />
      <path
        d={`M${cx - 13} ${cy + 34} h26 l4 84 h-34 z`}
        fill={`url(#${id}-bone)`}
        stroke={glow}
        strokeOpacity={0.3}
        strokeWidth={1}
      />
      <ellipse cx={cx + 2} cy={cy + 122} rx={11} ry={7} fill={`url(#${id}-bone)`} opacity={0.8} />
      <path
        d={`M${cx - 14} ${cy + 128} q16 10 34 2 l4 10 q-22 10 -44 -2 z`}
        fill={`url(#${id}-bone)`}
        opacity={0.7}
      />

      {/* articular glow - the "lit" joint */}
      <ellipse
        cx={cx}
        cy={cy + 4}
        rx={30}
        ry={24}
        fill={`url(#${id}-halo)`}
        className="cv-breathe"
      />
      {accent ? (
        <>
          {/* restrained inflammation accent, doctor variant only */}
          <ellipse
            cx={cx + 11}
            cy={cy + 6}
            rx={13}
            ry={10}
            fill={`url(#${id}-alert)`}
            opacity={0.55}
            className="cv-breathe"
          />
          <circle cx={cx + 11} cy={cy + 6} r={4.5} fill="#FF8A6B" opacity={0.9} />
        </>
      ) : null}
      {/* measurement ticks: reads as clinical imaging */}
      <path
        d={`M${cx + 30} ${cy - 22} h12 M${cx + 36} ${cy - 22} v44 M${cx + 30} ${cy + 22} h12`}
        stroke={glow}
        strokeOpacity={0.4}
        strokeWidth={1.1}
      />
    </g>
  )
}

/** One arm, drawn as a stroked limb so it reads as anatomy, not a stick. */
function Arm({
  id,
  glow,
  d,
  opacity = 0.5,
}: {
  id: string
  glow: string
  d: string
  opacity?: number
}) {
  return (
    <g opacity={opacity}>
      <path
        d={d}
        stroke={`url(#${id}-bone)`}
        strokeWidth={11}
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={d}
        stroke={glow}
        strokeOpacity={0.35}
        strokeWidth={11}
        strokeLinecap="round"
        fill="none"
        filter={`url(#${id}-bloom)`}
      />
    </g>
  )
}

export function ClinicalHeroVisual({ variant, className }: ClinicalHeroVisualProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const id = `cv${uid}${variant}`
  const isDoctor = variant === 'doctor'

  // Doctor reads cooler and more clinical; patient warms toward teal and adds
  // motion arcs. Both stay inside the teal/cyan family so the two states feel
  // like one product.
  const glow = isDoctor ? '#67E8F9' : '#5EEAD4'
  const deep = isDoctor ? '#3B82F6' : '#22D3EE'

  return (
    <svg
      className={`cv ${className ?? ''}`}
      viewBox="0 0 520 720"
      fill="none"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="720" gradientUnits="userSpaceOnUse">
          <stop stopColor={glow} stopOpacity="0.16" />
          <stop offset="0.45" stopColor={deep} stopOpacity="0.09" />
          <stop offset="1" stopColor={deep} stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id={`${id}-bone`} x1="200" y1="120" x2="330" y2="600" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F1F7FB" stopOpacity="0.92" />
          <stop offset="0.5" stopColor="#CFE3F0" stopOpacity="0.72" />
          <stop offset="1" stopColor="#8FB6CE" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={`${id}-canal`} x1="260" y1="160" x2="260" y2="350" gradientUnits="userSpaceOnUse">
          <stop stopColor={glow} stopOpacity="0.9" />
          <stop offset="1" stopColor={deep} stopOpacity="0.15" />
        </linearGradient>
        <radialGradient id={`${id}-joint`}>
          <stop stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="0.55" stopColor={glow} stopOpacity="0.75" />
          <stop offset="1" stopColor={deep} stopOpacity="0.25" />
        </radialGradient>
        <radialGradient id={`${id}-halo`}>
          <stop stopColor={glow} stopOpacity="0.55" />
          <stop offset="0.6" stopColor={deep} stopOpacity="0.18" />
          <stop offset="1" stopColor={deep} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-aura`}>
          <stop stopColor={glow} stopOpacity="0.4" />
          <stop offset="0.55" stopColor={deep} stopOpacity="0.14" />
          <stop offset="1" stopColor="#02060B" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-alert`}>
          <stop stopColor="#FF8A6B" stopOpacity="0.9" />
          <stop offset="1" stopColor="#FF5A3C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-sweep`} x1="0" y1="0" x2="0" y2="720" gradientUnits="userSpaceOnUse">
          <stop stopColor={glow} stopOpacity="0" />
          <stop offset="0.5" stopColor={glow} stopOpacity="0.5" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </linearGradient>

        <filter id={`${id}-soft`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <filter id={`${id}-softer`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="34" />
        </filter>
        <filter id={`${id}-bloom`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* ---------------------------------------------------------- atmosphere */}
      <g className="cv-atmos">
        {/* volumetric key light behind the subject */}
        <ellipse cx={268} cy={330} rx={230} ry={300} fill={`url(#${id}-aura)`} className="cv-breathe" />
        <ellipse
          cx={268}
          cy={330}
          rx={168}
          ry={224}
          fill={`url(#${id}-aura)`}
          filter={`url(#${id}-softer)`}
          className="cv-breathe"
        />
        {/* deep cinematic floor shadow so the figure is grounded, not floating in a void */}
        <ellipse
          cx={262}
          cy={648}
          rx={132}
          ry={22}
          fill="#01050A"
          opacity="0.7"
          filter={`url(#${id}-soft)`}
        />

        {/* concentric calibration rings */}
        <g stroke={glow} fill="none">
          <circle cx={262} cy={330} r={196} strokeOpacity="0.13" strokeWidth={1} />
          <circle cx={262} cy={330} r={228} strokeOpacity="0.08" strokeWidth={1} />
          <circle cx={262} cy={330} r={262} strokeOpacity="0.05" strokeWidth={1} />
          <circle
            cx={262}
            cy={330}
            r={196}
            strokeOpacity={0.3}
            strokeWidth={1.2}
            strokeDasharray="3 15"
            className="cv-spin"
          />
        </g>

        {/* faint measurement grid */}
        <g stroke={glow} strokeOpacity="0.05" strokeWidth={1}>
          {[120, 220, 320, 420, 520, 620].map((y) => (
            <line key={y} x1={40} y1={y} x2={480} y2={y} />
          ))}
          {[120, 200, 280, 360, 440].map((x) => (
            <line key={x} x1={x} y1={40} x2={x} y2={680} />
          ))}
        </g>

        {/* slow scan sweep */}
        <rect
          x={40}
          y={0}
          width={440}
          height={120}
          fill={`url(#${id}-sweep)`}
          opacity="0.5"
          className="cv-scan"
        />

        {/* floating particles */}
        <g className="cv-particles">
          {PARTICLES.map(([cx, cy, r, delay], i) => (
            <circle
              key={i}
              cx={cx * 5.2}
              cy={cy * 7.2}
              r={r}
              fill={glow}
              opacity={0.5}
              style={{ animationDelay: `${delay}s` }}
            />
          ))}
        </g>
      </g>

      {/* ------------------------------------------------------------- anatomy */}
      {/*
        The patient is a different pose, not a recoloured copy: the whole figure
        leans forward and the trailing leg is lifted, so switching roles reads as
        a change of activity rather than a change of colour.
      */}
      <g
        className={`cv-figure cv-figure--${variant}`}
        transform={isDoctor ? undefined : 'rotate(-4 260 330) translate(7 -6)'}
      >
        {/* translucent body shell: gives the "semi-transparent body" read */}
        <path
          d="M260 44c26 0 44 20 44 46 0 16-6 28-14 36 20 10 34 26 40 48 6 24 8 56 8 92 0 40-4 78-12 108-6 22-14 38-24 50-8 10-18 16-28 16s-20-6-28-16c-10-12-18-28-24-50-8-30-12-68-12-108 0-36 2-68 8-92 6-22 20-38 40-48-8-8-14-20-14-36 0-26 18-46 44-46z"
          fill={`url(#${id}-body)`}
          stroke={glow}
          strokeOpacity="0.22"
          strokeWidth={1.2}
        />
        {/* rim light down the leading edge, for volume */}
        <path
          d="M260 44c26 0 44 20 44 46 0 16-6 28-14 36 20 10 34 26 40 48 6 24 8 56 8 92 0 40-4 78-12 108"
          stroke={glow}
          strokeOpacity="0.4"
          strokeWidth={1.6}
          filter={`url(#${id}-bloom)`}
        />

        {/* clavicle + rib cage hint, so the torso is not an empty shell */}
        <path
          d="M206 176q54 22 108 0"
          stroke="#CFE3F0"
          strokeOpacity="0.3"
          strokeWidth={2.4}
          strokeLinecap="round"
        />
        <g stroke="#CFE3F0" strokeOpacity="0.2" strokeWidth={1.6} fill="none">
          <path d="M214 196q46 20 92 0" />
          <path d="M212 218q48 22 96 0" />
          <path d="M210 242q50 24 100 0" />
          <path d="M212 266q48 22 96 0" />
        </g>
        <path d="M236 150h48v26h-48z" fill={`url(#${id}-bone)`} opacity="0.55" />

        {/*
          Arms. The doctor's hang relaxed and symmetric; the patient's swing in
          opposition, which is what makes the stride legible at a glance.
        */}
        {isDoctor ? (
          <>
            <Arm id={id} glow={glow} d="M212 170 q-12 66 2 128" opacity={0.42} />
            <Arm id={id} glow={glow} d="M308 170 q12 66 -2 128" opacity={0.42} />
          </>
        ) : (
          <>
            <Arm id={id} glow={glow} d="M212 170 q-32 38 -40 104" opacity={0.55} />
            <Arm id={id} glow={glow} d="M308 170 q36 32 46 90" opacity={0.4} />
          </>
        )}

        <Vertebrae id={id} glow={glow} />
        <HipJoint id={id} glow={glow} />
        <KneeJoint id={id} glow={glow} accent={isDoctor} />
        {/*
          Contralateral limb. Static and dim for the doctor; lifted and swung
          back for the patient, so the two variants differ in posture as well as
          in accent.
        */}
        <g
          opacity={isDoctor ? 0.3 : 0.45}
          transform={isDoctor ? undefined : 'translate(26 -34) rotate(-11 318 470)'}
        >
          <KneeJoint id={id} glow={glow} cx={318} cy={468} />
        </g>
        {isDoctor ? (
          <g opacity="0.42">
            <path
              d="M300 366q30-14 60 2"
              stroke={glow}
              strokeWidth={2}
              fill="none"
            />
            <circle cx={330} cy={380} r={11} fill={`url(#${id}-joint)`} opacity={0.8} />
          </g>
        ) : null}
      </g>

      {/* ------------------------------------------------- patient motion arcs */}
      {isDoctor ? null : (
        <g className="cv-motion" stroke={glow} fill="none" strokeLinecap="round">
          <path d="M212 452q-34 14-44 52" strokeOpacity="0.4" strokeWidth="2.4" />
          <path d="M206 486q-26 12-34 42" strokeOpacity="0.28" strokeWidth="2" />
          <path d="M312 448q36 12 48 48" strokeOpacity="0.32" strokeWidth="2.2" />
          <path d="M262 372q-46-16-70 6" strokeOpacity="0.22" strokeWidth="1.8" />
        </g>
      )}

      {/* soft bloom pass over the lit joints, for the cinematic highlight */}
      <g filter={`url(#${id}-soft)`} opacity="0.5" pointerEvents="none">
        <ellipse cx={260} cy={470} rx={34} ry={26} fill={glow} opacity="0.5" />
        <ellipse cx={260} cy={368} rx={20} ry={18} fill={glow} opacity="0.35" />
      </g>
    </svg>
  )
}
