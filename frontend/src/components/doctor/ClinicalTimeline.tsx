import {
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileText,
  FlaskConical,
  Pill,
} from 'lucide-react'
import type { TimelineItem } from '@/types/api'
import { formatDate, humanise } from '@/utils/formatters'

/**
 * Chronological patient journey.
 *
 * Each entry is one button, so the dot, the title, the date and the description
 * card are a single hit target. The date is passed through verbatim - the
 * backend groups the date detail, the client never re-derives it.
 */
export function ClinicalTimeline({
  events,
  selectedDate,
  onSelectDate,
}: {
  events: TimelineItem[]
  selectedDate: string | null
  onSelectDate: (event: TimelineItem) => void
}) {
  return (
    <ol className="timeline">
      {events.map((event, index) => {
        const isSelected = selectedDate === event.date
        return (
          <li key={`${event.reference_id ?? 'event'}-${event.date}-${index}`} className="timeline__row">
            <button
              type="button"
              className={`timeline__item timeline__entry${
                isSelected ? ' timeline__item--active' : ''
              }`}
              onClick={() => onSelectDate(event)}
              aria-haspopup="dialog"
              aria-expanded={isSelected}
              aria-label={`Open clinical activity for ${formatDate(event.date)}`}
            >
              <span
                className={`timeline__dot timeline__dot--${dotTone(event.type)}`}
                aria-hidden="true"
              />
              <span className="timeline__head">
                <span className="timeline__heading">
                  <span className="timeline__type">
                    <TypeIcon type={event.type} />
                    {humanise(event.type)}
                  </span>
                  <span className="timeline__title strong">{event.title}</span>
                </span>
                <span className="timeline__time">{formatDate(event.date)}</span>
              </span>
              {event.description || event.source ? (
                <span className="timeline__card">
                  {event.description ?? <span className="subtle">No further detail recorded.</span>}
                  {event.source ? (
                    <span className="timeline__source">{humanise(event.source)}</span>
                  ) : null}
                </span>
              ) : null}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * Colours the rail by record kind so a scan down the list separates visits from
 * results at a glance. Tone is also carried by the visible type label, so the
 * colour is never the only signal.
 */
function dotTone(type: string): string {
  switch (type) {
    case 'consultation':
      return 'primary'
    case 'appointment':
      return 'success'
    case 'investigation':
      return 'info'
    case 'medication':
      return 'purple'
    case 'followup':
    case 'follow_up':
      return 'warning'
    case 'document':
      return 'neutral'
    default:
      return 'neutral'
  }
}

function TypeIcon({ type }: { type: string }) {
  const size = 13
  switch (type) {
    case 'consultation':
      return <ClipboardList size={size} aria-hidden="true" />
    case 'appointment':
      return <CalendarClock size={size} aria-hidden="true" />
    case 'investigation':
      return <FlaskConical size={size} aria-hidden="true" />
    case 'medication':
      return <Pill size={size} aria-hidden="true" />
    case 'followup':
    case 'follow_up':
      return <ClipboardCheck size={size} aria-hidden="true" />
    case 'document':
      return <FileText size={size} aria-hidden="true" />
    default:
      return <ClipboardList size={size} aria-hidden="true" />
  }
}
