import {
  CalendarClock,
  ClipboardList,
  FileText,
  FlaskConical,
  Pill,
  Sparkles,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getPatientDateContext } from '@/api/patients'
import { DocumentViewer } from '@/components/doctor/DocumentViewer'
import { formatDate, humanise } from '@/utils/formatters'
import type { DateContext, DateContextDocument } from '@/types/api'

/**
 * Patient date drawer - the light-theme counterpart to the doctor drawer.
 *
 * Opens everything recorded for one calendar day, read from
 * GET /api/patients/{patient_id}/timeline/{event_date}. The patient's care
 * journey renders its dates as buttons, so any date they see can be opened.
 *
 * AI SCOPE NOTE: `POST /api/patients/{id}/timeline/{date}/summarize` is
 * restricted to doctors (403 for a patient token), so this drawer cannot and
 * does not call it. The "What happened" block is a deterministic restatement of
 * the records already fetched in this drawer - it introduces no interpretation,
 * no diagnosis and no advice, and is labelled as a recap so it is never mistaken
 * for generated clinical output.
 */
export function PatientDateDrawer({
  patientId,
  date,
  isOpen,
  onClose,
}: {
  patientId: string
  /** `YYYY-MM-DD`, taken verbatim from the clicked journey entry. */
  date: string | null
  isOpen: boolean
  onClose: () => void
}) {
  // Mirrors the doctor drawer: records are only rendered once they belong to the
  // date in the header, so switching dates can never pair one date's header with
  // another date's records.
  const [dateDetails, setDateDetails] = useState<DateContext | null>(null)
  const [loadedDate, setLoadedDate] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [viewerDoc, setViewerDoc] = useState<DateContextDocument | null>(null)
  const [expandedMed, setExpandedMed] = useState<string | null>(null)

  const panelRef = useRef<HTMLElement>(null)
  const previouslyFocused = useRef<Element | null>(null)
  const dateRequest = useRef(0)

  const selectedDate = useMemo(() => normaliseIsoDate(date), [date])

  const load = useCallback(() => {
    if (!selectedDate) return
    // Clicking dates quickly fires overlapping requests; only the newest may
    // write state, otherwise a slow older response lands last and the drawer
    // appears blank instead of simply showing the wrong date.
    const ticket = ++dateRequest.current
    const isNewest = () => dateRequest.current === ticket
    setIsLoading(true)
    setError(null)
    getPatientDateContext(patientId, selectedDate)
      .then((data) => {
        if (!isNewest()) return
        setDateDetails(data)
        setLoadedDate(selectedDate)
      })
      .catch((err: unknown) => {
        if (!isNewest()) return
        setDateDetails(null)
        setLoadedDate(null)
        setError(
          err instanceof Error
            ? err.message
            : 'We could not load the records for this date.',
        )
      })
      .finally(() => {
        if (isNewest()) setIsLoading(false)
      })
  }, [patientId, selectedDate])

  useEffect(() => {
    if (!isOpen || !selectedDate) return
    setDateDetails(null)
    setLoadedDate(null)
    load()
    // Retire the ticket on close so a late response cannot write into a drawer
    // the patient already dismissed.
    return () => {
      dateRequest.current += 1
    }
  }, [isOpen, selectedDate, load])

  // Escape closes; focus returns to the journey button that opened the drawer.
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

  const eventDate = selectedDate
  const isCurrentDate = loadedDate === eventDate
  const context = isCurrentDate ? dateDetails : null
  const counts = context?.counts
  const hasActivity = (counts?.clinical_events ?? 0) > 0

  return (
    <>
      <div className="drawer-scrim" onMouseDown={onClose} role="presentation" />
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Your records for ${formatDate(eventDate)}`}
        ref={panelRef}
      >
        <header className="drawer__header">
          <div className="stack-sm">
            <p className="eyebrow">Your records</p>
            <h2 className="drawer__date">{formatDate(eventDate)}</h2>
            {context?.patient_name ? (
              <p className="xsmall subtle">{context.patient_name}</p>
            ) : null}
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
          {isLoading ? (
            <div className="stack-sm" aria-live="polite">
              <span className="small muted">Loading your records…</span>
              <div className="skeleton" style={{ height: 72 }} />
              <div className="skeleton" style={{ height: 104 }} />
            </div>
          ) : error ? (
            <div className="alert alert--error">
              <p className="small strong">
                We could not load your records for {formatDate(eventDate)}.
              </p>
              <p className="xsmall subtle">{error}</p>
              <button type="button" className="btn btn--ghost btn--sm" onClick={load}>
                Try again
              </button>
            </div>
          ) : !context ? null : !hasActivity ? (
            <p className="small muted">
              Nothing was recorded for you on {formatDate(eventDate)}.
            </p>
          ) : (
            <div className="stack">
              {/* Screen 10: AI Summary (For You). The summarize endpoint is
                  doctor-only (403 for a patient token), so this card explains
                  truthfully that it is produced by the care team rather than
                  offering a Generate button that would always fail. */}
              <section className="patient-ai-card" aria-label="AI Summary for you">
                <div className="patient-ai-card__head">
                  <span className="patient-ai-card__icon" aria-hidden="true">
                    <Sparkles size={16} />
                  </span>
                  <div>
                    <p className="patient-ai-card__title">AI Summary (For You)</p>
                    <p className="xsmall subtle">A plain-language recap of this date</p>
                  </div>
                </div>
                <p className="small muted">
                  Your care team can generate an AI summary of this date on the doctor portal. It is
                  not generated from your own login, so the recap below simply restates the records
                  saved for you.
                </p>
              </section>

              {counts ? <CountStrip counts={counts} /> : null}

              {/*
                Restates only what was fetched above. Deliberately not labelled
                "AI" - no AI ran for this block.
              */}
              <section className="drawer-section">
                <SectionTitle title="What happened" />
                <article className="record">
                  <p className="small">{buildPlainLanguage(context)}</p>
                  <p className="xsmall subtle">
                    This is a recap of the records your doctor entered for this date. It is not new
                    medical advice - if something concerns you, contact your clinic.
                  </p>
                </article>
              </section>

              <section className="drawer-section">
                <SectionTitle
                  icon={<ClipboardList size={15} />}
                  title="Visits and clinical activity"
                />
                {context.events.length === 0 ? (
                  <p className="small subtle">Nothing recorded for this date.</p>
                ) : (
                  context.events.map((event, index) => (
                    <article
                      key={`${event.reference_id ?? event.title}-${index}`}
                      className="record"
                    >
                      <p className="strong small">{event.title}</p>
                      <p className="xsmall subtle">
                        {humanise(event.type)}
                        {event.source ? ` · ${humanise(event.source)}` : ''}
                      </p>
                      {event.description ? (
                        <div className="record__field">
                          <span className="record__label">Recorded</span>
                          <p className="small">{event.description}</p>
                        </div>
                      ) : null}
                    </article>
                  ))
                )}
              </section>

              {context.appointments.length > 0 ? (
                <section className="drawer-section">
                  <SectionTitle
                    icon={<CalendarClock size={15} />}
                    title="Appointments"
                  />
                  {context.appointments.map((a) => (
                    <article key={a.id} className="record">
                      <p className="strong small">{humanise(a.appointment_type)}</p>
                      <p className="xsmall subtle">
                        {formatDate(a.appointment_date)} · {humanise(a.status)}
                      </p>
                      {a.reason ? (
                        <div className="record__field">
                          <span className="record__label">Reason</span>
                          <p className="small">{a.reason}</p>
                        </div>
                      ) : null}
                    </article>
                  ))}
                </section>
              ) : null}

              {context.investigations.length > 0 ? (
                <section className="drawer-section">
                  <SectionTitle
                    icon={<FlaskConical size={15} />}
                    title="Tests and investigations"
                  />
                  {context.investigations.map((i) => (
                    <article key={i.id} className="record">
                      <p className="strong small">{i.name}</p>
                      <p className="xsmall subtle">
                        {i.category ? `${i.category} · ` : ''}
                        {i.status ? humanise(i.status) : 'Status not recorded'}
                      </p>
                      {/*
                        A result is shown only once it exists. "Awaiting results"
                        is the truthful state while result_summary is null.
                      */}
                      {i.result_summary ? (
                        <div className="record__field">
                          <span className="record__label">Result</span>
                          <p className="small">{i.result_summary}</p>
                        </div>
                      ) : (
                        <p className="xsmall subtle">Result not available yet.</p>
                      )}
                    </article>
                  ))}
                </section>
              ) : null}

              {context.medications.length > 0 ? (
                <section className="drawer-section">
                  <SectionTitle icon={<Pill size={15} />} title="Medications" />
                  {context.medications.map((m) => {
                    const isOpen = expandedMed === m.id
                    return (
                      <article key={m.id} className="record">
                        <div className="doc-item__head">
                          <p className="strong small">{m.name}</p>
                          <div className="doc-item__actions">
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              onClick={() => setExpandedMed(isOpen ? null : m.id)}
                              aria-expanded={isOpen}
                            >
                              {isOpen ? 'Hide' : 'View'}
                            </button>
                          </div>
                        </div>
                        <p className="xsmall subtle">
                          {[m.dosage, m.frequency].filter(Boolean).join(' · ') ||
                            (m.status ? humanise(m.status) : 'No instructions recorded')}
                        </p>

                        {isOpen ? (
                          <div className="patient-med-detail">
                            <MedField label="Dosage" value={m.dosage} />
                            <MedField label="How often" value={m.frequency} />
                            <MedField label="Route" value={m.route} />
                            <MedField
                              label="Started"
                              value={m.start_date ? formatDate(m.start_date) : null}
                            />
                            <MedField
                              label="Ends"
                              value={m.end_date ? formatDate(m.end_date) : null}
                            />
                            <MedField label="Status" value={m.status ? humanise(m.status) : null} />
                            <MedField label="Notes" value={m.notes} />
                          </div>
                        ) : null}
                      </article>
                    )
                  })}
                </section>
              ) : null}

              {context.followups.length > 0 ? (
                <section className="drawer-section">
                  <SectionTitle
                    icon={<CalendarClock size={15} />}
                    title="Follow-ups"
                  />
                  {context.followups.map((f) => (
                    <article key={f.id} className="record">
                      <p className="strong small">{f.title}</p>
                      <p className="xsmall subtle">
                        {formatDate(f.due_date)} · {humanise(f.status)}
                      </p>
                      {f.instructions ? (
                        <div className="record__field">
                          <span className="record__label">What your doctor asked</span>
                          <p className="small">{f.instructions}</p>
                        </div>
                      ) : null}
                    </article>
                  ))}
                </section>
              ) : null}

              {context.documents.length > 0 ? (
                <section className="drawer-section drawer-section--documents">
                  <SectionTitle icon={<FileText size={15} />} title="Your documents" />
                  <ul className="doc-list">
                    {context.documents.map((doc) => (
                      <li key={doc.id} className="doc-item">
                        <div className="doc-item__head">
                          <div className="stack-sm" style={{ minWidth: 0 }}>
                            <p className="small strong truncate">{doc.file_name}</p>
                            <p className="xsmall subtle">
                              {humanise(doc.document_type)}
                              {doc.uploaded_by_role
                                ? ` · ${humanise(doc.uploaded_by_role)}`
                                : ''}
                            </p>
                            <p className="xsmall subtle">Added {formatDate(doc.created_at)}</p>
                          </div>
                          <div className="doc-item__actions">
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={() => setViewerDoc(doc)}
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
        </div>
      </aside>

      <DocumentViewer document={viewerDoc} onClose={() => setViewerDoc(null)} />
    </>
  )
}

/* ------------------------------------------------------------------ fragments */

function MedField({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div>
      <span className="patient-med-detail__label">{label}</span>
      <p className="small">{value}</p>
    </div>
  )
}

function CountStrip({ counts }: { counts: DateContext['counts'] }) {
  const items = [
    { label: 'records', value: counts.clinical_events },
    { label: 'appointments', value: counts.appointments },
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

function SectionTitle({ icon, title }: { icon?: React.ReactNode; title: string }) {
  return (
    <h3 className="drawer-section__title">
      {icon}
      {title}
    </h3>
  )
}

/**
 * Restates the fetched records in plain language. Deterministic on purpose: it
 * only echoes titles the clinician actually recorded, and never advises.
 */
function buildPlainLanguage(context: DateContext): string {
  const parts: string[] = []
  const seen = new Set<string>()

  for (const event of context.events) {
    if (seen.has(event.title)) continue
    seen.add(event.title)
    parts.push(`${humanise(event.type)}: ${event.title}.`)
  }

  if (parts.length === 0) {
    return `${context.counts.clinical_events} record(s) were added to your file on this date.`
  }
  return parts.join(' ')
}

/**
 * Reduce a journey `date` to the `YYYY-MM-DD` the API expects. Takes only the
 * leading date part of an ISO string, so a datetime can never be reinterpreted
 * through a timezone.
 */
function normaliseIsoDate(value: string | null): string | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null
}

export default PatientDateDrawer
