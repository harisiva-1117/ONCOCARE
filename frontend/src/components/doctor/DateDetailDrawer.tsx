import {
  CalendarClock,
  ClipboardList,
  FileText,
  FlaskConical,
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

/** Steps shown while the date summary is being produced. */
const SUMMARY_STEPS = [
  'Gathering consultation data',
  'Gathering investigations',
  'Gathering medications',
  'Gathering follow-ups',
  'Reading uploaded documents',
  'Generating summary',
]

/**
 * Right-side detail drawer for one timeline date.
 *
 * The date is the context. Clicking any timeline entry extracts that entry's
 * `date` and the drawer then loads **everything** recorded for
 * `patient_id + selected_date` - not just the record that was clicked.
 *
 * The `events` list matters as much as the typed lists: a timeline row can be a
 * standalone clinical event with no `reference_id`, so a date can legitimately
 * have a visit on the timeline and nothing in `consultations`. Rendering the
 * events keeps such a date from looking empty.
 *
 * The timeline itself is not redesigned - it stays the navigation layer.
 */
export function DateDetailDrawer({
  patientId,
  date,
  clickedEvent,
  isOpen,
  onClose,
  onChanged,
}: {
  patientId: string
  /** `YYYY-MM-DD`, taken verbatim from the clicked event. */
  date: string | null
  /** The timeline entry that opened the drawer, for immediate feedback. */
  clickedEvent?: TimelineItem | null
  isOpen: boolean
  onClose: () => void
  /** Lets the parent refresh the timeline after an upload lands on the date. */
  onChanged?: () => void
}) {
  // `loadedDate` is the source of truth for what is on screen: records are only
  // rendered when they belong to the date whose header is showing, so switching
  // dates can never pair one date's header with another date's documents.
  const [dateDetails, setDateDetails] = useState<DateContext | null>(null)
  const [loadedDate, setLoadedDate] = useState<string | null>(null)
  const [isLoadingDateDetails, setIsLoadingDateDetails] = useState(false)
  const [dateDetailsError, setDateDetailsError] = useState<ApiError | null>(null)

  const [aiSummary, setAiSummary] = useState<DateSummary | null>(null)
  const [isAiSummaryLoading, setIsAiSummaryLoading] = useState(false)
  const [aiSummaryError, setAiSummaryError] = useState<ApiError | null>(null)
  const [summaryStep, setSummaryStep] = useState<string | null>(null)

  const [interpretations, setInterpretations] = useState<Record<string, DocumentInterpretation>>({})
  const [interpretingId, setInterpretingId] = useState<string | null>(null)
  const [interpretError, setInterpretError] = useState<Record<string, string>>({})

  const [viewerDoc, setViewerDoc] = useState<DateContextDocument | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const panelRef = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<Element | null>(null)
  const dateRequest = useRef(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const noteInputRef = useRef<HTMLInputElement>(null)

  // The API contract is `YYYY-MM-DD`. A timeline date is already in that form,
  // but normalising defensively means a future datetime-valued event cannot be
  // sent as-is (and never in the UI's "18 Jul 2026" form).
  const selectedDate = useMemo(() => normaliseIsoDate(date), [date])

  const load = useCallback(() => {
    if (!selectedDate) return
    /*
     * Clicking dates quickly fires several overlapping requests. Each one takes
     * a ticket; only the newest ticket may write state. Without this, a slow
     * response for an older date could land last, and because `loadedDate` would
     * no longer match the header the panel would sit blank with no spinner and
     * no data - appearing "stuck" instead of simply showing the wrong date.
     */
    const ticket = ++dateRequest.current
    const isNewestRequest = () => dateRequest.current === ticket
    setIsLoadingDateDetails(true)
    setDateDetailsError(null)
    getPatientDateContext(patientId, selectedDate)
      .then((data) => {
        if (!isNewestRequest()) return
        setDateDetails(data)
        setLoadedDate(selectedDate)
        // A new date means the previous date's AI output no longer applies.
        setAiSummary(null)
        setAiSummaryError(null)
        setSummaryStep(null)
        setInterpretations({})
        setInterpretError({})
        setUploadError(null)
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
    // Drop the previous date's data immediately so nothing stale is ever shown
    // under the new header while the request is in flight.
    setDateDetails(null)
    setLoadedDate(null)
    load()
    // Retiring the ticket on close/unmount stops a late response from writing
    // state into a drawer the doctor has already dismissed.
    return () => {
      dateRequest.current += 1
    }
  }, [isOpen, selectedDate, load])

  // Focus management: Escape closes, focus returns to the timeline row.
  useEffect(() => {
    if (!isOpen) return
    previouslyFocused.current = document.activeElement
    panelRef.current?.querySelector<HTMLElement>('button, [href]')?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      ;(previouslyFocused.current as HTMLElement | null)?.focus?.()
    }
  }, [isOpen, onClose])

  if (!isOpen || !selectedDate) return null

  // Bound to a local so the async handlers below keep the narrowed `string`
  // instead of the nullable prop.
  const eventDate = selectedDate

  async function runSummary() {
    setAiSummaryError(null)
    setAiSummary(null)
    let stepIndex = 0
    setIsAiSummaryLoading(true)
    setSummaryStep(SUMMARY_STEPS[0] ?? null)
    // The staged progress is honest about the order of work; the server does the
    // gathering in one call, so this is presentation, not a fake poll.
    const ticker = window.setInterval(() => {
      stepIndex = Math.min(stepIndex + 1, SUMMARY_STEPS.length - 1)
      setSummaryStep(SUMMARY_STEPS[stepIndex] ?? null)
    }, 900)

    try {
      const result = await summarizePatientDate(patientId, eventDate, { include_documents: true })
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
          : `Uploaded from the ${formatDate(eventDate)} clinical timeline`,
        undefined,
        {
          documentDate: eventDate,
          // Attach to the visit on this date when one exists, so the note is
          // linked rather than floating loose.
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

  /**
   * Dropzone handler. Files upload one at a time so a multi-file drop reports
   * which ones failed instead of stopping at the first rejection, and the
   * patient/date are already implied by the open drawer.
   */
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

  // Only render records once they belong to the date in the header.
  const isCurrentDate = loadedDate === eventDate
  const context = isCurrentDate ? dateDetails : null
  const counts = context?.counts
  const hasActivity =
    (counts?.clinical_events ?? 0) > 0 ||
    (counts?.documents ?? 0) > 0 ||
    Boolean(clickedEvent && clickedEvent.date === eventDate)
  const patientName = context?.patient_name ?? null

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
          <div className="stack-sm">
            <p className="eyebrow">Clinical activity</p>
            <h2 className="drawer__date">{formatDate(eventDate)}</h2>
            {patientName ? <p className="xsmall subtle">{patientName}</p> : null}
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close date details">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="drawer__body">
          {isLoadingDateDetails ? (
            <div className="row" style={{ gap: 10 }} aria-live="polite">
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
          ) : !context ? null : !hasActivity ? (
            /* A date with nothing on it still renders, and still allows a note. */
            <p className="small muted">
              No clinical activity is recorded for {formatDate(eventDate)}. You can still attach
              a document or a written note to this date.
            </p>
          ) : (
            <div className="stack">
              {counts ? <CountStrip counts={counts} /> : null}

              {/*
                Every clinical event recorded on this date, including entries
                that are not backed by a consultation row. This is what the
                doctor clicked, shown alongside everything else on the day.
              */}
              <section className="drawer-section">
                <SectionTitle icon={<ClipboardList size={15} />} title="Visit / clinical activity" />
                {context.events.length === 0 ? (
                  <EmptyLine label="No clinical activity recorded for this date." />
                ) : (
                  context.events.map((event, index) => (
                    <article
                      key={`${event.reference_id ?? event.title}-${index}`}
                      className={`record${
                        clickedEvent?.date === event.date &&
                        clickedEvent.title === event.title &&
                        clickedEvent.type === event.type
                          ? ' record--selected'
                          : ''
                      }`}
                    >
                      <p className="strong small">{event.title}</p>
                      <p className="xsmall subtle">
                        {humanise(event.type)}
                        {event.source ? ` · ${humanise(event.source)}` : ''}
                      </p>
                      <Field label="Record" value={event.description} />
                    </article>
                  ))
                )}
              </section>

              <section className="drawer-section">
                <SectionTitle icon={<ClipboardList size={15} />} title="Consultation" />
                {context.consultations.length === 0 ? (
                  <EmptyLine label="No consultation recorded for this date." />
                ) : (
                  context.consultations.map((c) => (
                    <article key={c.id} className="record">
                      <p className="strong small">{c.chief_complaint ?? 'Consultation'}</p>
                      <p className="xsmall subtle">
                        {formatDate(c.consultation_date)}
                        {c.doctor_name ? ` · ${c.doctor_name}` : ''}
                      </p>
                      <Field label="Doctor notes" value={c.summary} />
                      <Field label="Symptoms" value={c.chief_complaint} />
                      <Field label="Assessment" value={c.key_changes} />
                      <Field label="Plan" value={c.pending_actions} />
                      <Field label="Recorded as missing" value={c.missing_information} />
                    </article>
                  ))
                )}
              </section>

              <section className="drawer-section">
                <SectionTitle icon={<CalendarClock size={15} />} title="Appointments" />
                {context.appointments.length === 0 ? (
                  <EmptyLine label="No appointments recorded for this date." />
                ) : (
                  context.appointments.map((a) => (
                    <article key={a.id} className="record">
                      <p className="strong small">{humanise(a.appointment_type)}</p>
                      <p className="xsmall subtle">
                        {formatDate(a.appointment_date)} · {humanise(a.status)}
                      </p>
                      <Field label="Reason" value={a.reason} />
                      <Field label="Notes" value={a.notes} />
                    </article>
                  ))
                )}
              </section>

              <section className="drawer-section">
                <SectionTitle icon={<FlaskConical size={15} />} title="Investigations" />
                {context.investigations.length === 0 ? (
                  <EmptyLine label="No investigations recorded for this date." />
                ) : (
                  context.investigations.map((i) => (
                    <article key={i.id} className="record">
                      <p className="strong small">{i.name}</p>
                      <p className="xsmall subtle">
                        {i.category ? `${i.category} · ` : ''}
                        {humanise(i.status)}
                      </p>
                      <Field label="Result" value={i.result_summary} />
                      <Field label="Notes" value={i.notes} />
                    </article>
                  ))
                )}
              </section>

              <section className="drawer-section">
                <SectionTitle icon={<Pill size={15} />} title="Medications" />
                {context.medications.length === 0 ? (
                  <EmptyLine label="No medications recorded for this date." />
                ) : (
                  context.medications.map((m) => (
                    <article key={m.id} className="record">
                      <p className="strong small">{m.name}</p>
                      <p className="xsmall subtle">
                        {[m.dosage, m.frequency].filter(Boolean).join(' · ') || humanise(m.status)}
                      </p>
                      <Field label="Notes" value={m.notes} />
                    </article>
                  ))
                )}
              </section>

              <section className="drawer-section">
                <SectionTitle icon={<CalendarClock size={15} />} title="Follow-up" />
                {context.followups.length === 0 ? (
                  <EmptyLine label="No follow-up recorded for this date." />
                ) : (
                  context.followups.map((f) => (
                    <article key={f.id} className="record">
                      <p className="strong small">{f.title}</p>
                      <p className="xsmall subtle">
                        {formatDate(f.due_date)} · {humanise(f.status)}
                      </p>
                      <Field label="Description" value={f.description} />
                      <Field label="Instructions" value={f.instructions} />
                    </article>
                  ))
                )}
              </section>

              {/* Documents live in the scrolling body with the rest of the day,
                  so the AI action below stays reachable without scrolling past
                  the whole list. */}
              <DocumentBlock
                context={context}
                date={eventDate}
                uploading={uploading}
                uploadError={uploadError}
                interpretations={interpretations}
                interpretError={interpretError}
                interpretingId={interpretingId}
                onOpen={setViewerDoc}
                onInterpret={runInterpret}
                onFiles={(files, kind) => void handleFiles(files, kind)}
              />

              {aiSummary ? <SummaryPanel summary={aiSummary} /> : null}
            </div>
          )}
        </div>

        <footer className="drawer__footer">
          {/* Two separate pickers so the doctor's written copy is always filed
              as a clinical note and never silently typed as something else. */}
          <input
            ref={fileInputRef}
            type="file"
            className="visually-hidden"
            accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.txt,.doc,.docx"
            aria-label="Upload a document for this date"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void handleUpload(file, 'document')
            }}
          />
          <input
            ref={noteInputRef}
            type="file"
            className="visually-hidden"
            accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.txt,.doc,.docx"
            aria-label="Upload the doctor's written note for this date"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void handleUpload(file, 'note')
            }}
          />

          <Button
            block
            size="lg"
            icon={<Sparkles size={16} aria-hidden="true" />}
            loading={isAiSummaryLoading}
            loadingLabel="Generating summary…"
            disabled={!hasActivity || isAiSummaryLoading}
            onClick={runSummary}
          >
            AI Summarize This Date
          </Button>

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
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={runSummary}
                  loading={isAiSummaryLoading}
                >
                  Try again
                </Button>
              }
            >
              <p className="small strong">Unable to generate the AI summary.</p>
              <p className="xsmall subtle">{aiSummaryError.message}</p>
              {aiSummaryError.status === 503 ? (
                <p className="xsmall subtle">
                  An AI provider has to be configured on the server. No summary is generated
                  rather than showing invented text.
                </p>
              ) : null}
            </Alert>
          ) : null}
        </footer>
      </aside>

      <DocumentViewer document={viewerDoc} onClose={() => setViewerDoc(null)} />
    </>
  )
}

/* ------------------------------------------------------------------ fragments */
function CountStrip({ counts }: { counts: DateContext['counts'] }) {
  const items = [
    { label: 'clinical events', value: counts.clinical_events },
    { label: 'consultations', value: counts.consultations },
    { label: 'investigations', value: counts.investigations },
    { label: 'medications', value: counts.medications },
    { label: 'follow-ups', value: counts.followups },
    { label: 'documents', value: counts.documents },
  ].filter((item) => item.value > 0)

  if (items.length === 0) return null
  return (
    <ul className="count-strip">
      {items.map((item) => (
        <li key={item.label}>
          <strong>{item.value}</strong>
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  )
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <h3 className="drawer-section__title">
      {icon}
      {title}
    </h3>
  )
}

function EmptyLine({ label }: { label: string }) {
  return <p className="small subtle">{label}</p>
}

/**
 * Reduce a timeline `date` to the `YYYY-MM-DD` the API expects.
 *
 * The backend sends plain date strings, but a datetime-valued date is accepted
 * defensively. This never reinterprets the calendar day through a timezone: it
 * only takes the leading date part of an ISO string.
 */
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
      <p className="small">{value}</p>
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
    <section className="summary" aria-label="AI summary">
      <header className="summary__header">
        <Sparkles size={15} aria-hidden="true" />
        <span>AI summary — {formatDate(summary.date)}</span>
      </header>

      <div className="summary__body">
        {summary.visit_summary ? <p className="small">{summary.visit_summary}</p> : null}
        <Findings title="Key findings" items={summary.key_findings} />
        <Findings title="Investigations" items={summary.investigations} />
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
            <h4>Compared with the previous documented visit</h4>
            <p className="small">{summary.comparison_with_previous}</p>
          </div>
        ) : null}
      </div>

      <p className="summary__disclaimer">
        <strong>⚠ </strong>
        {summary.disclaimer}
      </p>
    </section>
  )
}

function DocumentBlock({
  context,
  date,
  uploading,
  uploadError,
  interpretations,
  interpretError,
  interpretingId,
  onOpen,
  onInterpret,
  onFiles,
}: {
  context: DateContext | null
  date: string
  uploading: boolean
  uploadError: string | null
  interpretations: Record<string, DocumentInterpretation>
  interpretError: Record<string, string>
  interpretingId: string | null
  onOpen: (doc: DateContextDocument) => void
  onInterpret: (doc: DateContextDocument) => void
  onFiles: (files: File[], kind: 'note' | 'document') => void
}) {
  const documents = context?.documents ?? []
  // A doctor note on this date, for the "existing note" block below.
  const doctorNote = documents.find(
    (doc) => doc.document_type === 'clinical_note' && doc.uploaded_by_role === 'doctor',
  )
  const otherDocuments = documents.filter((doc) => doc.id !== doctorNote?.id)

  return (
    <>
      <section className="drawer-section drawer-section--documents">
        <SectionTitle icon={<FileText size={15} />} title="Documents" />

        {documents.length === 0 ? (
          <p className="small subtle">No documents uploaded for this date.</p>
        ) : (
          <ul className="doc-list">
            {otherDocuments.map((doc) => {
              const result = interpretations[doc.id]
              return (
                <li key={doc.id} className="doc-item">
                  <div className="doc-item__head">
                    <div className="stack-sm" style={{ minWidth: 0 }}>
                      <p className="small strong truncate">{doc.file_name}</p>
                      <p className="xsmall subtle">
                        {humanise(doc.document_type)}
                        {doc.uploaded_by_role ? ` · ${humanise(doc.uploaded_by_role)}` : ''}
                        {doc.file_size ? ` · ${fileSize(doc.file_size)}` : ''}
                      </p>
                      <p className="xsmall subtle">Added {formatDate(doc.created_at)}</p>
                    </div>
                    <div className="doc-item__actions">
                      <Button size="sm" variant="secondary" onClick={() => onOpen(doc)}>
                        Open
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Sparkles size={13} aria-hidden="true" />}
                        loading={interpretingId === doc.id}
                        onClick={() => onInterpret(doc)}
                        title={
                          doc.has_extracted_text
                            ? 'Interpret this document with AI'
                            : 'The text layer will be extracted first. A scanned image cannot be read without OCR.'
                        }
                      >
                        Interpret
                      </Button>
                    </div>
                  </div>

                  {interpretError[doc.id] ? (
                    <p className="xsmall" style={{ color: 'var(--c-danger)' }} role="alert">
                      {interpretError[doc.id]}
                    </p>
                  ) : null}

                  {result ? (
                    <div className="interp">
                      <p className="xsmall strong">AI document interpretation</p>
                      {result.reported_findings ? (
                        <Field label="Reported findings" value={result.reported_findings} />
                      ) : null}
                      {result.reported_impression ? (
                        <Field label="Reported impression" value={result.reported_impression} />
                      ) : null}
                      {result.key_information.length > 0 ? (
                        <Field
                          label="Important information"
                          value={result.key_information.join(' · ')}
                        />
                      ) : null}
                      {result.not_stated.length > 0 ? (
                        <Field label="Not stated" value={result.not_stated.join(' · ')} />
                      ) : null}
                      <p className="xsmall subtle">
                        Source: {result.file_name}
                        {result.source_pages.length > 0
                          ? ` · page ${result.source_pages.join(', ')}`
                          : ''}
                      </p>
                      <p className="summary__disclaimer">{result.disclaimer}</p>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}

        <DocumentUpload
          compact
          onFiles={(files) => onFiles(files, 'document')}
          isUploading={uploading}
          disabled={!context}
          label="Drop a document, or browse"
          hint={`Filed against ${formatDate(date)} automatically`}
        />

        {uploadError ? (
          <p className="xsmall" style={{ color: 'var(--c-danger)' }} role="alert">
            {uploadError}
          </p>
        ) : null}
      </section>

      {/* The doctor's own written copy of the visit, kept distinct from the
          clinical documents filed against the same day. */}
      <section className="drawer-section">
        <SectionTitle icon={<PenLine size={15} />} title="Doctor's notes" />
        {doctorNote ? (
          <>
            <article className="record">
              <p className="small strong truncate">{doctorNote.file_name}</p>
              <p className="xsmall subtle">
                {humanise(doctorNote.document_type)}
                {doctorNote.file_size ? ` · ${fileSize(doctorNote.file_size)}` : ''}
              </p>
              <Field label="Existing note" value={doctorNote.description} />
              <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                <Button size="sm" variant="secondary" onClick={() => onOpen(doctorNote)}>
                  Open
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Sparkles size={13} aria-hidden="true" />}
                  loading={interpretingId === doctorNote.id}
                  onClick={() => onInterpret(doctorNote)}
                >
                  Interpret
                </Button>
              </div>
            </article>
            <DocumentUpload
              compact
              onFiles={(files) => onFiles(files, 'note')}
              isUploading={uploading}
              disabled={!context}
              label="Add another written note"
              hint={`Filed as a clinical note on ${formatDate(date)}`}
            />
          </>
        ) : (
          <div className="stack-sm">
            <p className="small subtle">
              No written note has been filed for {formatDate(date)} yet.
            </p>
            <DocumentUpload
              compact
              onFiles={(files) => onFiles(files, 'note')}
              isUploading={uploading}
              disabled={!context}
              label="Drop a written note, or browse"
              hint="Filed as a clinical note on this date"
            />
          </div>
        )}
      </section>
    </>
  )
}

/** Pick a document type from the file extension, defaulting to `other`. */
function guessDocumentType(file: File): DocumentType {
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') && /discharge/i.test(name)) return 'discharge_summary'
  if (name.endsWith('.pdf') && /(xray|x-ray|mri|ct|scan|imaging|radiolog)/i.test(name))
    return 'imaging_report'
  if (name.endsWith('.pdf') && /(cbc|lab|blood|haemoglobin|hemoglobin)/i.test(name))
    return 'lab_report'
  if (name.endsWith('.pdf') && /(prescription|rx)/i.test(name)) return 'prescription'
  if (name.endsWith('.pdf') && /referral/i.test(name)) return 'referral_letter'
  if (/(note|visit)/i.test(name)) return 'clinical_note'
  return 'other'
}