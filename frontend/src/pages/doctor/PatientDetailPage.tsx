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
import * as appointmentsApi from '@/api/appointments'
import * as consultationsApi from '@/api/consultations'
import * as followupsApi from '@/api/followups'
import * as investigationsApi from '@/api/investigations'
import * as medicationsApi from '@/api/medications'
import * as patientsApi from '@/api/patients'
import { listPatientDocuments } from '@/api/documents'
import { AsyncBoundary, InlineError } from '@/components/ui/AsyncBoundary'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonLine } from '@/components/ui/Spinner'
import { AppointmentStatusBadge, StatusBadge } from '@/components/ui/StatusBadges'
import { PatientHeader, anatomyForCondition } from '@/components/doctor/PatientHeader'
import { PatientSummary } from '@/components/doctor/PatientSummary'
import { RecordNavigation, type RecordTab } from '@/components/doctor/RecordNavigation'
import { ClinicalTimeline } from '@/components/doctor/ClinicalTimeline'
import { DateDetailDrawer } from '@/components/doctor/DateDetailDrawer'
import { DocumentViewer } from '@/components/doctor/DocumentViewer'
import { Button } from '@/components/ui/Button'
import { useApi } from '@/hooks/useApi'
import { usePatient } from '@/hooks/usePatients'
import { fileSize, formatDate, formatDateTime, humanise } from '@/utils/formatters'
import type { DateContextDocument, TimelineItem } from '@/types/api'

type RecordId =
  | 'overview'
  | 'appointments'
  | 'consultations'
  | 'followups'
  | 'investigations'
  | 'medications'
  | 'documents'

export default function PatientDetailPage() {
  const { patientId } = useParams<{ patientId: string }>()
  const patient = usePatient(patientId)

  const [selectedTimelineDate, setSelectedTimelineDate] = useState<string | null>(null)
  const [selectedTimelineEvent, setSelectedTimelineEvent] = useState<TimelineItem | null>(null)
  const [activeRecord, setActiveRecord] = useState<RecordId>('overview')
  const [viewerDoc, setViewerDoc] = useState<DateContextDocument | null>(null)

  const timelineLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return patientsApi.getPatientTimeline(patientId)
  }, [patientId])
  const timeline = useApi(timelineLoader, [patientId])

  const events = useMemo(() => timeline.data?.events ?? [], [timeline.data?.events])
  const chronologicalDesc = useMemo(() => [...events].reverse(), [events])

  const records = usePatientRecords(patientId, activeRecord)
  const { appointments, consultations, followups, investigations, medications, documents } = records

  const lastVisitDate = chronologicalDesc[0]?.date ?? null

  const anatomyVariant = useMemo(
    () =>
      anatomyForCondition([
        ...events.map((event) => event.title),
        ...events.map((event) => event.description ?? ''),
      ]),
    [events],
  )

  const conditionLabel = useMemo(() => {
    const firstConsult = events.find((e) => e.type === 'consultation' || e.type === 'appointment')
    return firstConsult?.title ?? null
  }, [events])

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
        id: 'overview',
        label: 'Overview',
        icon: <History size={15} aria-hidden="true" />,
        count: timeline.isLoading ? null : events.length,
      },
      {
        id: 'appointments',
        label: 'Appointments',
        icon: <CalendarDays size={15} aria-hidden="true" />,
        count: countOf(appointments.data),
      },
      {
        id: 'consultations',
        label: 'Consultations',
        icon: <ClipboardList size={15} aria-hidden="true" />,
        count: countOf(consultations.data),
      },
      {
        id: 'followups',
        label: 'Follow-ups',
        icon: <ClipboardCheck size={15} aria-hidden="true" />,
        count: countOf(followups.data),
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
      appointments.data,
      consultations.data,
      followups.data,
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
            conditionLabel={conditionLabel}
            actions={
              <>
                <Link
                  to={`/doctor/appointments?patient_id=${p.id}`}
                  className="btn btn--secondary btn--sm"
                >
                  <CalendarDays size={14} aria-hidden="true" />
                  <span>Book appointment</span>
                </Link>
                <Link
                  to={`/doctor/consultations?patient_id=${p.id}`}
                  className="btn btn--secondary btn--sm"
                >
                  <ClipboardList size={14} aria-hidden="true" />
                  <span>Consultations</span>
                </Link>
                <Link
                  to={`/doctor/followups?patient_id=${p.id}`}
                  className="btn btn--secondary btn--sm"
                >
                  <ClipboardCheck size={14} aria-hidden="true" />
                  <span>Add follow-up</span>
                </Link>
                <Link to={`/doctor/patients/${p.id}/edit`} className="btn btn--primary btn--sm">
                  <Pencil size={14} aria-hidden="true" />
                  <span>Edit details</span>
                </Link>
              </>
            }
          />

          <PatientSummary
            timelineCount={timeline.isLoading ? null : events.length}
            lastVisitDate={lastVisitDate}
            nextFollowUpDate={nextFollowUpDate}
            followups={followups.data}
            documents={documents.data}
            medications={medications.data}
          />

          <RecordNavigation
            tabs={tabs}
            activeId={activeRecord}
            onSelect={(id) => setActiveRecord(id as RecordId)}
          />

          <div id="record-panel" role="tabpanel" aria-labelledby={`record-tab-${activeRecord}`}>
            {activeRecord === 'overview' ? (
              <Card
                title="Clinical timeline"
                subtitle="Select any date to open everything recorded that day."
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
                    twoColumn
                  />
                )}
              </Card>
            ) : null}

            {activeRecord === 'appointments' ? (
              <RecordPanel
                title="Appointments"
                subtitle="Scheduled and completed visits"
                state={appointments}
                emptyTitle="No appointments recorded"
                emptyBody="Appointments scheduled for this patient will appear here."
                render={(items) => (
                  <ul className="pt-record-list">
                    {items.map((a) => (
                      <li key={a.id} className="pt-record">
                        <div className="pt-record__head">
                          <span className="pt-record__title">{humanise(a.appointment_type)}</span>
                          <AppointmentStatusBadge status={a.status ?? 'scheduled'} />
                        </div>
                        <p className="pt-record__meta">
                          {formatDateTime(a.appointment_date)}
                          {a.doctor_name ? ` · ${a.doctor_name}` : ''}
                          {a.location ? ` · ${a.location}` : ''}
                        </p>
                        {a.reason ? <p className="pt-record__value">{a.reason}</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              />
            ) : null}

            {activeRecord === 'consultations' ? (
              <RecordPanel
                title="Consultations"
                subtitle="Recorded visits for this patient"
                state={consultations}
                emptyTitle="No consultations recorded"
                emptyBody="Consultations you record for this patient will be listed here."
                render={(items) => (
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

            {activeRecord === 'followups' ? (
              <RecordPanel
                title="Follow-ups"
                subtitle="Open and completed follow-up actions"
                state={followups}
                emptyTitle="No follow-ups recorded"
                emptyBody="Follow-up actions created for this patient will appear here."
                render={(items) => (
                  <ul className="pt-record-list">
                    {items.map((f) => (
                      <li key={f.id} className="pt-record">
                        <div className="pt-record__head">
                          <span className="pt-record__title">{f.title}</span>
                          <StatusBadge status={f.status} />
                        </div>
                        <p className="pt-record__meta">
                          {f.due_date ? `Due ${formatDate(f.due_date)}` : 'No due date'}
                          {f.is_overdue ? ' · overdue' : ''}
                          {f.priority ? ` · ${humanise(f.priority)} priority` : ''}
                        </p>
                        {f.description ? <p className="pt-record__value">{f.description}</p> : null}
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
                render={(items) => (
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
                render={(items) => (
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
                render={(items) => (
                  <ul className="pt-record-list">
                    {items.map((d) => (
                      <li key={d.id} className="pt-record">
                        <div className="pt-record__head">
                          <span className="pt-record__title">{d.file_name}</span>
                          <div className="row-sm">
                            <StatusBadge status={d.processing_status} />
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setViewerDoc({
                                  id: d.id,
                                  patient_id: d.patient_id,
                                  file_name: d.file_name,
                                  file_type: d.file_type,
                                  document_type: d.document_type,
                                  description: d.description,
                                  processing_status: d.processing_status ?? 'uploaded',
                                  created_at: d.created_at,
                                  file_size: d.file_size,
                                  document_date: d.document_date,
                                  consultation_id: d.consultation_id,
                                  uploaded_by_name: d.uploaded_by_name,
                                  uploaded_by_role: null,
                                  has_extracted_text: Boolean(d.extracted_text),
                                })
                              }
                            >
                              Open
                            </Button>
                          </div>
                        </div>
                        <p className="pt-record__meta">
                          {humanise(d.document_type)}
                          {d.file_size ? ` · ${fileSize(d.file_size)}` : ''}
                          {` · ${formatDate(d.document_date ?? d.created_at)}`}
                        </p>
                        {d.description ? <p className="pt-record__value">{d.description}</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              />
            ) : null}
          </div>

          <DateDetailDrawer
            patientId={p.id}
            date={selectedTimelineDate}
            clickedEvent={selectedTimelineEvent}
            isOpen={selectedTimelineDate !== null}
            onClose={closeDateDetails}
            onChanged={timeline.reload}
          />

          <DocumentViewer
            document={viewerDoc}
            canInterpret
            onClose={() => setViewerDoc(null)}
          />
        </div>
      )}
    </AsyncBoundary>
  )
}

function usePatientRecords(patientId: string | undefined, activeRecord: RecordId) {
  const apptLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return appointmentsApi.listAppointments({ patient_id: patientId })
  }, [patientId])
  const appointments = useApi(apptLoader, [patientId], {
    enabled: activeRecord === 'appointments',
  })

  const consultLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return consultationsApi.listConsultations({ patient_id: patientId })
  }, [patientId])
  const consultations = useApi(consultLoader, [patientId], {
    enabled: activeRecord === 'consultations',
  })

  const investigationLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return investigationsApi.listInvestigations({ patient_id: patientId })
  }, [patientId])
  const investigations = useApi(investigationLoader, [patientId], {
    enabled: activeRecord === 'investigations',
  })

  const medicationLoader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return medicationsApi.listMedications({ patient_id: patientId })
  }, [patientId])
  const medications = useApi(medicationLoader, [patientId])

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

  return { appointments, consultations, investigations, medications, documents, followups }
}

async function listOpenFollowups(patientId: string) {
  const all = await followupsApi.listFollowups({ patient_id: patientId })
  return all.filter((f) => f.status === 'pending' || f.status === 'missed')
}

function countOf(value: unknown[] | null | undefined): number | null {
  return value ? value.length : null
}

function RecordGrid({ fields }: { fields: { label: string; value?: string | null }[] }) {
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
