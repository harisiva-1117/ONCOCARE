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
 * Reference Screen 4: Two-column chronological clinical timeline.
 * Each entry includes event title, clinical date, description, source, and event type.
 * Clicking any entry opens the right-side Date Details Drawer for that calendar date.
 */
export function ClinicalTimeline({
  events,
  selectedDate,
  onSelectDate,
  twoColumn = true,
}: {
  events: TimelineItem[]
  selectedDate: string | null
  onSelectDate: (event: TimelineItem) => void
  twoColumn?: boolean
}) {
  return (
    <ol className={`timeline${twoColumn ? ' timeline--grid' : ''}`}>
      {events.map((event, index) => {
        const isSelected = selectedDate === event.date
        return (
          <li
            key={`${event.reference_id ?? 'event'}-${event.date}-${index}`}
            className="timeline__row"
          >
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
                  <span className="timeline__title strong">{event.title}</span>
                </span>
                <span className="timeline__time">{formatDate(event.date)}</span>
              </span>
              <span className="timeline__card">
                <span className="timeline__card-desc">
                  {event.description ?? 'No additional notes recorded.'}
                </span>
                <span className="timeline__meta-bar">
                  <span className="timeline__type">
                    <TypeIcon type={event.type} />
                    {humanise(event.type)}
                  </span>
                  {event.source ? (
                    <span className="timeline__source">· {event.source.toLowerCase()}</span>
                  ) : null}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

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
  const size = 12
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
