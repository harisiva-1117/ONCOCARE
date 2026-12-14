import {
  CalendarClock,
  ClipboardList,
  FileText,
  FlaskConical,
  MoreHorizontal,
  PenLine,
  Pill,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getPatientDateContext, summarizePatientDate } from '@/api/patients'
import { interpretDocument, uploadDocument } from '@/api/documents'
import { toApiError, type ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { DocumentViewer } from './DocumentViewer'
import { DocumentUpload } from './DocumentUpload'
import { fileSize, formatDate, humanise } from '@/utils/formatters'
import type {
  DateContext,
  DateContextDocument,
  DateSummary,
  DateSummaryFinding,
  DocumentInterpretation,
  DocumentType,
  TimelineItem,
} from '@/types/api'

const SUMMARY_STEPS = [
  'Gathering consultation records',
  'Gathering investigations',
  'Gathering medications',
  'Reading uploaded documents',
  'Generating clinical summary',
]

export function DateDetailDrawer({
  patientId,
  date,
  clickedEvent,
  isOpen,
  onClose,
  onChanged,
}: {
  patientId: string
  date: string | null
  clickedEvent?: TimelineItem | null
  isOpen: boolean
  onClose: () => void
  onChanged?: () => void
}) {
  const [dateDetails, setDateDetails] = useState<DateContext | null>(null)
  const [loadedDate, setLoadedDate] = useState<string | null>(null)
  const [isLoadingDateDetails, setIsLoadingDateDetails] = useState(false)
  const [dateDetailsError, setDateDetailsError] = useState<ApiError | null>(null)

  const [aiSummary, setAiSummary] = useState<DateSummary | null>(null)
  const [isAiSummaryLoading, setIsAiSummaryLoading] = useState(false)
  const [aiSummaryError, setAiSummaryError] = useState<ApiError | null>(null)
  const [summaryStep, setSummaryStep] = useState<string | null>(null)

  const [expandedConsultId, setExpandedConsultId] = useState<string | null>(null)
  const [interpretations, setInterpretations] = useState<Record<string, DocumentInterpretation>>({})
  const [interpretingId, setInterpretingId] = useState<string | null>(null)
  const [interpretError, setInterpretError] = useState<Record<string, string>>({})

  const [viewerDoc, setViewerDoc] = useState<DateContextDocument | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const panelRef = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<Element | null>(null)
  const dateRequest = useRef(0)

  const selectedDate = useMemo(() => normaliseIsoDate(date), [date])

  const load = useCallback(() => {
    if (!selectedDate) return
    const ticket = ++dateRequest.current
    const isNewestRequest = () => dateRequest.current === ticket
    setIsLoadingDateDetails(true)
    setDateDetailsError(null)
    getPatientDateContext(patientId, selectedDate)
      .then((data) => {
        if (!isNewestRequest()) return
        setDateDetails(data)
        setLoadedDate(selectedDate)
        setAiSummary(null)
        setAiSummaryError(null)
        setSummaryStep(null)
        setInterpretations({})
        setInterpretError({})
        setUploadError(null)
        setExpandedConsultId(data.consultations[0]?.id ?? null)
      })
      .catch((err: unknown) => {
        if (!isNewestRequest()) return
        setDateDetails(null)
        setLoadedDate(null)
        setDateDetailsError(toApiError(err))
      })
      .finally(() => {
        if (isNewestRequest()) setIsLoadingDateDetails(false)
      })
  }, [patientId, selectedDate])

  useEffect(() => {
    if (!isOpen || !selectedDate) return
    setDateDetails(null)
    setLoadedDate(null)
    load()
    return () => {
      dateRequest.current += 1
    }
  }, [isOpen, selectedDate, load])

  useEffect(() => {
    if (!isOpen) return
    previouslyFocused.current = document.activeElement
    panelRef.current?.querySelector<HTMLElement>('button, [href]')?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !viewerDoc) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      ;(previouslyFocused.current as HTMLElement | null)?.focus?.()
    }
  }, [isOpen, onClose, viewerDoc])

  if (!isOpen || !selectedDate) return null

  const eventDate = selectedDate

  async function runSummary() {
    setAiSummaryError(null)
    setAiSummary(null)
    let stepIndex = 0
    setIsAiSummaryLoading(true)
    setSummaryStep(SUMMARY_STEPS[0] ?? null)
    const ticker = window.setInterval(() => {
      stepIndex = Math.min(stepIndex + 1, SUMMARY_STEPS.length - 1)
      setSummaryStep(SUMMARY_STEPS[stepIndex] ?? null)
    }, 850)

    try {
      const result = await summarizePatientDate(patientId, eventDate, {
        include_documents: true,
        include_previous_context: true,
      })
      setAiSummary(result)
    } catch (err) {
      setAiSummaryError(toApiError(err))
    } finally {
      window.clearInterval(ticker)
      setIsAiSummaryLoading(false)
      setSummaryStep(null)
    }
  }

  async function runInterpret(doc: DateContextDocument) {
    setInterpretError((prev) => ({ ...prev, [doc.id]: '' }))
    setInterpretingId(doc.id)
    try {
      const result = await interpretDocument(doc.id)
      setInterpretations((prev) => ({ ...prev, [doc.id]: result }))
    } catch (err) {
      const apiError = toApiError(err)
      setInterpretError((prev) => ({ ...prev, [doc.id]: apiError.message }))
    } finally {
      setInterpretingId(null)
    }
  }

  async function handleUpload(file: File, kind: 'note' | 'document'): Promise<boolean> {
    if (!dateDetails) return false
    setUploadError(null)
    setUploading(true)
    try {
      await uploadDocument(
        patientId,
        file,
        kind === 'note' ? 'clinical_note' : guessDocumentType(file),
        kind === 'note'
          ? `Doctor's written note - ${formatDate(eventDate)}`
          : `Uploaded from ${formatDate(eventDate)} clinical timeline`,
        undefined,
        {
          documentDate: eventDate,
          consultationId: dateDetails.consultations[0]?.id,
        },
      )
      load()
      onChanged?.()
      return true
    } catch (err) {
      setUploadError(toApiError(err).message)
      return false
    } finally {
      setUploading(false)
    }
  }

  async function handleFiles(files: File[], kind: 'note' | 'document') {
    let failed = 0
    for (const file of files) {
      const ok = await handleUpload(file, kind)
      if (!ok) failed += 1
    }
    if (files.length > 1 && failed > 0) {
      setUploadError(`${failed} of ${files.length} files could not be uploaded.`)
    }
  }

  const isCurrentDate = loadedDate === eventDate
  const context = isCurrentDate ? dateDetails : null
  const counts = context?.counts
  const hasActivity =
    (counts?.clinical_events ?? 0) > 0 ||
    (counts?.documents ?? 0) > 0 ||
    Boolean(clickedEvent && clickedEvent.date === eventDate)

  return (
    <>
      <div className="drawer-scrim" onMouseDown={onClose} role="presentation" />
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Clinical activity on ${formatDate(eventDate)}`}
        ref={panelRef}
      >
        <header className="drawer__header">
          <div className="stack-sm" style={{ gap: 2 }}>
            <h2 className="drawer__date">{formatDate(eventDate)}</h2>
            <p className="xsmall subtle">
              Clinical activity{context?.patient_name ? ` · ${context.patient_name}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close date details"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="drawer__body">
          {isLoadingDateDetails ? (
            <div className="row" style={{ gap: 10, padding: '12px 0' }} aria-live="polite">
              <Spinner label="Loading clinical information" />
              <span className="small muted">Loading clinical information…</span>
            </div>
          ) : dateDetailsError ? (
            <Alert
              variant="error"
              action={
                <Button variant="ghost" size="sm" onClick={load} icon={<RefreshCw size={14} />}>
                  Retry
                </Button>
              }
            >
              <p className="small strong">
                Unable to load clinical information for {formatDate(eventDate)}.
              </p>
              <p className="xsmall subtle">{dateDetailsError.message}</p>
            </Alert>
          ) : !context ? null : (
            <div className="stack">
              {/* 1. AI Clinical Summary — Top prominent glowing card matching Reference Screen 5 */}
              <section className="drawer-ai-card" aria-label="AI Clinical Summary">
                <div className="drawer-ai-card__head">
                  <div className="row-sm">
                    <span className="drawer-card__icon drawer-card__icon--ai" aria-hidden="true">
                      <Sparkles size={15} />
                    </span>
                    <span className="strong small">AI Clinical Summary</span>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    loading={isAiSummaryLoading}
                    loadingLabel="Generating…"
                    disabled={!hasActivity || isAiSummaryLoading}
                    onClick={runSummary}
                  >
                    {aiSummary ? 'Regenerate' : 'Generate'}
                  </Button>
                </div>

                {!aiSummary && !isAiSummaryLoading && !aiSummaryError ? (
                  <p className="xsmall muted">
                    Summarize the consultation, investigations, medications and documents for this
                    date.
                  </p>
                ) : null}

                {summaryStep ? (
                  <ol className="summary-steps" aria-live="polite">
                    {SUMMARY_STEPS.map((step, index) => (
                      <li
                        key={step}
                        className={
                          SUMMARY_STEPS.indexOf(summaryStep) > index
                            ? 'summary-steps__item summary-steps__item--done'
                            : SUMMARY_STEPS[index] === summaryStep
                              ? 'summary-steps__item summary-steps__item--active'
                              : 'summary-steps__item'
                        }
                      >
                        {step}
                      </li>
                    ))}
                  </ol>
                ) : null}

                {aiSummaryError ? (
                  <Alert
                    variant="error"
                    action={
                      <Button variant="ghost" size="sm" onClick={runSummary}>
                        Retry
                      </Button>
                    }
                  >
                    <p className="xsmall strong">{aiSummaryError.message}</p>
                    {aiSummaryError.status === 503 ? (
                      <p className="xsmall subtle">
                        An AI provider must be configured on the server. No fabricated summary is
                        shown.
                      </p>
                    ) : null}
                  </Alert>
                ) : null}

                {aiSummary ? <SummaryPanel summary={aiSummary} /> : null}
              </section>

              {!hasActivity ? (
                <p className="small muted">
                  No clinical activity is recorded for {formatDate(eventDate)}. You can attach a
                  document or written note below.
                </p>
              ) : null}

              {/* 2. Visit / Consultation */}
              <section className="drawer-card">
                <div className="drawer-card__head">
                  <div className="row-sm">
                    <span className="drawer-card__icon drawer-card__icon--blue" aria-hidden="true">
                      <ClipboardList size={15} />
                    </span>
                    <span className="strong small">Visit / Consultation</span>
                  </div>
                  {context.consultations[0] ? (
                    <button
                      type="button"
                      className="drawer-pill-btn"
                      onClick={() =>
                        setExpandedConsultId((cur) =>
                          cur === context.consultations[0]?.id ? null : context.consultations[0]!.id,
                        )
                      }
                    >
                      {expandedConsultId === context.consultations[0]?.id ? 'Hide' : 'View'}
                    </button>
                  ) : null}
                </div>

                {context.consultations.length > 0 ? (
                  <div className="stack-sm">
                    {context.consultations.map((c) => {
                      const isExpanded = expandedConsultId === c.id
                      return (
                        <div key={c.id} className="drawer-subrecord">
                          <p className="strong small">{c.chief_complaint ?? 'Orthopaedic consultation'}</p>
                          {c.summary ? <p className="xsmall muted">{c.summary}</p> : null}
                          {isExpanded ? (
                            <div className="stack-sm" style={{ marginTop: 8 }}>
                              <Field label="Doctor" value={c.doctor_name} />
                              <Field label="Key findings / changes" value={c.key_changes} />
                              <Field label="Pending clinical actions" value={c.pending_actions} />
                              <Field label="Missing information" value={c.missing_information} />
                              {c.follow_up_date ? (
                                <Field label="Follow-up date" value={formatDate(c.follow_up_date)} />
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                ) : context.appointments.length > 0 ? (
                  <div className="stack-sm">
                    {context.appointments.map((a) => (
                      <div key={a.id} className="drawer-subrecord">
                        <p className="strong small">{humanise(a.appointment_type)}</p>
                        <p className="xsmall muted">
                          {a.reason ?? a.notes ?? humanise(a.status)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : context.events.length > 0 ? (
                  <div className="stack-sm">
                    {context.events.map((ev, idx) => (
                      <div key={`${ev.reference_id ?? ev.title}-${idx}`} className="drawer-subrecord">
                        <p className="strong small">{ev.title}</p>
                        <p className="xsmall muted">{ev.description ?? humanise(ev.type)}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="xsmall subtle">No consultation recorded for this date.</p>
                )}

                {context.followups.length > 0 ? (
                  <div className="drawer-subdivider">
                    <p className="xsmall strong" style={{ marginBottom: 6 }}>
                      Follow-up actions ({context.followups.length})
                    </p>
                    {context.followups.map((f) => (
                      <div key={f.id} className="drawer-subrecord">
                        <p className="small strong">{f.title}</p>
                        <p className="xsmall subtle">
                          {formatDate(f.due_date)} · {humanise(f.status)}
                        </p>
                        {f.description ? <p className="xsmall muted">{f.description}</p> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>

              {/* 3. Investigations */}
              <section className="drawer-card">
                <div className="drawer-card__head">
                  <div className="row-sm">
                    <span className="drawer-card__icon drawer-card__icon--purple" aria-hidden="true">
                      <FlaskConical size={15} />
                    </span>
                    <span className="strong small">
                      Investigations ({context.investigations.length})
                    </span>
                  </div>
                </div>
                {context.investigations.length === 0 ? (
                  <p className="xsmall subtle">No investigations recorded for this date.</p>
                ) : (
                  <div className="stack-sm">
                    {context.investigations.map((i) => (
                      <div key={i.id} className="drawer-subrecord">
                        <div className="spread">
                          <span className="small strong">{i.name}</span>
                          <span className="xsmall subtle">{humanise(i.status)}</span>
                        </div>
                        {i.result_summary ? (
                          <p className="xsmall muted">{i.result_summary}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Medications */}
              <section className="drawer-card">
                <div className="drawer-card__head">
                  <div className="row-sm">
                    <span className="drawer-card__icon drawer-card__icon--green" aria-hidden="true">
                      <Pill size={15} />
                    </span>
                    <span className="strong small">
                      Medications ({context.medications.length})
                    </span>
                  </div>
                </div>
                {context.medications.length === 0 ? (
                  <p className="xsmall subtle">No medications recorded for this date.</p>
                ) : (
                  <div className="stack-sm">
                    {context.medications.map((m) => (
                      <div key={m.id} className="drawer-subrecord">
                        <div className="spread">
                          <span className="small strong">{m.name}</span>
                          <span className="xsmall subtle">{humanise(m.status)}</span>
                        </div>
                        <p className="xsmall muted">
                          {[m.dosage, m.frequency, m.route].filter(Boolean).join(' · ') ||
                            'No dosing recorded'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 5. Documents */}
              <section className="drawer-card">
                <div className="drawer-card__head">
                  <div className="row-sm">
                    <span className="drawer-card__icon drawer-card__icon--amber" aria-hidden="true">
                      <FileText size={15} />
                    </span>
                    <span className="strong small">
                      Documents ({context.documents.length})
                    </span>
                  </div>
                </div>

                {context.documents.length === 0 ? (
                  <p className="xsmall subtle">No documents uploaded for this date.</p>
                ) : (
                  <ul className="doc-list">
                    {context.documents.map((doc) => {
                      const result = interpretations[doc.id]
                      return (
                        <li key={doc.id} className="drawer-doc-row">
                          <div className="drawer-doc-row__top">
                            <div className="row-sm" style={{ minWidth: 0 }}>
                              <FileText size={14} className="subtle" aria-hidden="true" />
                              <span className="small strong truncate">{doc.file_name}</span>
                            </div>
                            <div className="drawer-doc-row__actions">
                              <button
                                type="button"
                                className="drawer-pill-btn drawer-pill-btn--primary"
                                onClick={() => setViewerDoc(doc)}
                              >
                                Open
                              </button>
                              <button
                                type="button"
                                className="drawer-pill-btn"
                                disabled={interpretingId === doc.id}
                                title="Interpret this single document with AI"
                                aria-label={`Interpret ${doc.file_name} with AI`}
                                onClick={() => void runInterpret(doc)}
                              >
                                {interpretingId === doc.id ? (
                                  '…'
                                ) : (
                                  <MoreHorizontal size={14} aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </div>

                          <p className="xsmall subtle">
                            {humanise(doc.document_type)}
                            {doc.file_size ? ` · ${fileSize(doc.file_size)}` : ''}
                            {doc.uploaded_by_role ? ` · ${humanise(doc.uploaded_by_role)}` : ''}
                          </p>

                          {interpretError[doc.id] ? (
                            <p className="xsmall" style={{ color: 'var(--c-danger)', marginTop: 4 }}>
                              {interpretError[doc.id]}
                            </p>
                          ) : null}

                          {result ? (
                            <div className="interp">
                              <p className="xsmall strong">AI Document Interpretation</p>
                              <Field label="Findings" value={result.reported_findings} />
                              <Field label="Impression" value={result.reported_impression} />
                              {result.key_information.length > 0 ? (
                                <Field
                                  label="Key information"
                                  value={result.key_information.join(' · ')}
                                />
                              ) : null}
                              {result.not_stated.length > 0 ? (
                                <Field label="Not stated" value={result.not_stated.join(' · ')} />
                              ) : null}
                              <p className="summary__disclaimer">{result.disclaimer}</p>
                            </div>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                )}

                <div className="stack-sm" style={{ marginTop: 8 }}>
                  <DocumentUpload
                    compact
                    onFiles={(files) => void handleFiles(files, 'document')}
                    isUploading={uploading}
                    disabled={!context}
                    label="Upload report or scan"
                    hint={`Filed to ${formatDate(eventDate)}`}
                  />
                  <DocumentUpload
                    compact
                    onFiles={(files) => void handleFiles(files, 'note')}
                    isUploading={uploading}
                    disabled={!context}
                    label="Attach doctor's written note"
                    hint="Saved as clinical note"
                  />
                  {uploadError ? (
                    <p className="xsmall" style={{ color: 'var(--c-danger)' }} role="alert">
                      {uploadError}
                    </p>
                  ) : null}
                </div>
              </section>
            </div>
          )}
        </div>
      </aside>

      <DocumentViewer
        document={viewerDoc}
        canInterpret
        onClose={() => setViewerDoc(null)}
      />
    </>
  )
}

function normaliseIsoDate(value: string | null): string | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null
}

function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div className="record__field">
      <span className="record__label">{label}</span>
      <p className="xsmall">{value}</p>
    </div>
  )
}

function Findings({ title, items }: { title: string; items: DateSummaryFinding[] }) {
  if (items.length === 0) return null
  return (
    <div className="summary-block">
      <h4>{title}</h4>
      <ul className="summary-list">
        {items.map((item, index) => (
          <li key={`${item.statement}-${index}`}>
            {item.statement}
            {item.source ? <span className="summary-list__source"> · {item.source}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

function SummaryPanel({ summary }: { summary: DateSummary }) {
  return (
    <div className="summary__body" style={{ padding: '10px 0 0' }}>
      {summary.visit_summary ? <p className="small">{summary.visit_summary}</p> : null}
      <Findings title="Key findings" items={summary.key_findings} />
      <Findings title="Investigation results" items={summary.investigations} />
      <Findings title="Medications" items={summary.medications} />
      <Findings title="Follow-up" items={summary.follow_up} />
      {summary.documents_reviewed.length > 0 ? (
        <div className="summary-block">
          <h4>Documents reviewed</h4>
          <ul className="summary-list">
            {summary.documents_reviewed.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {summary.missing_information.length > 0 ? (
        <div className="summary-block">
          <h4>Missing information</h4>
          <ul className="summary-list">
            {summary.missing_information.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {summary.comparison_with_previous ? (
        <div className="summary-block">
          <h4>Compared with previous visit</h4>
          <p className="xsmall">{summary.comparison_with_previous}</p>
        </div>
      ) : null}
      <p className="summary__disclaimer">{summary.disclaimer}</p>
    </div>
  )
}

function guessDocumentType(file: File): DocumentType {
  const name = file.name.toLowerCase()
  if (/discharge/i.test(name)) return 'discharge_summary'
  if (/(xray|x-ray|mri|ct|scan|imaging|radiolog)/i.test(name)) return 'imaging_report'
  if (/(cbc|lab|blood|haemoglobin|hemoglobin)/i.test(name)) return 'lab_report'
  if (/(prescription|rx)/i.test(name)) return 'prescription'
  if (/referral/i.test(name)) return 'referral_letter'
  if (/(note|visit)/i.test(name)) return 'clinical_note'
  return 'other'
}

export { PenLine, CalendarClock }
