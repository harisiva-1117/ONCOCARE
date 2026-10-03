import { CalendarCheck, CalendarClock, FileText } from 'lucide-react'
import { SummaryStat } from '@/components/doctor/SummaryStat'
import { formatDate } from '@/utils/formatters'
import type { DocumentRead, FollowupRead } from '@/types/api'

/**
 * Patient summary row.
 *
 * This component issues no requests of its own: the page already needs the
 * follow-up and document lists for its panels and tab badges, so passing them
 * in keeps one source of truth and avoids duplicate round trips.
 *
 * A tile that has not loaded shows an em dash rather than a zero, so a pending
 * request is never mistaken for "nothing recorded".
 */
export function PatientSummary({
  timelineCount,
  lastVisitDate,
  followups,
  documents,
}: {
  /** Event count from the already-loaded timeline response. */
  timelineCount: number | null
  /** Most recent event date from the timeline. */
  lastVisitDate: string | null
  /** Open follow-ups, or null while loading. */
  followups: FollowupRead[] | null
  /** Patient documents, or null while loading. */
  documents: DocumentRead[] | null
}) {
  const overdue = followups ? followups.filter((f) => f.is_overdue).length : 0

  return (
    <div className="stat-grid" aria-label="Patient summary">
      <SummaryStat
        icon={<CalendarCheck size={17} />}
        tone="primary"
        label="Last visit"
        value={
          lastVisitDate ? (
            formatDate(lastVisitDate)
          ) : timelineCount === 0 ? (
            <span className="stat__empty">No visits yet</span>
          ) : (
            <span className="stat__empty">—</span>
          )
        }
        hint={
          timelineCount === null
            ? 'Loading timeline…'
            : timelineCount === 1
              ? '1 timeline event'
              : `${timelineCount} timeline events`
        }
      />

      <SummaryStat
        icon={<CalendarClock size={17} />}
        tone={followups && followups.length > 0 ? 'warning' : 'neutral'}
        label="Pending follow-ups"
        value={followups ? followups.length : '—'}
        hint={
          followups === null
            ? 'Loading…'
            : overdue > 0
              ? `${overdue} overdue`
              : 'Nothing overdue'
        }
      />

      <SummaryStat
        icon={<FileText size={17} />}
        label="Documents"
        value={documents ? documents.length : '—'}
        hint={documents === null ? 'Loading…' : 'On file for this patient'}
      />
    </div>
  )
}
