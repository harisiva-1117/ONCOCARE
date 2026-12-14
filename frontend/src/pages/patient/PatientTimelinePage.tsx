import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileText,
  FlaskConical,
  Pill,
  TrendingUp,
} from 'lucide-react'
import { ApiErrorPanel } from '@/components/ui/AsyncBoundary'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonLine, Spinner } from '@/components/ui/Spinner'
import { PatientDateDrawer } from '@/components/patient/PatientDateDrawer'
import { MobilityVisualization } from '@/components/medical/MedicalVisuals'
import { getPatientTimeline } from '@/api/patients'
import { useApi } from '@/hooks/useApi'
import { usePatientDashboard } from '@/hooks/useDashboard'
import { formatDate, humanise } from '@/utils/formatters'
import type { TimelineItem } from '@/types/api'

/**
 * Screen 9 - "My Care Journey".
 *
 * A dedicated, patient-facing timeline of everything recorded for this patient.
 * Rows are grouped by calendar date and worded in plain language; clicking a date
 * opens the light-theme Patient Date Details drawer for everything on that day.
 *
 * The data comes from `GET /api/patients/{id}/timeline`, which a patient is
 * authorised to read for their own record only.
 */
export default function PatientTimelinePage() {
  const { data: dashboard, isLoading: isCalendarLoading, error: calendarError, reload } =
    usePatientDashboard()
  const patientId = dashboard?.patient.id
  const [openDate, setOpenDate] = useState<string | null>(null)

  const loader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return getPatientTimeline(patientId)
  }, [patientId])
  const timeline = useApi(loader, [patientId], { enabled: Boolean(patientId) })

  const events = useMemo(() => timeline.data?.events ?? [], [timeline.data?.events])

  const grouped = useMemo(() => {
    const byDate = new Map<string, TimelineItem[]>()
    for (const event of events) {
      const existing = byDate.get(event.date)
      if (existing) existing.push(event)
      else byDate.set(event.date, [event])
    }
    return [...byDate.entries()].sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
  }, [events])

  if (calendarError) {
    return <ApiErrorPanel error={calendarError} onRetry={reload} />
  }

  return (
    <>
      <PageHeader
        title="My Care Journey"
        subtitle="A timeline of your consultations, reports, medications and documents."
      />

      <div className="stack">
        <section className="journey-hero">
          <div className="journey-hero__copy">
            <p className="hero__eyebrow">Your recovery, in order</p>
            <h2 className="journey-hero__title">Every step of your care, in one place.</h2>
            <p className="small muted">
              Select any date to open the records your clinic saved for that day.
            </p>
            <div className="hero__actions">
              <Link to="/patient/progress" className="btn btn--secondary btn--sm">
                <TrendingUp size={15} aria-hidden="true" />
                <span>View my progress</span>
              </Link>
              <Link to="/patient/appointments" className="btn btn--ghost btn--sm">
                <CalendarDays size={15} aria-hidden="true" />
                <span>My appointments</span>
              </Link>
            </div>
          </div>
          <div className="journey-hero__visual" aria-hidden="true">
            <MobilityVisualization size="lg" />
          </div>
        </section>

        <Card
          title="Timeline"
          subtitle="Newest first. Each entry is a record your care team saved."
        >
          {!patientId || (isCalendarLoading && !dashboard) ? (
            <div className="row" style={{ gap: 10 }} aria-live="polite">
              <Spinner label="Loading your care journey" />
              <span className="small muted">Loading your care journey…</span>
            </div>
          ) : timeline.isLoading ? (
            <TimelineSkeleton />
          ) : timeline.error ? (
            <ApiErrorPanel error={timeline.error} onRetry={timeline.reload} />
          ) : grouped.length === 0 ? (
            <EmptyState
              title="Your journey starts here"
              body="As soon as your clinic records a visit, test, medication or document, it will appear on this timeline."
              icon={<ClipboardList size={22} aria-hidden="true" />}
            />
          ) : (
            <ol className="timeline timeline--patient">
              {grouped.map(([date, dayEvents]) => (
                <li key={date} className="timeline__row">
                  <button
                    type="button"
                    className="timeline__item"
                    onClick={() => setOpenDate(date)}
                    aria-haspopup="dialog"
                    aria-label={`Open your records for ${formatDate(date)}`}
                  >
                    <span
                      className={`timeline__dot timeline__dot--${dotTone(dayEvents[0]?.type)}`}
                      aria-hidden="true"
                    />
                    <span className="timeline__head">
                      <span className="timeline__heading">
                        <span className="timeline__title strong">{formatDate(date)}</span>
                      </span>
                      <span className="timeline__time">
                        {dayEvents.length === 1 ? '1 record' : `${dayEvents.length} records`}
                      </span>
                    </span>
                    <span className="timeline__card">
                      <span className="timeline__day-list">
                        {dayEvents.map((event, index) => (
                          <span
                            className="timeline__day-item"
                            key={`${event.reference_id ?? event.title}-${index}`}
                          >
                            <span className="timeline__type">
                              <TypeIcon type={event.type} />
                              {humanise(event.type)}
                            </span>
                            <span className="timeline__day-title">{event.title}</span>
                            {event.description ? (
                              <span className="timeline__day-desc">{event.description}</span>
                            ) : null}
                          </span>
                        ))}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <PatientDateDrawer
        patientId={patientId ?? ''}
        date={openDate}
        isOpen={openDate !== null}
        onClose={() => setOpenDate(null)}
      />
    </>
  )
}

function TimelineSkeleton() {
  return (
    <div className="stack" aria-hidden="true">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} style={{ paddingLeft: 'var(--sp-6)' }}>
          <SkeletonLine width="28%" height={13} />
          <div style={{ marginTop: 10 }}>
            <SkeletonLine width="100%" height={54} />
          </div>
        </div>
      ))}
    </div>
  )
}

function dotTone(type?: string): string {
  switch (type) {
    case 'consultation':
      return 'primary'
    case 'appointment':
      return 'success'
    case 'investigation':
      return 'info'
    case 'medication':
      return 'purple'
    case 'followup':
    case 'follow_up':
      return 'warning'
    default:
      return 'neutral'
  }
}

function TypeIcon({ type }: { type: string }) {
  const size = 12
  switch (type) {
    case 'consultation':
      return <ClipboardList size={size} aria-hidden="true" />
    case 'appointment':
      return <CalendarClock size={size} aria-hidden="true" />
    case 'investigation':
      return <FlaskConical size={size} aria-hidden="true" />
    case 'medication':
      return <Pill size={size} aria-hidden="true" />
    case 'followup':
    case 'follow_up':
      return <ClipboardCheck size={size} aria-hidden="true" />
    case 'document':
      return <FileText size={size} aria-hidden="true" />
    default:
      return <ClipboardList size={size} aria-hidden="true" />
  }
}
