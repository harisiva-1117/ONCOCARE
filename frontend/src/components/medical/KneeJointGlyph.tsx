/**
 * KneeJointGlyph - the small floating clinical visual that sits beside the
 * login card.
 *
 * Deliberately a compact, high-contrast joint read rather than a cartoon
 * anatomy illustration: femoral condyles, patella and tibial plateau rendered
 * with the same lighting language as ClinicalHeroVisual so the two read as one
 * asset family.
 */
export function KneeJointGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={`kj ${className ?? ''}`}
      viewBox="0 0 88 88"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="kj-bone" x1="18" y1="8" x2="70" y2="80" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EAF6FC" />
          <stop offset="1" stopColor="#7FA8C4" />
        </linearGradient>
        <radialGradient id="kj-joint" cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="#FFFFFF" />
          <stop offset="0.6" stopColor="#67E8F9" stopOpacity="0.8" />
          <stop offset="1" stopColor="#3B82F6" stopOpacity="0.25" />
        </radialGradient>
        <radialGradient id="kj-aura">
          <stop stopColor="#22D3EE" stopOpacity="0.55" />
          <stop offset="1" stopColor="#22D3EE" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="44" cy="44" r="42" fill="url(#kj-aura)" opacity="0.5" />
      <circle cx="44" cy="44" r="33" stroke="#67E8F9" strokeOpacity="0.22" strokeWidth="1" />
      <circle
        cx="44"
        cy="44"
        r="33"
        stroke="#67E8F9"
        strokeOpacity="0.45"
        strokeWidth="1"
        strokeDasharray="2 9"
      />

      {/* femur */}
      <path
        d="M35 12h18v26q0 9-9 11-9-2-9-11z"
        fill="url(#kj-bone)"
        stroke="#67E8F9"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <ellipse cx="37" cy="45" rx="9" ry="11" fill="url(#kj-bone)" />
      <ellipse cx="51" cy="45" rx="9" ry="11" fill="url(#kj-bone)" />
      {/* patella */}
      <ellipse cx="44" cy="52" rx="5.5" ry="6.5" fill="url(#kj-joint)" />
      {/* tibia */}
      <path
        d="M30 58h28l-4 12H34z"
        fill="url(#kj-bone)"
        stroke="#67E8F9"
        strokeOpacity="0.4"
        strokeWidth="1"
      />
      <path d="M38 70h12l2 8H36z" fill="url(#kj-bone)" opacity="0.8" />
    </svg>
  )
}
