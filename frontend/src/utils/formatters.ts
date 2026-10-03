/** Display formatters. All dates arrive from the backend as ISO-8601 strings. */

const DATE_OPTS: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
}

const DATE_TIME_OPTS: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
}

/** Parse an API timestamp, tolerating date-only strings and bad input. */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null
  // A bare YYYY-MM-DD is parsed as UTC midnight by `Date`, which can shift the
  // day in negative offsets; build it locally instead.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function formatDate(value: string | null | undefined): string {
  const date = parseDate(value)
  return date ? date.toLocaleDateString('en-GB', DATE_OPTS) : '—'
}

export function formatDateTime(value: string | null | undefined): string {
  const date = parseDate(value)
  return date ? date.toLocaleString('en-GB', DATE_TIME_OPTS) : '—'
}

/** "in 3 days" / "2 days ago" / "today" for due dates. */
export function formatRelativeDay(value: string | null | undefined): string {
  const date = parseDate(value)
  if (!date) return 'No due date'

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(date) - startOfDay(new Date())) / 86_400_000)

  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  if (days === -1) return '1 day overdue'
  if (days < 0) return `${Math.abs(days)} days overdue`
  if (days <= 7) return `Due in ${days} days`
  return `Due ${formatDate(value)}`
}

/** "just now" / "3 h ago" / "12 Mar 2026" for activity timestamps. */
export function formatRelativeTime(value: string | null | undefined): string {
  const date = parseDate(value)
  if (!date) return '—'

  const diffMs = Date.now() - date.getTime()
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} d ago`
  return formatDate(value)
}

export function isToday(value: string | null | undefined): boolean {
  const date = parseDate(value)
  if (!date) return false
  const now = new Date()
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  )
}

export function greetingForNow(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

/** Turn snake_case API values into readable labels: `missed` -> `Missed`. */
export function humanise(value: string | null | undefined): string {
  if (!value) return '—'
  const spaced = value.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export function fileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function initialsOf(name: string | null | undefined): string {
  if (!name) return '?'
  return name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

export function firstName(name: string | null | undefined): string {
  if (!name) return 'there'
  const withoutTitle = name.replace(/^Dr\.?\s+/i, '')
  return withoutTitle.split(/\s+/)[0] ?? withoutTitle
}

/** Today's date as YYYY-MM-DD, for <input type="date"> defaults. */
export function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** Convert an ISO timestamp into the `datetime-local` input format. */
export function toDateTimeLocal(value: string | null | undefined): string {
  const date = parseDate(value)
  if (!date) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}