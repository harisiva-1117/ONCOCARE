import { useMemo, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Pill,
  TrendingUp,
} from 'lucide-react'
import { ApiErrorPanel } from '@/components/ui/AsyncBoundary'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/Card'
import { ListRow } from '@/components/ui/Dashboard'
import { MetricCard } from '@/components/doctor/MetricCard'
import { RecoveryProgress } from '@/components/patient/RecoveryProgress'
import { PatientDateDrawer } from '@/components/patient/PatientDateDrawer'
import { usePatientDashboard } from '@/hooks/useDashboard'
import { useReadiness } from '@/hooks/useReadiness'
import { formatDate, formatRelativeDay, humanise } from '@/utils/formatters'

/**
 * Patient Progress.
 *
 * The only quantitative progress figure this API can support is
 * `readiness_score` from GET /api/consultations/{patient_id}/readiness, which
 * the backend computes from the patient's own records. There is no pain score,
 * mobility reading, range-of-motion value or adherence percentage anywhere in the
 * API, so none is shown - a progress page that invented them would be fiction.
 *
 * Everything else here is a count or a date the API actually returned.
 */
export default function PatientProgressPage() {
  const { data, isLoading, error, reload } = usePatientDashboard()
  const readiness = useReadiness(data?.patient.id)
  const [openDate, setOpenDate] = useState<string | null>(null)

  /**
   * Milestones are grouped from `recent_care_events`, which carries one entry
   * per real consultation, appointment, investigation, medication, follow-up and
   * document. Grouping by type gives a genuine record history without inventing
   * stages.
   */
  const milestones = useMemo(() => {
    const events = data?.recent_care_events ?? []
    const byType = new Map<string, { label: string; count: number; latest: string }>()

    for (const event of events) {
      const existing = byType.get(event.type)
      if (existing) {
        existing.count += 1
        // The API returns newest-first, so the first sighting is the latest.
        continue
      }
      byType.set(event.type, {
        label: humanise(event.type),
        count: 1,
        latest: event.date,
      })
    }

    return [...byType.values()]
  }, [data])

  const completedFollowups = data?.counts.completed_followups ?? 0
  const totalFollowups =
    completedFollowups + (data?.pending_followups.length ?? 0) + (data?.counts.missed_followups ?? 0)

  if (error) {
    return <ApiErrorPanel error={error} onRetry={reload} />
  }

  if (isLoading && !data) {
    return (
      <>
        <PageHeader title="My progress" subtitle="Calculated from the records your clinic keeps." />
        <Card title="Loading your progress…">
          <div className="stack-sm">
            <div className="skeleton" style={{ height: 12 }} />
            <div className="skeleton" style={{ height: 96 }} />
          </div>
        </Card>
      </>
    )
  }

  if (!data) return null

  return (
    <>
      <PageHeader
        title="My progress"
        subtitle="Calculated from the visits, tests and follow-ups on your record. Nothing here is estimated."
      />

      <div className="stack">
        <div className="kpi-grid">
          <MetricCard
            label="Readiness score"
            value={readiness.data?.readiness_score ?? '—'}
            caption={
              readiness.data?.readiness_score === null || readiness.data?.readiness_score === undefined
                ? readiness.isLoading
                  ? 'Calculating…'
                  : 'Not calculated yet'
                : 'Out of 100, from your records'
            }
            tone="primary"
            icon={<TrendingUp size={16} />}
          />
          <MetricCard
            label="Consultations"
            value={data.counts.total_consultations}
            caption="Reviews with your doctor"
            tone="info"
            icon={<CheckCircle2 size={16} />}
            to="/patient/consultations"
          />
          <MetricCard
            label="Follow-ups completed"
            value={completedFollowups}
            caption={totalFollowups > 0 ? `of ${totalFollowups} on record` : 'None recorded'}
            tone="success"
            icon={<ClipboardCheck size={16} />}
            to="/patient/followups"
          />
          <MetricCard
            label="Documents"
            value={data.counts.total_documents}
            caption="On your file"
            tone="warning"
            icon={<FileText size={16} />}
            to="/patient/documents"
          />
        </div>

        <div className="split-2">
          <div className="stack">
            <Card title="Readiness" subtitle="Calculated by your clinic from your record">
              <ReadinessDetail
                score={readiness.data?.readiness_score ?? null}
                readyForConsultation={readiness.data?.ready_for_consultation ?? null}
                isLoading={readiness.isLoading}
                error={readiness.error}
                lastConsultation={readiness.data?.last_consultation_date ?? null}
                nextAppointment={readiness.data?.next_appointment ?? null}
              />
            </Card>

            <Card title="Recovery journey" subtitle="Built from the visits, tests and follow-ups on your file">
              <RecoveryProgress
                events={data.recent_care_events}
                score={readiness.data?.readiness_score ?? null}
              />
            </Card>

            <Card
              title="Your timeline"
              subtitle="Select any date to open the records recorded on it"
            >
              {data.recent_care_events.length === 0 ? (
                <p className="muted small">No activity recorded yet.</p>
              ) : (
                <div className="timeline">
                  {data.recent_care_events.map((event, index) => (
                    <button
                      type="button"
                      key={`${event.reference_id ?? index}`}
                      className="timeline__item timeline__item--button"
                      onClick={() => setOpenDate(event.date)}
                      aria-label={`Open your records for ${formatDate(event.date)}`}
                    >
                      <span className="timeline__dot" />
                      <span className="timeline__head">
                        <span className="strong small">{event.title}</span>
                        <span className="timeline__time">{formatDate(event.date)}</span>
                      </span>
                      {event.description ? (
                        <span className="timeline__card small muted">{event.description}</span>
                      ) : null}
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className="stack">
            <Card title="What is on your record" subtitle="Counts of everything recorded for you">
              <ul className="list-reset stack-sm">
                <RecordLine
                  icon={<CalendarDays size={16} />}
                  label="Appointments"
                  value={data.counts.total_appointments}
                  to="/patient/appointments"
                />
                <RecordLine
                  icon={<ClipboardCheck size={16} />}
                  label="Follow-ups completed"
                  value={completedFollowups}
                  to="/patient/followups"
                />
                <RecordLine
                  icon={<ClipboardCheck size={16} />}
                  label="Follow-ups open"
                  value={data.pending_followups.length}
                  to="/patient/followups"
                />
                <RecordLine
                  icon={<Pill size={16} />}
                  label="Active medications"
                  value={data.counts.active_medications}
                  to="/patient/medications"
                />
                <RecordLine
                  icon={<FlaskConical size={16} />}
                  label="Tests awaiting results"
                  value={data.pending_investigations.length}
                  to="/patient/investigations"
                />
                <RecordLine
                  icon={<FileText size={16} />}
                  label="Documents"
                  value={data.counts.total_documents}
                  to="/patient/documents"
                />
              </ul>
            </Card>

            <Card title="Recorded activity" subtitle="Grouped by what was documented">
              {milestones.length === 0 ? (
                <p className="muted small">Nothing recorded yet.</p>
              ) : (
                <ul className="list-reset">
                  {milestones.map((milestone) => (
                    <ListRow
                      key={milestone.label}
                      title={milestone.label}
                      meta={<span>Latest {formatDate(milestone.latest)}</span>}
                      trailing={<strong>{milestone.count}</strong>}
                    />
                  ))}
                </ul>
              )}
            </Card>

            {/*
              `missing_information` comes from the readiness endpoint and lists
              what the backend itself flagged as absent. Surfacing it helps the
              patient prepare, without us guessing what is missing.
            */}
            {readiness.data?.missing_information && readiness.data.missing_information.length > 0 ? (
              <Card title="Your doctor has asked for" subtitle="Flagged as outstanding on your record">
                <ul className="list-reset stack-sm">
                  {readiness.data.missing_information.map((item) => (
                    <li className="small" key={item}>
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
        </div>
      </div>

      <PatientDateDrawer
        patientId={data.patient.id}
        date={openDate}
        isOpen={openDate !== null}
        onClose={() => setOpenDate(null)}
      />
    </>
  )
}

function RecordLine({
  icon,
  label,
  value,
  to,
}: {
  icon: React.ReactNode
  label: string
  value: number
  to: string
}) {
  return (
    <ListRow to={to} icon={icon} title={label} trailing={<strong>{value}</strong>} />
  )
}

/**
 * Readiness detail. A null score is stated explicitly - it is never rendered as
 * 0, which a patient would reasonably read as "no progress".
 */
function ReadinessDetail({
  score,
  readyForConsultation,
  isLoading,
  error,
  lastConsultation,
  nextAppointment,
}: {
  score: number | null
  readyForConsultation: boolean | null
  isLoading: boolean
  error: string | null
  lastConsultation: string | null
  nextAppointment: string | null
}) {
  return (
    <div className="readiness">
      <div className="readiness__head">
        <span className="readiness__label">Readiness score</span>
        {score !== null ? (
          <span className="readiness__value">
            {score}
            <span className="readiness__unit">/100</span>
          </span>
        ) : null}
      </div>

      {isLoading ? (
        <div className="skeleton" style={{ height: 8, borderRadius: 999 }} />
      ) : score !== null ? (
        <>
          <div
            className="readiness__track"
            role="meter"
            aria-valuenow={score}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Readiness score"
          >
            <span
              className="readiness__fill"
              style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
            />
          </div>
          <p className="small muted" style={{ marginTop: 'var(--sp-3)' }}>
            {readyForConsultation === true
              ? 'Your clinic has marked you ready for your next consultation.'
              : readyForConsultation === false
                ? 'Your clinic has noted more information is needed before your next consultation.'
                : 'Readiness for your next consultation has not been assessed.'}
          </p>
        </>
      ) : (
        <p className="small muted">
          {error
            ? 'Your readiness score could not be loaded right now.'
            : 'No readiness score has been calculated for your record yet. Your clinic calculates this from your visits, tests and follow-ups.'}
        </p>
      )}

      {lastConsultation ? (
        <p className="xsmall subtle" style={{ marginTop: 'var(--sp-2)' }}>
          Last visit {formatDate(lastConsultation)}
        </p>
      ) : null}
      {nextAppointment ? (
        <p className="xsmall subtle">
          Next appointment {formatDate(nextAppointment)} ·{' '}
          {formatRelativeDay(nextAppointment)}
        </p>
      ) : null}
    </div>
  )
}
