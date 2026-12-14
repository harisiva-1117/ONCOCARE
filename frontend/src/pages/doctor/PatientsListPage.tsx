import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus, Search, Users } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'
import { SkeletonTable } from '@/components/ui/Spinner'
import { ApiErrorPanel } from '@/components/ui/AsyncBoundary'
import { usePatients } from '@/hooks/usePatients'
import { usePatientSummaries } from '@/hooks/usePatientSummaries'
import { formatDate, humanise } from '@/utils/formatters'
import type { ConsultationSummary } from '@/types/api'

type FilterKey = 'all' | 'active' | 'followup' | 'new'
type DerivedStatus = 'active' | 'followup' | 'pending' | 'new' | 'unknown'

const PAGE_SIZE = 10

function derivePatientStatus(summary: ConsultationSummary | 'error' | undefined): DerivedStatus {
  if (!summary || summary === 'error') return 'unknown'
  if (summary.pending_investigations !== null && summary.pending_investigations > 0) {
    return 'pending'
  }
  if (summary.open_followups !== null && summary.open_followups > 0) {
    return 'followup'
  }
  if (summary.documents_on_file === 0 && (summary.total_consultations ?? 0) === 0) {
    return 'new'
  }
  if (
    summary.pending_investigations !== null &&
    summary.open_followups !== null &&
    summary.documents_on_file !== null
  ) {
    return 'active'
  }
  return 'unknown'
}

function StatusPill({ status }: { status: DerivedStatus }) {
  switch (status) {
    case 'active':
      return <span className="badge badge--success">• Active</span>
    case 'followup':
      return <span className="badge badge--warning">Follow-up</span>
    case 'pending':
      return <span className="badge badge--info">Pending</span>
    case 'new':
      return <span className="badge badge--purple">New</span>
    default:
      return <span className="badge badge--neutral">—</span>
  }
}

export default function PatientsListPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const queryParam = params.get('q') ?? ''
  const { patients, isLoading, error, reload, search, applySearch } = usePatients()
  const [draft, setDraft] = useState(queryParam)
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all')
  const [page, setPage] = useState(1)

  const summaries = usePatientSummaries(patients.map((patient) => patient.id))

  useEffect(() => {
    setDraft(queryParam)
    applySearch(queryParam)
    setPage(1)
  }, [queryParam, applySearch])

  function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    applySearch(draft)
    setPage(1)
    setParams(draft ? { q: draft } : {}, { replace: true })
  }

  const enriched = useMemo(() => {
    return patients.map((patient) => {
      const summary = summaries[patient.id]
      const status = derivePatientStatus(summary)
      return { patient, summary, status }
    })
  }, [patients, summaries])

  const counts = useMemo(() => {
    let active = 0
    let followup = 0
    let isNew = 0
    for (const row of enriched) {
      if (row.status === 'active') active += 1
      else if (row.status === 'followup' || row.status === 'pending') followup += 1
      else if (row.status === 'new') isNew += 1
    }
    return {
      all: enriched.length,
      active,
      followup,
      new: isNew,
    }
  }, [enriched])

  const filtered = useMemo(() => {
    if (activeFilter === 'all') return enriched
    if (activeFilter === 'active') return enriched.filter((r) => r.status === 'active')
    if (activeFilter === 'followup') {
      return enriched.filter((r) => r.status === 'followup' || r.status === 'pending')
    }
    return enriched.filter((r) => r.status === 'new')
  }, [enriched, activeFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const filterTabs: { id: FilterKey; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'active', label: 'Active', count: counts.active },
    { id: 'followup', label: 'Follow-up', count: counts.followup },
    { id: 'new', label: 'New', count: counts.new },
  ]

  return (
    <div className="stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div className="page-header__title">
          <h1>Patients</h1>
        </div>
        <div className="page-header__actions">
          <form className="pl-search" onSubmit={onSubmit}>
            <Search size={15} className="pl-search__icon" aria-hidden="true" />
            <input
              type="search"
              placeholder="Search patients..."
              aria-label="Search patients"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                if (!event.target.value) {
                  applySearch('')
                  setParams({}, { replace: true })
                }
              }}
            />
          </form>
          <Link to="/doctor/patients/new" className="btn btn--primary">
            <Plus size={16} aria-hidden="true" />
            <span>Add Patient</span>
          </Link>
        </div>
      </div>

      <div className="pl-tabs" role="tablist" aria-label="Filter patients by status">
        {filterTabs.map((tab) => {
          const active = activeFilter === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`pl-tab${active ? ' is-active' : ''}`}
              onClick={() => {
                setActiveFilter(tab.id)
                setPage(1)
              }}
            >
              <span>{tab.label}</span>
              <span className="pl-tab__count">({tab.count})</span>
            </button>
          )
        })}
      </div>

      <Card flush>
        <div className="card__body card__body--flush">
          {error ? (
            <div style={{ padding: 20 }}>
              <ApiErrorPanel error={error} onRetry={reload} />
            </div>
          ) : isLoading ? (
            <div style={{ padding: 20 }}>
              <SkeletonTable rows={6} columns={6} />
            </div>
          ) : pageRows.length === 0 ? (
            <div style={{ padding: 28 }}>
              <EmptyState
                icon={<Users size={22} aria-hidden="true" />}
                title={search ? 'No patients match your search' : 'No patients in this view'}
                body={
                  search
                    ? 'Try a different name, phone number or patient code.'
                    : 'Register a patient to begin building their clinical timeline.'
                }
                actionLabel={search ? undefined : 'Add Patient'}
                onAction={search ? undefined : () => navigate('/doctor/patients/new')}
              />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table pl-table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Age / Gender</th>
                    <th>Condition</th>
                    <th>Last Visit</th>
                    <th>Next Follow-up</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map(({ patient, summary, status }) => {
                    const loading = summary === undefined
                    const agePart =
                      patient.age !== null && patient.age !== undefined
                        ? `${patient.age} yrs`
                        : null
                    const genderPart = patient.gender ? humanise(patient.gender) : null
                    const ageGender = [agePart, genderPart].filter(Boolean).join(' · ') || '—'

                    return (
                      <tr
                        key={patient.id}
                        className="pl-row"
                        onClick={() => navigate(`/doctor/patients/${patient.id}`)}
                      >
                        <td>
                          <Link
                            to={`/doctor/patients/${patient.id}`}
                            className="row-sm"
                            style={{ color: 'inherit', textDecoration: 'none' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Avatar name={patient.name} />
                            <span className="truncate">
                              <span className="table__primary">
                                {patient.name ?? patient.patient_code}
                              </span>
                              <span className="cell-sub" style={{ display: 'block' }}>
                                ID: {patient.patient_code}
                              </span>
                            </span>
                          </Link>
                        </td>

                        <td className="small muted nowrap">{ageGender}</td>

                        <td className="small table__reason">
                          {loading ? (
                            <span
                              className="skeleton"
                              style={{ display: 'block', height: 14, width: '75%' }}
                            />
                          ) : summary && summary !== 'error' ? (
                            <span
                              className="truncate"
                              style={{ display: 'block', maxWidth: 260 }}
                              title={summary.last_summary ?? undefined}
                            >
                              {summary.last_summary ?? 'No consultation recorded'}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="small muted nowrap">
                          {loading ? (
                            <span
                              className="skeleton"
                              style={{ display: 'block', height: 14, width: 72 }}
                            />
                          ) : summary && summary !== 'error' && summary.last_consultation_date ? (
                            formatDate(summary.last_consultation_date)
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="small muted nowrap">
                          {loading ? (
                            <span
                              className="skeleton"
                              style={{ display: 'block', height: 14, width: 72 }}
                            />
                          ) : summary && summary !== 'error' && summary.next_appointment ? (
                            formatDate(summary.next_appointment)
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="small nowrap">
                          {loading ? (
                            <span
                              className="skeleton"
                              style={{ display: 'block', height: 22, width: 78 }}
                            />
                          ) : (
                            <StatusPill status={status} />
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!isLoading && filtered.length > 0 ? (
          <footer className="card__footer spread">
            <p className="xsmall muted">
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} patient
              {filtered.length === 1 ? '' : 's'}
            </p>
            <div className="pl-pagination">
              <button
                type="button"
                className="pl-page-btn"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`pl-page-btn${n === safePage ? ' is-active' : ''}`}
                  onClick={() => setPage(n)}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                className="pl-page-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </footer>
        ) : null}
      </Card>
    </div>
  )
}
