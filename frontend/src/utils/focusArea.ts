/**
 * Derives the patient's focus area from their own recorded data.
 *
 * No endpoint exposes a discrete "condition" or "body region" field, so this
 * looks for an anatomical term inside text the clinician actually recorded
 * (consultation titles, summaries, appointment reasons) and returns the matched
 * evidence alongside the region. If nothing matches, the caller shows the most
 * recent recorded event instead of guessing.
 *
 * Nothing here diagnoses or infers a condition - it only surfaces a term that is
 * literally present in the patient's record.
 */

/** Ordered so the most specific region wins when several are mentioned. */
const REGIONS: { label: string; patterns: RegExp[] }[] = [
  {
    label: 'Knee',
    patterns: [/\bknees?\b/i, /\bpatell(a|ofemoral)\b/i, /\btibial\b/i, /\bmeniscus\b/i, /\bacl\b/i],
  },
  {
    label: 'Shoulder',
    patterns: [/\bshoulders?\b/i, /\brotator cuff\b/i, /\bacromioclavicular\b/i, /\bhumeral\b/i],
  },
  {
    label: 'Spine',
    patterns: [/\bspine\b/i, /\blumbar\b/i, /\bthoracic\b/i, /\bcervical\b/i, /\bback pain\b/i],
  },
  {
    label: 'Hip',
    patterns: [/\bhips?\b/i, /\bfemoral head\b/i, /\bacetabul(um|ar)\b/i],
  },
  {
    label: 'Ankle & foot',
    patterns: [/\bankles?\b/i, /\bfeet\b/i, /\bfoot\b/i, /\bcalcaneus\b/i, /\bachilles\b/i],
  },
  {
    label: 'Wrist & hand',
    patterns: [/\bwrist\b/i, /\bhands?\b/i, /\bfingers?\b/i, /\bcarpal\b/i],
  },
  {
    label: 'Elbow',
    patterns: [/\belbows?\b/i, /\bolecranon\b/i],
  },
]

export interface FocusArea {
  /** Anatomical region label, or null when no term was found. */
  region: string | null
  /** The record text the label was taken from, for transparency. */
  evidence: string | null
}

/**
 * @param texts Recorded strings, most recent first - earlier matches win.
 */
export function deriveFocusArea(texts: (string | null | undefined)[]): FocusArea {
  for (const text of texts) {
    if (!text) continue
    for (const region of REGIONS) {
      if (region.patterns.some((pattern) => pattern.test(text))) {
        return { region: region.label, evidence: text.trim() }
      }
    }
  }
  return { region: null, evidence: null }
}
