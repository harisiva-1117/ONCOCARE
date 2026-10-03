import { Info } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PatientDashboardAppointment, TimelineItem } from '@/types/api'
import { formatDate } from '@/utils/formatters'

/**
 * Patient-facing "Your Care Assistant".
 *
 * This is a reading aid, not a clinician: every sentence is assembled from a
 * record that already exists on the patient's own file. It never interprets a
 * result, never suggests a dose or treatment, and never predicts an outcome.
 * Where nothing is on file it says so rather than filling the gap.
 */
export function CareAssistantPanel({
  latestEvent,
  nextAppointment,
}: {
  latestEvent: TimelineItem | null
  nextAppointment: PatientDashboardAppointment | null
}) {
  const sentences: string[] = []

  if (latestEvent) {
    const when = formatDate(latestEvent.date)
    sentences.push(
      `Your most recent entry on ${when} was recorded as "${latestEvent.title}".`,
    )
    if (latestEvent.description) {
      sentences.push(`Your doctor noted: "${latestEvent.description}"`)
    }
  }

  if (nextAppointment?.appointment_date) {
    const when = formatDate(nextAppointment.appointment_date)
    const who = nextAppointment.doctor_name ? ` with ${nextAppointment.doctor_name}` : ''
    sentences.push(`Your next appointment is on ${when}${who}.`)
  }

  return (
    <section className="ai-panel ai-panel--patient" aria-label="Your Care Assistant">
      <span className="ai-panel__icon" aria-hidden="true">
        <Info size={20} />
      </span>

      <div className="ai-panel__body">
        <h2 className="ai-panel__title">Your Care Assistant</h2>

        {sentences.length > 0 ? (
          <>
            <ul className="ai-panel__list">
              {sentences.map((sentence) => (
                <li key={sentence}>
                  <span aria-hidden="true">•</span>
                  <span>{sentence}</span>
                </li>
              ))}
            </ul>
            <div className="hero__actions">
              <Link to="/patient/consultations" className="btn btn--primary">
                View my records
              </Link>
            </div>
          </>
        ) : (
          <p className="muted small">
            Nothing has been recorded on your file yet. Once your care team adds a visit or a
            note, it will be explained here.
          </p>
        )}

        <p className="xsmall subtle">
          This explains information already on your record. It is not medical advice. For anything
          urgent, contact your clinic directly.
        </p>
      </div>
    </section>
  )
}

export default CareAssistantPanel
