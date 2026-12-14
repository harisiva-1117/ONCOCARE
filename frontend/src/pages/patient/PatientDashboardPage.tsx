import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  ClipboardCheck,
  FileText,
  Pill,
  Stethoscope,
  TrendingUp,
} from 'lucide-react'
import { ApiErrorPanel } from '@/components/ui/AsyncBoundary'
import { Card } from '@/components/ui/Card'
import { ListRow } from '@/components/ui/Dashboard'
import { FollowupStatusBadge, PriorityBadge, StatusBadge } from '@/components/ui/StatusBadges'
import { SkeletonStats } from '@/components/ui/Spinner'
import { DashboardHero } from '@/components/doctor/DashboardHero'
import { MetricCard } from '@/components/doctor/MetricCard'
import { RecoveryProgress } from '@/components/patient/RecoveryProgress'
import { FocusAreaCard } from '@/components/medical/MedicalVisuals'
import { CareAssistantPanel } from '@/components/patient/CareAssistantPanel'
import { PatientDateDrawer } from '@/components/patient/PatientDateDrawer'
import { usePatientDashboard } from '@/hooks/useDashboard'
import { useReadiness } from '@/hooks/useReadiness'
import { useAuth } from '@/hooks/useAuth'
import { deriveFocusArea } from '@/utils/focusArea'
import {
  firstName,
  formatDate,
  formatDateTime,
  formatRelativeDay,
  greetingForNow,
  humanise,
} from '@/utils/formatters'

export default function PatientDashboardPage() {
  const { user } = useAuth()
  const { data, isLoading, error, reload } = usePatientDashboard()
  const patientId = data?.patient.id
  const readiness = useReadiness(patientId)
  const [openDate, setOpenDate] = useState<string | null>(null)

  const focusArea = useMemo(
    () =>
      deriveFocusArea(
        (data?.recent_care_events ?? []).flatMap((event) => [event.title, event.description]),
      ),
    [data],
  )

  return (
    <>
      {error ? (
        <ApiErrorPanel error={error} onRetry={reload} />
      ) : isLoading && !data ? (
        <SkeletonStats count={4} />
      ) : data ? (
        <div className="stack">
          {/*
            Patient hero: light theme, reassuring copy and a mobility visual. The
            focus card only ever states an anatomical term that literally appears
            in this patient's own records (see utils/focusArea.ts).
          */}
          <DashboardHero
            eyebrow={greetingForNow()}
            title={data.patient.name ?? firstName(user?.name)}
            subtitle="Your recovery journey"
            strapline="Stay consistent. Move better. Live healthier."
            actions={[
              { label: 'My appointments', to: '/patient/appointments', variant: 'primary' },
              { label: 'My documents', to: '/patient/documents', variant: 'secondary' },
            ]}
            side={
              <FocusAreaCard
                region={focusArea.region}
                evidence={focusArea.evidence}
              />
            }
            variant="mobility"
          />

          <div className="kpi-grid">
            <MetricCard
              label="Next appointment"
              value={data.next_appointment?.appointment_date ? formatDate(data.next_appointment.appointment_date) : 'None'}
              caption={
                data.next_appointment?.appointment_date
                  ? formatRelativeDay(data.next_appointment.appointment_date)
                  : 'Nothing scheduled'
              }
              tone="info"
              icon={<CalendarDays size={16} />}
              to="/patient/appointments"
            />
            <MetricCard
              label="Follow-up due"
              value={data.pending_followups.length}
              caption={data.pending_followups.length === 1 ? '1 open follow-up' : 'Open follow-ups'}
              tone="warning"
              icon={<ClipboardCheck size={16} />}
              to="/patient/followups"
            />
            <MetricCard
              label="Medications"
              value={data.counts.active_medications}
              caption="Currently active"
              tone="success"
              icon={<Pill size={16} />}
              to="/patient/medications"
            />
            <MetricCard
              label="Documents"
              value={data.counts.total_documents}
              caption="On your file"
              tone="primary"
              icon={<FileText size={16} />}
              to="/patient/documents"
            />
          </div>

          <div className="split-2">
            <div className="stack">
              <Card title="Recovery progress" subtitle="Based on your recorded visits, tests and follow-ups">
                <RecoveryProgress
                  events={data.recent_care_events}
                  score={readiness.data?.readiness_score ?? null}
                />
                {/*
                  readiness_score is computed server-side. It is only rendered
                  when present - a null score shows the honest "not available"
                  line instead of a misleading 0%.
                */}
                <ReadinessBlock
                  score={readiness.data?.readiness_score ?? null}
                  isLoading={readiness.isLoading}
                  error={readiness.error}
                  lastConsultation={readiness.data?.last_consultation_date ?? null}
                />
              </Card>

              <Card
                title="Upcoming appointment"
                action={
                  <Link to="/patient/appointments" className="btn btn--ghost btn--sm">
                    View details
                  </Link>
                }
              >
                {data.next_appointment?.appointment_date ? (
                  <div className="stack-sm">
                    <p className="strong">{formatDateTime(data.next_appointment.appointment_date)}</p>
                    <p className="muted small">
                      {humanise(data.next_appointment.appointment_type ?? null)}
                      {data.next_appointment.doctor_name
                        ? ` with ${data.next_appointment.doctor_name}`
                        : ''}
                    </p>
                    {data.next_appointment.reason ? (
                      <p className="small">{data.next_appointment.reason}</p>
                    ) : null}
                    <p className="xsmall subtle">
                      {formatRelativeDay(data.next_appointment.appointment_date)}
                      {data.next_appointment.status
                        ? ` · ${humanise(data.next_appointment.status)}`
                        : ''}
                    </p>
                  </div>
                ) : (
                  <p className="muted small">
                    You have no upcoming appointment. Your doctor will schedule the next visit.
                  </p>
                )}
              </Card>

              <Card title="Follow-ups">
                {data.pending_followups.length === 0 ? (
                  <p className="muted small">Nothing is due right now.</p>
                ) : (
                  <ul className="list-reset">
                    {data.pending_followups.map((followup) => (
                      <ListRow
                        key={followup.id}
                        title={followup.title}
                        meta={
                          <>
                            <span>{formatDate(followup.due_date)}</span>
                            <span className="dot-sep">{formatRelativeDay(followup.due_date)}</span>
                          </>
                        }
                        trailing={
                          <span className="row-sm">
                            <PriorityBadge priority={followup.priority} />
                            <FollowupStatusBadge status={followup.status} />
                          </span>
                        }
                      />
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Tests awaiting results">
                {data.pending_investigations.length === 0 ? (
                  <p className="muted small">No pending investigations.</p>
                ) : (
                  <ul className="list-reset">
                    {data.pending_investigations.map((investigation) => (
                      <ListRow
                        key={investigation.id}
                        title={investigation.name}
                        meta={
                          <>
                            <span>{investigation.category ?? 'Investigation'}</span>
                            {investigation.investigation_date ? (
                              <span className="dot-sep">{formatDate(investigation.investigation_date)}</span>
                            ) : null}
                          </>
                        }
                        trailing={<StatusBadge status={investigation.status} />}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="stack">
              {/*
                Every date is a button: clicking opens the same records the doctor
                sees for that day, in the patient light theme.
              */}
              <Card
                title="Your care journey"
                subtitle="Select any date to see what was recorded"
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

              <Card title="My records">
                <div className="stack-sm">
                  <ListRow to="/patient/appointments" icon={<CalendarDays size={16} />} title="Appointments" />
                  <ListRow to="/patient/followups" icon={<ClipboardCheck size={16} />} title="Follow-ups" />
                  <ListRow to="/patient/medications" icon={<Pill size={16} />} title="Medications" />
                  <ListRow to="/patient/documents" icon={<FileText size={16} />} title="Documents" />
                  <ListRow to="/patient/progress" icon={<TrendingUp size={16} />} title="Progress" />
                </div>
              </Card>

              {/* Care Assistant: restates records that already exist, in plainer
                  language. It offers no advice and no clinical interpretation. */}
              <CareAssistantPanel
                latestEvent={data.recent_care_events[0] ?? null}
                nextAppointment={data.next_appointment}
              />

              <Card title="Need help?">
                <p className="small muted">
                  If your symptoms change or something looks wrong, contact your clinic rather than
                  waiting for your next appointment.
                </p>
                <Link to="/patient/appointments" className="btn btn--ghost btn--sm" style={{ marginTop: 8 }}>
                  <Stethoscope size={15} aria-hidden="true" />
                  <span>Contact your clinic</span>
                </Link>
              </Card>
            </div>
          </div>
        </div>
      ) : null}

      <PatientDateDrawer
        patientId={patientId ?? ''}
        date={openDate}
        isOpen={openDate !== null}
        onClose={() => setOpenDate(null)}
      />
    </>
  )
}

/**
 * Server-computed readiness, or an explicit statement that none is available.
 * Never falls back to 0, which would read as "no progress".
 */
function ReadinessBlock({
  score,
  isLoading,
  error,
  lastConsultation,
}: {
  score: number | null
  isLoading: boolean
  error: string | null
  lastConsultation: string | null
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
            <span className="readiness__fill" style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
          </div>
          <p className="xsmall subtle">
            Calculated from your records
            {lastConsultation ? ` · last visit ${formatDate(lastConsultation)}` : ''}.
          </p>
        </>
      ) : (
        <p className="xsmall subtle">
          {error
            ? 'Your readiness score could not be loaded right now.'
            : 'No readiness score has been calculated for your record yet.'}
        </p>
      )}
    </div>
  )
}
