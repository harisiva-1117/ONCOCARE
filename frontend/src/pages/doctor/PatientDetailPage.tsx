import { useCallback, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileText,
  FlaskConical,
  History,
  Pencil,
  Pill,
} from 'lucide-react'
import * as patientsApi from '@/api/patients'
import * as consultationsApi from '@/api/consultations'
import * as followupsApi from '@/api/followups'
import * as investigationsApi from '@/api/investigations'
import * as medicationsApi from '@/api/medications'
import { listPatientDocuments } from '@/api/documents'
import { AsyncBoundary, InlineError } from '@/components/ui/AsyncBoundary'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonLine } from '@/components/ui/Spinner'
import { StatusBadge } from '@/components/ui/StatusBadges'
import { PatientHeader, anatomyForCondition } from '@/components/doctor/PatientHeader'
import { PatientSummary } from '@/components/doctor/PatientSummary'
import { RecordNavigation, type RecordTab } from '@/components/doctor/RecordNavigation'
import { ClinicalTimeline } from '@/components/doctor/ClinicalTimeline'
import { DateDetailDrawer } from '@/components/doctor/DateDetailDrawer'
import { useApi } from '@/hooks/useApi'
import { usePatient } from '@/hooks/usePatients'
import { fileSize, formatDate, humanise } from '@/utils/formatters'
import type { TimelineItem } from '@/types/api'

type RecordId = 'timeline' | 'consultations' | 'investigations' | 'medications' | 'documents'

export default function PatientDetailPage() {
  const { patientId } = useParams<{ patientId: string }>()
  const patient = usePatient(patientId)

  // The selected date is the context for the whole drawer. The event is kept
  // alongside it so the panel can show what was clicked without re-deriving it.
  const [selectedTimelineDate, setSelectedTimelineDate] = useState<string | null>(null)
  const [selectedTimelineEvent, setSelectedTimelineEvent] = useState<TimelineItem | null>(null)
  const [activeRecord, setActiveRecord] = useState<RecordId>('timeline')

  /*
   * Only the timeline is fetched up front, because it is what the page opens
   * on. The other record lists load when their tab is first shown, so the tab
   * counts and the "pending follow-ups" / "documents" summary tiles start from
   * the same two requests rather than five.
   */
  const timelineLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return patientsApi.getPatientTimeline(patientId)
  }, [patientId])
  const timeline = useApi(timelineLoader, [patientId])

  const events = useMemo(
    () => timeline.data?.events ?? [],
    [timeline.data?.events],
  )

  const records = usePatientRecords(patientId, activeRecord)
  const followups = records.followups
  const documents = records.documents
  const consultations = records.consultations
  const investigations = records.investigations
  const medications = records.medications

  const lastVisitDate = events[0]?.date ?? null

  // The header's joint visual is chosen from what this patient's records
  // actually say, so the imagery reflects the real case.
  const anatomyVariant = useMemo(
    () =>
      anatomyForCondition([
        ...events.map((event) => event.title),
        ...events.map((event) => event.description ?? ''),
      ]),
    [events],
  )

  // Soonest open follow-up date, if the patient has one.
  const nextFollowUpDate = useMemo(() => {
    const dates = (followups.data ?? [])
      .filter((followup) => followup.status === 'pending')
      .map((followup) => followup.due_date)
      .filter((date): date is string => Boolean(date))
      .sort()
    return dates[0] ?? null
  }, [followups.data])

  function openDateDetails(event: TimelineItem) {
    setSelectedTimelineDate(event.date)
    setSelectedTimelineEvent(event)
  }

  function closeDateDetails() {
    setSelectedTimelineDate(null)
    setSelectedTimelineEvent(null)
  }

  const tabs = useMemo<RecordTab[]>(
    () => [
      {
        id: 'timeline',
        label: 'Timeline',
        icon: <History size={15} aria-hidden="true" />,
        count: timeline.isLoading ? null : events.length,
      },
      {
        id: 'consultations',
        label: 'Consultations',
        icon: <ClipboardList size={15} aria-hidden="true" />,
        count: countOf(consultations.data),
      },
      {
        id: 'investigations',
        label: 'Investigations',
        icon: <FlaskConical size={15} aria-hidden="true" />,
        count: countOf(investigations.data),
      },
      {
        id: 'medications',
        label: 'Medications',
        icon: <Pill size={15} aria-hidden="true" />,
        count: countOf(medications.data),
      },
      {
        id: 'documents',
        label: 'Documents',
        icon: <FileText size={15} aria-hidden="true" />,
        count: countOf(documents.data),
      },
    ],
    [
      timeline.isLoading,
      events.length,
      consultations.data,
      investigations.data,
      medications.data,
      documents.data,
    ],
  )

  return (
    <AsyncBoundary {...patient} loadingLabel="Loading patient">
      {(p) => (
        <div className="stack-xl">
          <PatientHeader
            patient={p}
            anatomyVariant={anatomyVariant}
            lastVisitDate={lastVisitDate}
            nextFollowUpDate={nextFollowUpDate}
            actions={
              <>
                <Link
                  to={`/doctor/appointments?patient_id=${p.id}`}
                  className="btn btn--secondary"
                >
                  <CalendarDays size={15} aria-hidden="true" />
                  <span>Book appointment</span>
                </Link>
                <Link to={`/doctor/consultations?patient_id=${p.id}`} className="btn btn--secondary">
                  <ClipboardList size={15} aria-hidden="true" />
                  <span>New consultation</span>
                </Link>
                <Link to={`/doctor/followups?patient_id=${p.id}`} className="btn btn--secondary">
                  <ClipboardCheck size={15} aria-hidden="true" />
                  <span>Add follow-up</span>
                </Link>
                <Link to={`/doctor/patients/${p.id}/edit`} className="btn btn--primary">
                  <Pencil size={15} aria-hidden="true" />
                  <span>Edit details</span>
                </Link>
              </>
            }
          />

          <PatientSummary
            timelineCount={timeline.isLoading ? null : events.length}
            lastVisitDate={lastVisitDate}
            followups={followups.data}
            documents={documents.data}
          />

          <RecordNavigation
            tabs={tabs}
            activeId={activeRecord}
            onSelect={(id) => setActiveRecord(id as RecordId)}
          />

          <div id="record-panel" role="tabpanel" aria-labelledby={`record-tab-${activeRecord}`}>
            {activeRecord === 'timeline' ? (
              <Card
                title="Clinical timeline"
                subtitle={
                  timeline.isLoading
                    ? 'Loading…'
                    : `${events.length} ${events.length === 1 ? 'event' : 'events'} · select a date to open that day`
                }
              >
                {timeline.isLoading ? (
                  <TimelineSkeleton />
                ) : timeline.error ? (
                  <InlineError error={timeline.error} />
                ) : events.length === 0 ? (
                  <EmptyState
                    title="No clinical activity yet"
                    body="Once a consultation, investigation, medication or document is recorded for this patient, it appears here as a dated entry."
                    icon={<History size={22} aria-hidden="true" />}
                  />
                ) : (
                  <ClinicalTimeline
                    events={events}
                    selectedDate={selectedTimelineDate}
                    onSelectDate={openDateDetails}
                  />
                )}
              </Card>
            ) : null}

            {activeRecord === 'consultations' ? (
              <RecordPanel
                title="Consultations"
                subtitle="Recorded visits for this patient"
                state={consultations}
                emptyTitle="No consultations recorded"
                emptyBody="Consultations you record for this patient will be listed here."
                render={(items: Awaited<ReturnType<typeof consultationsApi.listConsultations>>) => (
                  <ul className="pt-record-list">
                    {items.map((c) => (
                      <li key={c.id} className="pt-record">
                        <div className="pt-record__head">
                          <span className="pt-record__title">
                            {c.chief_complaint ?? 'Consultation'}
                          </span>
                          <span className="pt-record__meta">{formatDate(c.consultation_date)}</span>
                        </div>
                        <p className="pt-record__meta">
                          {c.doctor_name ? `${c.doctor_name} · ` : ''}
                          {c.missing_information ? 'Incomplete record' : 'Visit recorded'}
                        </p>
                        <RecordGrid
                          fields={[
                            { label: 'Assessment', value: c.key_changes },
                            { label: 'Plan', value: c.pending_actions },
                            { label: 'Doctor notes', value: c.summary },
                            { label: 'Missing', value: c.missing_information },
                          ]}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              />
            ) : null}

            {activeRecord === 'investigations' ? (
              <RecordPanel
                title="Investigations"
                subtitle="Ordered tests and their results"
                state={investigations}
                emptyTitle="No investigations ordered"
                emptyBody="Investigations you order for this patient will be listed here with their results."
                render={(items: Awaited<ReturnType<typeof investigationsApi.listInvestigations>>) => (
                  <ul className="pt-record-list">
                    {items.map((i) => (
                      <li key={i.id} className="pt-record">
                        <div className="pt-record__head">
                          <span className="pt-record__title">{i.name}</span>
                          <StatusBadge status={i.status} />
                        </div>
                        <p className="pt-record__meta">
                          {i.category ? `${i.category} · ` : ''}
                          {i.investigation_date ? formatDate(i.investigation_date) : 'No date recorded'}
                        </p>
                        <RecordGrid
                          fields={[
                            { label: 'Result', value: i.result_summary },
                            { label: 'Notes', value: i.notes },
                          ]}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              />
            ) : null}

            {activeRecord === 'medications' ? (
              <RecordPanel
                title="Medications"
                subtitle="Prescriptions for this patient"
                state={medications}
                emptyTitle="No medications prescribed"
                emptyBody="Prescriptions you record for this patient will be listed here."
                render={(items: Awaited<ReturnType<typeof medicationsApi.listMedications>>) => (
                  <ul className="pt-record-list">
                    {items.map((m) => (
                      <li key={m.id} className="pt-record">
                        <div className="pt-record__head">
                          <span className="pt-record__title">{m.name}</span>
                          <StatusBadge status={m.status} />
                        </div>
                        <p className="pt-record__meta">
                          {[m.dosage, m.frequency, m.route].filter(Boolean).join(' · ') ||
                            'No dosing recorded'}
                        </p>
                        <RecordGrid
                          fields={[
                            { label: 'Start', value: m.start_date ? formatDate(m.start_date) : null },
                            { label: 'End', value: m.end_date ? formatDate(m.end_date) : null },
                            { label: 'Notes', value: m.notes },
                          ]}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              />
            ) : null}

            {activeRecord === 'documents' ? (
              <RecordPanel
                title="Documents"
                subtitle="Everything filed against this patient"
                state={documents}
                emptyTitle="No documents on file"
                emptyBody="Documents uploaded against this patient will be listed here."
                render={(items: Awaited<ReturnType<typeof listPatientDocuments>>) => (
                  <ul className="pt-record-list">
                    {items.map((d) => (
                      <li key={d.id} className="pt-record">
                        <div className="pt-record__head">
                          <span className="pt-record__title">{d.file_name}</span>
                          <StatusBadge status={d.processing_status} />
                        </div>
                        <p className="pt-record__meta">
                          {humanise(d.document_type)}
                          {d.file_size ? ` · ${fileSize(d.file_size)}` : ''}
                          {` · ${formatDate(d.document_date ?? d.created_at)}`}
                        </p>
                        {d.description ? (
                          <p className="pt-record__value">{d.description}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              />
            ) : null}
          </div>

          {/*
            Follow-ups keep their own page: the record tabs above cover the
            clinical record types, and a follow-up is a task with its own
            workflow rather than a document of the visit.
          */}
          <Card title="Follow-ups" subtitle="Open tasks for this patient" flush>
            <div className="pt-records" style={{ padding: 'var(--sp-4) var(--sp-5)' }}>
              {followups.isLoading ? (
                <SkeletonLine width="40%" />
              ) : followups.error ? (
                <InlineError error={followups.error} />
              ) : !followups.data || followups.data.length === 0 ? (
                <EmptyState
                  title="No follow-ups"
                  body="Follow-up actions you create for this patient will appear here."
                  icon={<ClipboardCheck size={22} aria-hidden="true" />}
                />
              ) : (
                <ul className="pt-record-list">
                  {followups.data.map((f) => (
                    <li key={f.id} className="pt-record">
                      <div className="pt-record__head">
                        <span className="pt-record__title">{f.title}</span>
                        <StatusBadge status={f.status} />
                      </div>
                      <p className="pt-record__meta">
                        {f.due_date ? `Due ${formatDate(f.due_date)}` : 'No due date'}
                        {f.is_overdue ? ' · overdue' : ''}
                      </p>
                      {f.description ? (
                        <p className="pt-record__value">{f.description}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <div>
                <Link to={`/doctor/followups?patient_id=${p.id}`} className="btn btn--secondary btn--sm">
                  <ClipboardCheck size={14} aria-hidden="true" />
                  <span>Manage all follow-ups</span>
                </Link>
              </div>
            </div>
          </Card>

          <DateDetailDrawer
            patientId={p.id}
            date={selectedTimelineDate}
            clickedEvent={selectedTimelineEvent}
            isOpen={selectedTimelineDate !== null}
            onClose={closeDateDetails}
            onChanged={timeline.reload}
          />
        </div>
      )}
    </AsyncBoundary>
  )
}

/* ------------------------------------------------------------------ helpers */

/*
 * Patient-scoped record lists, fetched lazily.
 *
 * A tab count cannot be shown before its list is requested, so a tab that has
 * never been opened shows no badge rather than a fabricated 0. Switching tabs
 * therefore reveals the count the first time, and keeps it from then on.
 * Follow-ups always load, because the page shows them outside the tab bar and
 * the summary tile needs them.
 */
function usePatientRecords(patientId: string | undefined, activeRecord: RecordId) {
  const consultLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return consultationsApi.listConsultations({ patient_id: patientId })
  }, [patientId])
  const consultations = useApi(
    consultLoader,
    [patientId],
    { enabled: activeRecord === 'consultations' },
  )

  const investigationLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return investigationsApi.listInvestigations({ patient_id: patientId })
  }, [patientId])
  const investigations = useApi(
    investigationLoader,
    [patientId],
    { enabled: activeRecord === 'investigations' },
  )

  const medicationLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return medicationsApi.listMedications({ patient_id: patientId })
  }, [patientId])
  const medications = useApi(
    medicationLoader,
    [patientId],
    { enabled: activeRecord === 'medications' },
  )

  // The documents list is also one of the summary tiles, so it always loads.
  const documentLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return listPatientDocuments(patientId)
  }, [patientId])
  const documents = useApi(documentLoader, [patientId])

  const followupLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return listOpenFollowups(patientId)
  }, [patientId])
  const followups = useApi(followupLoader, [patientId])

  return { consultations, investigations, medications, documents, followups }
}

/** Follow-ups that are still open, so counts ignore completed history. */
async function listOpenFollowups(patientId: string) {
  const all = await followupsApi.listFollowups({ patient_id: patientId })
  return all.filter((f) => f.status === 'pending' || f.status === 'missed')
}

function countOf(value: unknown[] | null | undefined): number | null {
  return value ? value.length : null
}

function RecordGrid({
  fields,
}: {
  fields: { label: string; value?: string | null }[]
}) {
  const populated = fields.filter((field) => Boolean(field.value))
  if (populated.length === 0) return null
  return (
    <div className="pt-record__grid">
      {populated.map((field) => (
        <div key={field.label}>
          <p className="pt-record__label">{field.label}</p>
          <p className="pt-record__value">{field.value}</p>
        </div>
      ))}
    </div>
  )
}

/**
 * Shared loading / error / empty handling for the record tabs, so each panel
 * does not hand-roll the same three branches.
 */
function RecordPanel<T>({
  title,
  subtitle,
  state,
  emptyTitle,
  emptyBody,
  render,
}: {
  title: string
  subtitle: string
  state: { data: T[] | null; isLoading: boolean; error: unknown }
  emptyTitle: string
  emptyBody: string
  render: (items: T[]) => React.ReactNode
}) {
  return (
    <Card title={title} subtitle={subtitle}>
      {state.isLoading ? (
        <div className="stack-sm" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <div key={row} className="pt-record">
              <SkeletonLine width="45%" height={13} />
              <div style={{ marginTop: 8 }}>
                <SkeletonLine width="80%" />
              </div>
            </div>
          ))}
        </div>
      ) : state.error ? (
        <InlineError error={state.error} />
      ) : state.data === null || state.data.length === 0 ? (
        <EmptyState title={emptyTitle} body={emptyBody} />
      ) : (
        render(state.data)
      )}
    </Card>
  )
}

function TimelineSkeleton() {
  return (
    <div className="stack" aria-hidden="true">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} style={{ paddingLeft: 'var(--sp-6)' }}>
          <SkeletonLine width="30%" height={13} />
          <div style={{ marginTop: 10 }}>
            <SkeletonLine width="100%" height={44} />
          </div>
        </div>
      ))}
    </div>
  )
}
