import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileText,
  FlaskConical,
  Users,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { ApiErrorPanel } from '@/components/ui/AsyncBoundary'
import { Card } from '@/components/ui/Card'
import { ListRow } from '@/components/ui/Dashboard'
import { MetricCard } from '@/components/doctor/MetricCard'
import { StatusBadge } from '@/components/ui/StatusBadges'
import { SkeletonStats } from '@/components/ui/Spinner'
import { useDoctorDashboard, useFollowupStats } from '@/hooks/useDashboard'
import { formatDate, formatDateTime, humanise } from '@/utils/formatters'

/**
 * Doctor Analytics.
 *
 * Scope discipline: there is no analytics endpoint in this API, so nothing here
 * is modelled, forecast or extrapolated. Every figure is a count the two
 * existing dashboard endpoints actually returned:
 *
 *   GET /api/dashboard/doctor
 *   GET /api/dashboard/doctor/followup-stats
 *
 * Both return nullable counts, so a null is shown as "not reported" rather than
 * being silently coerced to 0 - which would read as a real measurement.
 */
export default function DoctorAnalyticsPage() {
  const dashboard = useDoctorDashboard()
  const stats = useFollowupStats()

  const data = dashboard.data
  const isLoading = dashboard.isLoading && !data

  /*
   * Follow-up pipeline. The two endpoints overlap (the dashboard carries the
   * same follow-up counters), so the stats endpoint is preferred and the
   * dashboard is the documented fallback. Both are real values; neither is
   * computed here.
   */
  const pipeline = useMemo(() => {
    const s = stats.data
    const pick = (fromStats: number | null | undefined, fromDashboard: number | undefined) =>
      fromStats ?? fromDashboard ?? null

    return {
      total: s?.total ?? null,
      pending: pick(s?.pending, data?.pending_followups),
      overdue: pick(s?.overdue, data?.overdue_followups),
      highPriority: pick(s?.high_priority, data?.high_priority_followups),
      completed: pick(s?.completed, data?.completed_followups),
      missed: pick(s?.missed, data?.missed_followups),
      cancelled: pick(s?.cancelled, data?.cancelled_followups),
    }
  }, [stats.data, data])

  /*
   * A distribution bar is legitimate here because these are real categories of a
   * real total returned by the API. It is a part-to-whole of one response, not a
   * time series, so no axis or trend is implied.
   */
  const breakdown = useMemo(() => {
    const rows = [
      { label: 'Completed', value: pipeline.completed, tone: 'success' },
      { label: 'Pending', value: pipeline.pending, tone: 'info' },
      { label: 'Overdue', value: pipeline.overdue, tone: 'danger' },
      { label: 'Missed', value: pipeline.missed, tone: 'warning' },
      { label: 'Cancelled', value: pipeline.cancelled, tone: 'neutral' },
    ].filter((row) => typeof row.value === 'number' && row.value > 0) as {
      label: string
      value: number
      tone: string
    }[]

    const sum = rows.reduce((acc, row) => acc + row.value, 0)
    return { rows, sum }
  }, [pipeline])

  if (dashboard.error) {
    return <ApiErrorPanel error={dashboard.error} onRetry={dashboard.reload} />
  }

  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle="Live counts from your clinic record. Nothing here is modelled or forecast."
      />

      {isLoading ? (
        <SkeletonStats count={4} />
      ) : data ? (
        <div className="stack">
          <div className="kpi-grid">
            <MetricCard
              label="Patients under care"
              value={data.total_patients}
              caption={`Record window: last ${data.window_days} days`}
              tone="primary"
              icon={<Users size={16} />}
              to="/doctor/patients"
            />
            <MetricCard
              label="Patients with recent activity"
              value={data.recent_patients.length}
              caption="Patients with recent activity"
              tone="info"
              icon={<ClipboardList size={16} />}
              to="/doctor/consultations"
            />
            <MetricCard
              label="Overdue follow-ups"
              value={pipeline.overdue ?? '—'}
              caption={
                pipeline.overdue === null
                  ? 'Not reported'
                  : pipeline.overdue === 0
                    ? 'Nothing overdue'
                    : 'Past the due date'
              }
              tone="danger"
              icon={<AlertTriangle size={16} />}
              to="/doctor/followups"
            />
            <MetricCard
              label="Tests awaiting results"
              value={data.pending_investigations}
              caption="Investigations still pending"
              tone="warning"
              icon={<FlaskConical size={16} />}
              to="/doctor/investigations"
            />
          </div>

          <div className="split-2">
            <div className="stack">
              <Card
                title="Follow-up pipeline"
                subtitle="Every follow-up on file, grouped by the status the backend reports"
              >
                {breakdown.sum === 0 ? (
                  <p className="muted small">
                    No follow-ups are recorded in this window.
                  </p>
                ) : (
                  <div className="stack">
                    {/*
                      Part-to-whole of one real total. Each segment's width is its
                      share of the sum actually returned, so the bar cannot imply
                      a distribution the API did not report.
                    */}
                    <div
                      className="dist-bar"
                      role="img"
                      aria-label={breakdown.rows
                        .map((row) => `${row.label}: ${row.value}`)
                        .join(', ')}
                    >
                      {breakdown.rows.map((row) => (
                        <span
                          key={row.label}
                          className={`dist-bar__seg dist-bar__seg--${row.tone}`}
                          style={{ flexGrow: row.value }}
                        />
                      ))}
                    </div>

                    <ul className="list-reset stack-sm">
                      {breakdown.rows.map((row) => (
                        <li className="dist-row" key={row.label}>
                          <span className={`dot dot--${row.tone}`} aria-hidden="true" />
                          <span className="grow">{row.label}</span>
                          <strong>{row.value}</strong>
                          <span className="small muted nowrap">
                            {Math.round((row.value / breakdown.sum) * 100)}%
                          </span>
                        </li>
                      ))}
                    </ul>

                    <p className="xsmall subtle">
                      {breakdown.sum} follow-up{breakdown.sum === 1 ? '' : 's'} counted
                      {pipeline.highPriority !== null
                        ? ` · ${pipeline.highPriority} high priority`
                        : ''}
                      .
                    </p>
                  </div>
                )}
              </Card>

              <Card title="Patients needing attention" subtitle="Flagged by the dashboard from recent activity">
                {data.patients_requiring_attention.length === 0 ? (
                  <p className="muted small">No patients currently flagged.</p>
                ) : (
                  <ul className="list-reset">
                    {data.patients_requiring_attention.map((patient) => (
                      <ListRow
                        key={patient.id}
                        to={`/doctor/patients/${patient.id}`}
                        title={patient.name ?? patient.patient_code}
                        meta={
                          patient.age !== null || patient.gender ? (
                            <span>
                              {patient.age !== null ? `${patient.age} yrs` : ''}
                              {patient.age !== null && patient.gender ? ' · ' : ''}
                              {humanise(patient.gender)}
                            </span>
                          ) : undefined
                        }
                        trailing={
                          <span className="row-wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                            {patient.reasons.map((reason) => (
                              <span className="badge badge--warning" key={reason}>
                                {reason}
                              </span>
                            ))}
                          </span>
                        }
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="stack">
              <Card title="Appointment load">
                <ul className="list-reset stack-sm">
                  <StatLine
                    icon={<CalendarDays size={16} />}
                    label="Scheduled today"
                    value={data.todays_appointments}
                    to="/doctor/appointments"
                  />
                  <StatLine
                    icon={<CalendarDays size={16} />}
                    label="Upcoming"
                    value={data.scheduled_appointments_upcoming}
                    to="/doctor/appointments"
                  />
                  <StatLine
                    icon={<FileText size={16} />}
                    label="Documents on file"
                    value={data.total_documents}
                    to="/doctor/documents"
                  />
                </ul>
              </Card>

              <Card
                title="Today's appointments"
                action={
                  <Link to="/doctor/appointments" className="btn btn--ghost btn--sm">
                    View all
                  </Link>
                }
              >
                {data.todays_appointment_list.length === 0 ? (
                  <p className="muted small">Nothing scheduled for today.</p>
                ) : (
                  <ul className="list-reset">
                    {data.todays_appointment_list.map((appointment) => (
                      <ListRow
                        key={appointment.id}
                        title={appointment.patient_name ?? appointment.patient_code ?? 'Patient'}
                        meta={
                          <span>
                            {formatDateTime(appointment.appointment_date)}
                            {appointment.reason ? ` · ${appointment.reason}` : ''}
                          </span>
                        }
                        trailing={<StatusBadge status={appointment.status} />}
                      />
                    ))}
                  </ul>
                )}
              </Card>

              {stats.error ? (
                <Card title="Follow-up statistics">
                  <p className="small muted">
                    The detailed follow-up statistics could not be loaded. The dashboard totals
                    above are still accurate.
                  </p>
                </Card>
              ) : null}

              <Card title="Overdue follow-ups" subtitle="Past their due date">
                {data.missed_followup_list.length === 0 ? (
                  <p className="muted small">
                    <CheckCircle2 size={14} aria-hidden="true" /> Nothing overdue.
                  </p>
                ) : (
                  <ul className="list-reset">
                    {data.missed_followup_list.map((followup) => (
                      <ListRow
                        key={followup.id}
                        to={`/doctor/patients/${followup.patient_id}`}
                        title={followup.title}
                        meta={<span>{formatDate(followup.due_date)}</span>}
                        trailing={<StatusBadge status={followup.status} />}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

function StatLine({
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
    <ListRow
      to={to}
      icon={icon}
      title={label}
      trailing={<strong className="kpi__value">{value}</strong>}
    />
  )
}
