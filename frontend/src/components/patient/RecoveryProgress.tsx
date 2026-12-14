import { Check } from 'lucide-react'
import type { TimelineItem } from '@/types/api'
import { formatDate } from '@/utils/formatters'

interface RecoveryStage {
  label: string
  date: string | null
  state: 'done' | 'current' | 'upcoming'
}

/**
 * Build the recovery rail from the typed care events the API already returns.
 *
 * `recent_care_events` carries one entry per consultation, appointment,
 * investigation, medication, follow-up and document, so the rail is derived from
 * what actually happened rather than from a separate request. No numeric
 * recovery score, mobility reading or pain score is shown, because none of
 * those exist anywhere in the API - inventing them would be fiction.
 */
function buildStages(events: TimelineItem[]): RecoveryStage[] {
  if (events.length === 0) return []

  // The API returns these newest-first.
  const newestFirst = events
  const oldestFirst = [...events].reverse()

  const firstEvent = oldestFirst[0]
  const lastEvent = newestFirst[0]

  const stages: RecoveryStage[] = []

  // 1. Where the journey started.
  if (firstEvent) {
    stages.push({ label: 'First visit', date: firstEvent.date, state: 'done' })
  }

  // 2. Clinical reviews completed - the visits that measure progress.
  const reviews = events.filter((event) => event.type === 'consultation')
  if (reviews.length > 1) {
    const latestReview = reviews[0]
    stages.push({
      label: `${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'} recorded`,
      date: latestReview?.date ?? null,
      state: 'done',
    })
  }

  // 3. Investigations on record.
  const investigations = events.filter((event) => event.type === 'investigation')
  const pendingInvestigation = investigations.find((event) =>
    /pending|awaiting|ordered/i.test(`${event.description ?? ''} ${event.title}`),
  )
  if (pendingInvestigation) {
    stages.push({
      label: 'Test result pending',
      date: pendingInvestigation.date,
      state: 'current',
    })
  } else if (investigations.length > 0) {
    stages.push({
      label: `${investigations.length} ${
        investigations.length === 1 ? 'test' : 'tests'
      } on record`,
      date: investigations[0]?.date ?? null,
      state: 'done',
    })
  }

  // 4. Open follow-ups the patient is waiting on.
  const openFollowups = events.filter(
    (event) => event.type === 'followup' && !/completed/i.test(event.title),
  )
  if (openFollowups.length > 0) {
    stages.push({
      label: 'Follow-up due',
      date: openFollowups[0]?.date ?? null,
      state: pendingInvestigation ? 'upcoming' : 'current',
    })
  }

  // 5. Where the patient stands right now.
  if (lastEvent && !stages.some((stage) => stage.date === lastEvent.date)) {
    stages.push({ label: 'Latest update', date: lastEvent.date, state: 'current' })
  }

  return stages
}

/**
 * Patient recovery journey rail.
 *
 * Deliberately qualitative and entirely data-driven: every stage corresponds to
 * a record the backend returned.
 */
/** The four reference milestones, marked only from records actually on file. */
const MILESTONE_LABELS = ['Assessment', 'Treatment', 'Rehabilitation', 'Recovery'] as const

function buildMilestones(events: TimelineItem[]): RecoveryStage[] {
  const has = (types: string[]) => events.some((event) => types.includes(event.type))
  const hasOpenFollowup = events.some(
    (event) =>
      (event.type === 'followup' || event.type === 'follow_up') &&
      !/completed/i.test(event.title),
  )

  const reached = [
    has(['consultation', 'appointment']),
    has(['investigation', 'medication']),
    has(['followup', 'follow_up']),
    events.length > 0 && !hasOpenFollowup,
  ]

  let currentAssigned = false
  return MILESTONE_LABELS.map((label, index) => {
    if (reached[index]) {
      return { label, date: null, state: 'done' as const }
    }
    if (!currentAssigned) {
      currentAssigned = true
      return { label, date: null, state: 'current' as const }
    }
    return { label, date: null, state: 'upcoming' as const }
  })
}

export function RecoveryProgress({
  events,
  score = null,
}: {
  events: TimelineItem[]
  /**
   * Server-computed readiness score, when one exists. Rendered as a circular
   * gauge. A null score is stated explicitly and is never shown as 0%.
   */
  score?: number | null
}) {
  const stages = buildStages(events)
  const milestones = buildMilestones(events)

  if (stages.length === 0) {
    return (
      <div className="recovery-journey">
        {score !== null ? <RecoveryGauge score={score} /> : null}
        <MilestoneStrip milestones={milestones} />
        <p className="muted small">
          Your recovery journey will appear here as your visits, tests and follow-ups are
          recorded.
        </p>
      </div>
    )
  }

  const currentStage = stages.find((stage) => stage.state === 'current')

  return (
    <div className="recovery-journey">
      {score !== null ? <RecoveryGauge score={score} /> : null}
      <MilestoneStrip milestones={milestones} />
      <ol className="recovery-journey__rail">
        {stages.map((stage, index) => (
          <li
            key={`${stage.label}-${index}`}
            className={`recovery-journey__stage is-${stage.state}`}
          >
            <span className="recovery-journey__marker" aria-hidden="true">
              {stage.state === 'done' ? <Check size={10} strokeWidth={3} color="#fff" /> : null}
            </span>
            <span className="recovery-journey__label">{stage.label}</span>
            {stage.date ? (
              <span className="recovery-journey__date">{formatDate(stage.date)}</span>
            ) : null}
          </li>
        ))}
      </ol>

      <p className="small muted">
        {currentStage
          ? `Current stage: ${currentStage.label}.`
          : 'Your latest record is shown above. Your care team will add the next step.'}
      </p>
    </div>
  )
}

/**
 * Four-step reference milestone strip. States are derived from the records on
 * file, so this reads as evidence of activity rather than a clinical verdict.
 */
function MilestoneStrip({ milestones }: { milestones: RecoveryStage[] }) {
  return (
    <div className="recovery-milestones-wrap">
      <ol className="recovery-milestones" aria-label="Care milestones">
        {milestones.map((milestone, index) => (
          <li key={`${milestone.label}-${index}`} className={`recovery-milestone is-${milestone.state}`}>
            <span className="recovery-milestone__dot" aria-hidden="true">
              {milestone.state === 'done' ? <Check size={10} strokeWidth={3} color="#fff" /> : null}
            </span>
            <span className="recovery-milestone__label">{milestone.label}</span>
          </li>
        ))}
      </ol>
      <p className="xsmall subtle">Milestones reflect the records on your file, not a clinical assessment.</p>
    </div>
  )
}

/**
 * Circular readiness gauge (Reference Screen 8).
 *
 * The number is the server-computed `readiness_score`; it is never invented and
 * never coerced to a percentage when the backend has not calculated one.
 */
function RecoveryGauge({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score))
  const radius = 42
  const circumference = 2 * Math.PI * radius
  const dash = (clamped / 100) * circumference

  return (
    <div className="recovery-gauge">
      <svg
        className="recovery-gauge__ring"
        width="104"
        height="104"
        viewBox="0 0 104 104"
        role="meter"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Readiness score"
      >
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          stroke="var(--c-surface-3)"
          strokeWidth="9"
        />
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          stroke="url(#recovery-gauge-grad)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          transform="rotate(-90 52 52)"
        />
        <defs>
          <linearGradient id="recovery-gauge-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--c-primary)" />
            <stop offset="100%" stopColor="var(--c-info)" />
          </linearGradient>
        </defs>
      </svg>

      <div className="recovery-gauge__label">
        <span className="recovery-gauge__value">{clamped}</span>
        <span className="recovery-gauge__unit">/100 readiness</span>
      </div>
    </div>
  )
}

export default RecoveryProgress
