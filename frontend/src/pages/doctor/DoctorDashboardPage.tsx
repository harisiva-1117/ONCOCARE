import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarDays,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Pill,
  UserPlus,
  Users,
} from 'lucide-react'
import * as followupsApi from '@/api/followups'
import { ComparisonBarChart, StatusDonutChart } from '@/components/charts/Charts'
import { ApiErrorPanel } from '@/components/ui/AsyncBoundary'
import { Card } from '@/components/ui/Card'
import { ListPanel, ListRow, StatStrip } from '@/components/ui/Dashboard'
import { AppointmentStatusBadge, PriorityBadge } from '@/components/ui/StatusBadges'
import { SkeletonStats } from '@/components/ui/Spinner'
import { AIInsightPanel, DashboardHero } from '@/components/doctor/DashboardHero'
import { MetricCard } from '@/components/doctor/MetricCard'
import { useDoctorDashboard } from '@/hooks/useDashboard'
import { useAuth } from '@/hooks/useAuth'
import { useApi } from '@/hooks/useApi'
import {
  formatDateTime,
  formatRelativeDay,
  greetingForNow,
  humanise,
} from '@/utils/formatters'

export default function DoctorDashboardPage() {
  const { data, isLoading, error, reload } = useDoctorDashboard()
  const stats = useApi(useCallback(() => followupsApi.getFollowupStats(), []))
  const { user } = useAuth()

  return (
    <>
      {error ? (
        <ApiErrorPanel error={error} onRetry={reload} />
      ) : isLoading && !data ? (
        <SkeletonStats count={4} />
      ) : data ? (
        <div className="stack-xl">
          {/* Hero: greeting and positioning on the left, a large 3D knee
              visualisation with an anatomical callout in its own column on the
              right. No text ever sits over the imagery. */}
          <DashboardHero
            eyebrow={`${greetingForNow()},`}
            title={user?.name ?? 'Doctor'}
            strapline="Your clinical workspace"
            subtitle="Understand the patient. Make better clinical decisions."
            actions={[
              { label: "Today's appointments", to: '/doctor/appointments', variant: 'primary' },
              { label: 'Pending follow-ups', to: '/doctor/followups', variant: 'secondary' },
            ]}            variant="knee"
            callout={{
              title: 'Knee Joint',
              parts: ['Femur', 'Patella', 'Cartilage', 'Meniscus', 'Tibia'],
              linkLabel: '3D View',
            }}
          />

          <AIInsightPanel
            pendingInvestigations={data.pending_investigations}
            overdueFollowups={data.overdue_followups}
            todaysAppointments={data.todays_appointments}
            patientsNeedingAttention={data.patients_requiring_attention.length}
            actionTo="/doctor/patients"
            actionLabel="Open the patients needing attention"
          />

          {/* Every value below is a field on GET /api/dashboard/doctor. */}
          <div className="kpi-grid">
            <MetricCard
              label="Total patients"
              value={data.total_patients}
              caption="Registered under your care"
              icon={<Users size={16} />}
              to="/doctor/patients"
            />
            <MetricCard
              label="Today's appointments"
              value={data.todays_appointments}
              caption={`${data.scheduled_appointments_upcoming} scheduled upcoming`}
              icon={<CalendarDays size={16} />}
              to="/doctor/appointments"
            />
            <MetricCard
              label="Pending follow-ups"
              value={data.pending_followups}
              caption={`${data.overdue_followups} overdue · ${data.high_priority_followups} high priority`}
              icon={<ClipboardCheck size={16} />}
              to="/doctor/followups?status=pending"
            />
            {/* No doctor-wide "reports to review" endpoint exists. The closest
                truthful mapping is investigations ordered but not yet resulted. */}
            <MetricCard
              label="Reports to review"
              value={data.pending_investigations}
              caption="Investigations awaiting results"
              icon={<FlaskConical size={16} />}
              to="/doctor/investigations?status=pending"
            />
          </div>

          <StatStrip
            items={[
              { label: 'High priority follow-ups', value: data.high_priority_followups },
              { label: 'Completed follow-ups', value: data.completed_followups },
              { label: 'Missed follow-ups', value: data.missed_followups },
              { label: 'Cancelled follow-ups', value: data.cancelled_followups },
              { label: 'Pending investigations', value: data.pending_investigations },
              { label: 'Documents on file', value: data.total_documents },
            ]}
          />

          <div className="split-2">
            <div className="stack">
              <Card title="Today's appointments" subtitle={formatDateTime(data.generated_at)}>
                {data.todays_appointment_list.length === 0 ? (
                  <p className="muted small">No appointments scheduled for today.</p>
                ) : (
                  <ul className="list-reset">
                    {data.todays_appointment_list.map((appointment) => (
                      <ListRow
                        key={appointment.id}
                        to={`/doctor/patients/${appointment.patient_id}`}
                        title={appointment.patient_name ?? appointment.patient_id}
                        meta={
                          <>
                            <span>{humanise(appointment.appointment_type)}</span>
                            {appointment.reason ? (
                              <span className="dot-sep">{appointment.reason}</span>
                            ) : null}
                          </>
                        }
                        trailing={
                          appointment.status ? (
                            <AppointmentStatusBadge status={appointment.status} />
                          ) : null
                        }
                      />
                    ))}
                  </ul>
                )}
              </Card>

              <Card
                title="Patients requiring attention"
                subtitle={`Scored over the last ${data.window_days} days`}
                flush
              >
                <div style={{ padding: '8px 20px 14px' }}>
                  {data.patients_requiring_attention.length === 0 ? (
                    <p className="muted small" style={{ padding: '12px 0' }}>
                      Nothing needs attention right now.
                    </p>
                  ) : (
                    <ul className="list-reset">
                      {data.patients_requiring_attention.map((patient) => (
                        <ListRow
                          key={patient.id}
                          to={`/doctor/patients/${patient.id}`}
                          icon={<AlertTriangle size={16} aria-hidden="true" />}
                          title={patient.name ?? patient.patient_code}
                          meta={
                            <>
                              <span>{patient.patient_code}</span>
                              {patient.age !== null ? <span className="dot-sep">{patient.age} yrs</span> : null}
                            </>
                          }
                          trailing={
                            <span className="row-sm">
                              {patient.reasons.slice(0, 2).map((reason) => (
                                <span key={reason} className="badge badge--warning">
                                  {humanise(reason)}
                                </span>
                              ))}
                            </span>
                          }
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </Card>

              <Card title="Pending follow-ups" subtitle="Oldest first">
                {data.pending_followup_list.length === 0 ? (
                  <p className="muted small">No pending follow-ups.</p>
                ) : (
                  <ul className="list-reset">
                    {data.pending_followup_list.slice(0, 8).map((followup) => (
                      <ListRow
                        key={followup.id}
                        to={`/doctor/patients/${followup.patient_id}`}
                        title={followup.patient_name ?? followup.patient_id}
                        meta={
                          <>
                            <span>{followup.title}</span>
                            <span className="dot-sep">{formatRelativeDay(followup.due_date)}</span>
                          </>
                        }
                        trailing={<PriorityBadge priority={followup.priority} />}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="stack">
              <Card title="Follow-up status mix">
                <StatusDonutChart
                  data={[
                    { label: 'Pending', value: data.pending_followups },
                    { label: 'Completed', value: data.completed_followups },
                    { label: 'Missed', value: data.missed_followups },
                    { label: 'Cancelled', value: data.cancelled_followups },
                  ]}
                />
              </Card>

              {stats.data ? (
                <Card title="Follow-up totals">
                  <div className="chart-frame">
                    <ComparisonBarChart
                      data={[
                        { label: 'Pending', value: stats.data.pending ?? 0 },
                        { label: 'Completed', value: stats.data.completed ?? 0 },
                        { label: 'Missed', value: stats.data.missed ?? 0 },
                        { label: 'Cancelled', value: stats.data.cancelled ?? 0 },
                        { label: 'High priority', value: stats.data.high_priority ?? 0 },
                        { label: 'Overdue', value: stats.data.overdue ?? 0 },
                      ]}
                      primaryName="Follow-ups"
                      secondaryName=""
                    />
                  </div>
                </Card>
              ) : null}

              <ListPanel
                title="Recently registered patients"
                action={
                  <Link to="/doctor/patients" className="btn btn--ghost btn--sm">
                    View all
                  </Link>
                }
                empty="No patients registered yet."
              >
                {data.recent_patients.map((patient) => (
                  <ListRow
                    key={patient.id}
                    to={`/doctor/patients/${patient.id}`}
                    title={patient.name ?? patient.patient_code}
                    meta={<span>{patient.patient_code}</span>}
                  />
                ))}
              </ListPanel>

              <Card title="Quick actions">
                <div className="stack-sm">
                  <QuickLink
                    to="/doctor/patients/new"
                    icon={<UserPlus size={16} />}
                    label="Register patient"
                  />
                  <QuickLink to="/doctor/patients" icon={<Users size={16} />} label="Browse patients" />
                  <QuickLink to="/doctor/appointments" icon={<CalendarDays size={16} />} label="Manage appointments" />
                  <QuickLink to="/doctor/followups" icon={<ClipboardCheck size={16} />} label="Work through follow-ups" />
                  <QuickLink to="/doctor/investigations" icon={<FlaskConical size={16} />} label="Review investigations" />
                  <QuickLink to="/doctor/medications" icon={<Pill size={16} />} label="Review medications" />
                  <QuickLink to="/doctor/documents" icon={<FileText size={16} />} label="Upload documents" />
                </div>
              </Card>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

function QuickLink({ to, icon, label }: { to: string; icon: React.ReactNode; label: string }) {
  return (
    <Link to={to} className="dropdown__item" style={{ color: 'inherit', textDecoration: 'none' }}>
      <span
        className="icon-soft--primary"
        style={{ display: 'grid', placeItems: 'center', padding: 6, borderRadius: 8 }}
      >
        {icon}
      </span>
      <span>{label}</span>
    </Link>
  )
}