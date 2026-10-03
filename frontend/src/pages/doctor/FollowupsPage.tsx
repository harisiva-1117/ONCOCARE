import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ClipboardCheck, Plus } from 'lucide-react'
import * as followupsApi from '@/api/followups'
import * as patientsApi from '@/api/patients'
import { toApiError, type ApiError } from '@/api/client'
import { ComparisonBarChart } from '@/components/charts/Charts'
import { PageHeader } from '@/components/layout/PageHeader'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormFields'
import { FollowupStatusBadge, PriorityBadge } from '@/components/ui/StatusBadges'
import { SkeletonTable } from '@/components/ui/Spinner'
import { StatStrip } from '@/components/ui/Dashboard'
import { useApi } from '@/hooks/useApi'
import { FOLLOWUP_PRIORITIES, FOLLOWUP_STATUSES } from '@/utils/permissions'
import { formatDate, formatRelativeDay, humanise } from '@/utils/formatters'
import type {
  FollowupCreate,
  FollowupListParams,
  FollowupPriority,
  FollowupRead,
  FollowupStatus,
} from '@/types/api'

const STATUS_OPTIONS = FOLLOWUP_STATUSES.map((value) => ({ value, label: humanise(value) }))
const PRIORITY_OPTIONS = FOLLOWUP_PRIORITIES.map((value) => ({ value, label: humanise(value) }))

export default function FollowupsPage() {
  const [params, setParams] = useSearchParams()
  const statusFilter = (params.get('status') as FollowupStatus | null) ?? ''
  const priorityFilter = (params.get('priority') as FollowupPriority | null) ?? ''
  const patientFilter = params.get('patient_id') ?? ''

  const listParams: FollowupListParams = {
    status: statusFilter || undefined,
    priority: priorityFilter || undefined,
    patient_id: patientFilter || undefined,
    limit: 100,
  }
  const key = JSON.stringify(listParams)
  const loader = useCallback(
    () => followupsApi.listFollowups(listParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )

  const { data, isLoading, error, reload } = useApi(loader, [key])
  const stats = useApi(useCallback(() => followupsApi.getFollowupStats(), []))
  const [isEditorOpen, setIsEditorOpen] = useState(false)

  const followups = data ?? []

  function setFilter(next: Partial<Record<'status' | 'priority' | 'patient_id', string>>) {
    const merged = {
      status: statusFilter,
      priority: priorityFilter,
      patient_id: patientFilter,
      ...next,
    }
    const clean = Object.entries(merged).filter(([, v]) => v) as [string, string][]
    setParams(Object.fromEntries(clean), { replace: true })
  }

  async function markComplete(followup: FollowupRead) {
    // FollowupUpdate requires every field of the schema, so the current values
    // are echoed back rather than sent as nulls.
    await followupsApi.updateFollowup(followup.id, {
      title: followup.title,
      description: followup.description,
      instructions: followup.instructions,
      due_date: followup.due_date,
      status: 'completed',
      priority: followup.priority,
      completed_at: new Date().toISOString(),
    })
    reload()
    stats.reload()
  }

  return (
    <>
      <PageHeader
        title="Follow-ups"
        subtitle="Track recovery check-ins and close the loop with each patient."
        breadcrumbs={[{ label: 'Dashboard', to: '/doctor/dashboard' }, { label: 'Follow-ups' }]}
        actions={
          <Button icon={<Plus size={16} aria-hidden="true" />} onClick={() => setIsEditorOpen(true)}>
            New follow-up
          </Button>
        }
      />

      <div className="stack">
        {stats.data ? (
          <>
            <StatStrip
              items={[
                { label: 'Total', value: stats.data.total ?? 0 },
                { label: 'Pending', value: stats.data.pending ?? 0 },
                { label: 'Completed', value: stats.data.completed ?? 0 },
                { label: 'Missed', value: stats.data.missed ?? 0 },
                { label: 'High priority', value: stats.data.high_priority ?? 0 },
                { label: 'Overdue', value: stats.data.overdue ?? 0 },
              ]}
            />
            <Card title="Follow-up breakdown">
              <div className="chart-frame">
                <ComparisonBarChart
                  data={[
                    { label: 'Pending', value: stats.data.pending ?? 0 },
                    { label: 'Completed', value: stats.data.completed ?? 0 },
                    { label: 'Missed', value: stats.data.missed ?? 0 },
                    { label: 'Cancelled', value: stats.data.cancelled ?? 0 },
                  ]}
                  primaryName="Follow-ups"
                  secondaryName=""
                />
              </div>
            </Card>
          </>
        ) : null}

        <Card flush>
          <div className="filter-bar">
            <SelectField
              label="Status"
              options={STATUS_OPTIONS}
              placeholder="All statuses"
              value={statusFilter}
              onChange={(event) => setFilter({ status: event.target.value })}
            />
            <SelectField
              label="Priority"
              options={PRIORITY_OPTIONS}
              placeholder="All priorities"
              value={priorityFilter}
              onChange={(event) => setFilter({ priority: event.target.value })}
            />
            {patientFilter ? (
              <Button variant="secondary" onClick={() => setFilter({ patient_id: '' })}>
                Clear patient filter
              </Button>
            ) : null}
          </div>

          <div className="card__body">
            {error ? (
              <Alert variant="error">
                {error.message}
                <div style={{ marginTop: 8 }}>
                  <Button variant="secondary" size="sm" onClick={reload}>
                    Retry
                  </Button>
                </div>
              </Alert>
            ) : isLoading ? (
              <SkeletonTable rows={6} columns={5} />
            ) : followups.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck size={22} aria-hidden="true" />}
                title="No follow-ups"
                body="Create a follow-up to start tracking a patient's recovery."
                actionLabel="New follow-up"
                onAction={() => setIsEditorOpen(true)}
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Patient</th>
                      <th>Title</th>
                      <th>Due</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {followups.map((followup) => (
                      <tr key={followup.id}>
                        <td className="table__primary">{followup.patient_name ?? '—'}</td>
                        <td className="small truncate" style={{ maxWidth: 240 }}>
                          {followup.title}
                        </td>
                        <td className="small muted">
                          {formatDate(followup.due_date)}
                          <span className="cell-sub" style={{ display: 'block' }}>
                            {formatRelativeDay(followup.due_date)}
                          </span>
                        </td>
                        <td>
                          <PriorityBadge priority={followup.priority} />
                        </td>
                        <td>
                          {followup.status ? (
                            <FollowupStatusBadge status={followup.status} />
                          ) : (
                            <span className="subtle">—</span>
                          )}
                        </td>
                        <td className="right nowrap">
                          {followup.status !== 'completed' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                void markComplete(followup).catch(() => reload())
                              }}
                            >
                              Mark complete
                            </Button>
                          ) : (
                            <span className="xsmall subtle">
                              {formatDate(followup.completed_at)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      </div>

      <FollowupEditor
        isOpen={isEditorOpen}
        defaultPatientId={patientFilter}
        onClose={() => setIsEditorOpen(false)}
        onSaved={() => {
          setIsEditorOpen(false)
          reload()
          stats.reload()
        }}
      />
    </>
  )
}

function FollowupEditor({
  isOpen,
  defaultPatientId,
  onClose,
  onSaved,
}: {
  isOpen: boolean
  defaultPatientId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState({
    patient_id: defaultPatientId,
    title: '',
    description: '',
    instructions: '',
    due_date: '',
    priority: 'medium' as FollowupPriority,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [apiError, setApiError] = useState<ApiError | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const patients = useApi(useCallback(() => patientsApi.listPatients({ limit: 100 }), []))

  async function submit() {
    setApiError(null)
    const next: Record<string, string> = {}
    if (!form.patient_id) next.patient_id = 'Select a patient'
    if (!form.title.trim()) next.title = 'Give the follow-up a short title'
    if (!form.due_date) next.due_date = 'Choose a due date'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setIsSaving(true)
    try {
      const payload: FollowupCreate = {
        patient_id: form.patient_id,
        title: form.title.trim(),
        description: form.description.trim() || null,
        instructions: form.instructions.trim() || null,
        due_date: form.due_date,
        priority: form.priority,
        status: 'pending',
        // Omitted so the backend assigns the authenticated doctor.
        doctor_id: null,
      }
      await followupsApi.createFollowup(payload)
      setForm((current) => ({ ...current, title: '', description: '', instructions: '', due_date: '' }))
      onSaved()
    } catch (err) {
      setApiError(toApiError(err))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      title="New follow-up"
      isOpen={isOpen}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={isSaving} loadingLabel="Creating" onClick={submit}>
            Create follow-up
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {apiError ? (
          <div style={{ gridColumn: '1 / -1' }}>
            <Alert variant="error">{apiError.message}</Alert>
          </div>
        ) : null}

        <div style={{ gridColumn: '1 / -1' }}>
          <SelectField
            label="Patient"
            options={(patients.data ?? []).map((p) => ({ value: p.id, label: p.name ?? p.patient_code }))}
            placeholder={patients.isLoading ? 'Loading patients…' : 'Select a patient'}
            value={form.patient_id}
            error={errors.patient_id}
            onChange={(event) => setForm((c) => ({ ...c, patient_id: event.target.value }))}
            required
          />
        </div>

        <div style={{ gridColumn: '1 / -1' }}>
          <TextField
            label="Title"
            placeholder="e.g. Week 2 recovery check"
            value={form.title}
            error={errors.title}
            onChange={(event) => setForm((c) => ({ ...c, title: event.target.value }))}
            required
          />
        </div>

        <TextField
          label="Due date"
          type="date"
          value={form.due_date}
          error={errors.due_date}
          onChange={(event) => setForm((c) => ({ ...c, due_date: event.target.value }))}
          required
        />
        <SelectField
          label="Priority"
          options={PRIORITY_OPTIONS}
          value={form.priority}
          onChange={(event) => setForm((c) => ({ ...c, priority: event.target.value as FollowupPriority }))}
        />

        <div style={{ gridColumn: '1 / -1' }}>
          <TextAreaField
            label="Description"
            value={form.description}
            onChange={(event) => setForm((c) => ({ ...c, description: event.target.value }))}
          />
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <TextAreaField
            label="Instructions for the patient"
            value={form.instructions}
            onChange={(event) => setForm((c) => ({ ...c, instructions: event.target.value }))}
          />
        </div>
      </div>
    </Modal>
  )
}