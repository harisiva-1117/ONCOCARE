import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { UserPlus, Users } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'
import { TextField } from '@/components/ui/FormFields'
import { SkeletonTable } from '@/components/ui/Spinner'
import { ApiErrorPanel } from '@/components/ui/AsyncBoundary'
import { usePatients } from '@/hooks/usePatients'
import { usePatientSummaries } from '@/hooks/usePatientSummaries'
import { formatDate, humanise } from '@/utils/formatters'

/**
 * Row status, derived only from counts the summary endpoint actually returned.
 * The fields are nullable in the schema, so a null is treated as "unknown"
 * rather than silently counted as zero.
 */
function PatientStatusBadge({
  pendingInvestigations,
  openFollowups,
  documentsOnFile,
}: {
  pendingInvestigations: number | null
  openFollowups: number | null
  documentsOnFile: number | null
}) {
  if (pendingInvestigations !== null && pendingInvestigations > 0) {
    return (
      <span className="badge badge--warning" title={`${pendingInvestigations} awaiting results`}>
        Awaiting results
      </span>
    )
  }
  if (openFollowups !== null && openFollowups > 0) {
    return (
      <span className="badge badge--info" title={`${openFollowups} open follow-up(s)`}>
        Follow-up pending
      </span>
    )
  }
  if (documentsOnFile === 0) {
    return <span className="badge badge--neutral">New patient</span>
  }
  /*
    Only claim "On track" when the backend actually confirmed there is nothing
    outstanding. If every signal came back null we know nothing about this
    patient's status, so say so rather than defaulting to a reassuring label
    that was never verified.
  */
  if (
    pendingInvestigations !== null &&
    openFollowups !== null &&
    documentsOnFile !== null
  ) {
    return <span className="badge badge--success">On track</span>
  }
  return (
    <span className="badge badge--neutral" title="Status could not be determined from the available data">
      Status unknown
    </span>
  )
}

export default function PatientsListPage() {
  const [params, setParams] = useSearchParams()
  const queryParam = params.get('q') ?? ''
  const { patients, isLoading, error, reload, search, applySearch } = usePatients()
  const [draft, setDraft] = useState(queryParam)

  // Condition / last visit / next follow-up / status are not on GET /api/patients;
  // they come from the per-patient consultation summary. One bounded fan-out per
  // rendered page of results, with a skeleton cell while each row resolves.
  const summaries = usePatientSummaries(patients.map((patient) => patient.id))

  // The topbar search navigates here with ?q=..., so keep the box in sync.
  useEffect(() => {
    setDraft(queryParam)
    applySearch(queryParam)
  }, [queryParam, applySearch])

  function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    applySearch(draft)
    setParams(draft ? { q: draft } : {}, { replace: true })
  }

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="Everyone registered under your care."
        breadcrumbs={[{ label: 'Dashboard', to: '/doctor/dashboard' }, { label: 'Patients' }]}
        actions={
          <Link to="/doctor/patients/new" className="btn btn--primary">
            <UserPlus size={16} aria-hidden="true" />
            <span>Register patient</span>
          </Link>
        }
      />

      {/* Avatar/name leading column, then the demographics a clinician scans
          for. Readability is preserved: plain table, generous row height, no
          imagery competing with the data. */}
      <Card flush>
        <form className="filter-bar" onSubmit={onSubmit}>
          <div className="grow" style={{ maxWidth: 360 }}>
            <TextField
              label="Search"
              type="search"
              placeholder="Name, phone or email"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" loading={isLoading && search !== draft}>
            Search
          </Button>
        </form>

        <div className="card__body">
          {error ? (
            <ApiErrorPanel error={error} onRetry={reload} />
          ) : isLoading ? (
            <SkeletonTable rows={6} columns={8} />
          ) : patients.length === 0 ? (
            <EmptyState
              icon={<Users size={22} aria-hidden="true" />}
              title={search ? 'No patients match your search' : 'No patients yet'}
              body={
                search
                  ? 'Try a different name, phone number or email address.'
                  : 'Register your first patient to start building their record.'
              }
              actionLabel={search ? undefined : 'Register patient'}
              onAction={search ? undefined : () => undefined}
            />
          ) : (
            <div className="table-wrap">
              <table className="table table--roomy">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Age</th>
                    <th>Gender</th>
                    <th>Last consultation</th>
                    <th>Last visit</th>
                    <th>Next follow-up</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {patients.map((patient) => {
                    const summary = summaries[patient.id]
                    const loading = summary === undefined

                    return (
                      <tr key={patient.id}>
                        <td>
                          <Link
                            to={`/doctor/patients/${patient.id}`}
                            className="row-sm"
                            style={{ color: 'inherit' }}
                          >
                            <Avatar name={patient.name} />
                            <span className="truncate">
                              <span className="table__primary">{patient.name}</span>
                              <span className="cell-sub" style={{ display: 'block' }}>
                                {patient.patient_code}
                              </span>
                            </span>
                          </Link>
                        </td>

                        <td className="small muted">
                          {patient.age !== null && patient.age !== undefined
                            ? `${patient.age} yrs`
                            : '—'}
                        </td>

                        <td className="small">
                          {patient.gender ? humanise(patient.gender) : '—'}
                        </td>

                        {/* Last recorded consultation summary, straight from
                            GET /api/consultations/{id}/summary. There is no
                            discrete "condition" field on any endpoint, so the
                            clinician's own recorded summary is shown instead of
                            a derived diagnosis. */}
                        <td className="small muted table__reason">
                          {loading ? (
                            <span className="skeleton" style={{ display: 'block', height: 14, width: '80%' }} />
                          ) : summary && summary !== 'error' ? (
                            <span className="truncate" title={summary.last_summary ?? undefined}>
                              {summary.last_summary ?? 'No consultation recorded'}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="small muted nowrap">
                          {loading ? (
                            <span className="skeleton" style={{ display: 'block', height: 14, width: 64 }} />
                          ) : summary && summary !== 'error' ? (
                            summary.last_consultation_date
                              ? formatDate(summary.last_consultation_date)
                              : '—'
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="small nowrap">
                          {loading ? (
                            <span className="skeleton" style={{ display: 'block', height: 14, width: 64 }} />
                          ) : summary && summary !== 'error' ? (
                            summary.next_appointment ? (
                              <span className="badge badge--info">
                                {formatDate(summary.next_appointment)}
                              </span>
                            ) : (
                              <span className="muted">Not scheduled</span>
                            )
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="small nowrap">
                          {loading ? (
                            <span className="skeleton" style={{ display: 'block', height: 20, width: 92 }} />
                          ) : summary && summary !== 'error' ? (
                            <PatientStatusBadge
                              pendingInvestigations={summary.pending_investigations}
                              openFollowups={summary.open_followups}
                              documentsOnFile={summary.documents_on_file}
                            />
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="right">
                          <Link
                            to={`/doctor/patients/${patient.id}`}
                            className="btn btn--ghost btn--sm"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!isLoading && patients.length > 0 ? (
          <footer className="card__footer">
            <p className="small muted">
              Showing {patients.length} patient{patients.length === 1 ? '' : 's'}
              {search ? ` matching “${search}”` : ''}
            </p>
          </footer>
        ) : null}
      </Card>
    </>
  )
}