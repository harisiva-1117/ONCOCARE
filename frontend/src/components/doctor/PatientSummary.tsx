import { CalendarCheck, CalendarClock, FileText, Pill } from 'lucide-react'
import { SummaryStat } from '@/components/doctor/SummaryStat'
import { formatDate } from '@/utils/formatters'
import type { DocumentRead, FollowupRead, MedicationRead } from '@/types/api'

/**
 * Four summary cards matching Reference Screen 4:
 * Last Visit, Next Follow-up, Total Documents, Ongoing Medications.
 */
export function PatientSummary({
  timelineCount,
  lastVisitDate,
  nextFollowUpDate,
  followups,
  documents,
  medications,
}: {
  timelineCount: number | null
  lastVisitDate: string | null
  nextFollowUpDate: string | null
  followups: FollowupRead[] | null
  documents: DocumentRead[] | null
  medications: MedicationRead[] | null
}) {
  const overdue = followups ? followups.filter((f) => f.is_overdue).length : 0
  const activeMeds = medications ? medications.filter((m) => m.status === 'active').length : null

  return (
    <div className="stat-grid stat-grid--4" aria-label="Patient summary">
      <SummaryStat
        icon={<CalendarCheck size={17} />}
        tone="primary"
        label="Last Visit"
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
        tone={overdue > 0 ? 'warning' : 'primary'}
        label="Next Follow-up"
        value={
          nextFollowUpDate ? (
            formatDate(nextFollowUpDate)
          ) : followups === null ? (
            <span className="stat__empty">—</span>
          ) : (
            <span className="stat__empty">Not scheduled</span>
          )
        }
        hint={
          followups === null
            ? 'Loading…'
            : overdue > 0
              ? `${overdue} overdue · ${followups.length} open`
              : `${followups.length} open follow-up${followups.length === 1 ? '' : 's'}`
        }
      />

      <SummaryStat
        icon={<FileText size={17} />}
        tone="primary"
        label="Total Documents"
        value={documents ? `${documents.length} file${documents.length === 1 ? '' : 's'}` : '—'}
        hint={documents === null ? 'Loading…' : 'On file for this patient'}
      />

      <SummaryStat
        icon={<Pill size={17} />}
        tone="success"
        label="Ongoing Medications"
        value={activeMeds !== null ? `${activeMeds} active` : '—'}
        hint={
          medications === null
            ? 'Loading…'
            : `${medications.length} total prescribed`
        }
      />
    </div>
  )
}
