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
export function RecoveryProgress({ events }: { events: TimelineItem[] }) {
  const stages = buildStages(events)

  if (stages.length === 0) {
    return (
      <div className="recovery-journey">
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

export default RecoveryProgress
