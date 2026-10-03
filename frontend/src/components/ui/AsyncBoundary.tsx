import { AlertTriangle, RefreshCw } from 'lucide-react'
import { toApiError, type ApiError } from '@/api/client'
import { Alert } from './Alert'
import { Button } from './Button'
import { FullPageSpinner } from './Spinner'

/**
 * Renders the standard async lifecycle for a page.
 *
 * Pages should never hand-roll these three branches, otherwise the loading,
 * error and retry experience drifts between screens.
 */
export function AsyncBoundary<T>({
  data,
  isLoading,
  error,
  reload,
  children,
  skeleton,
  loadingLabel,
}: {
  data: T | null
  isLoading: boolean
  error: ApiError | null
  reload: () => void
  children: (data: T) => React.ReactNode
  skeleton?: React.ReactNode
  loadingLabel?: string
}) {
  if (isLoading && data === null) {
    if (skeleton) return <>{skeleton}</>
    return <FullPageSpinner label={loadingLabel} />
  }

  if (error) {
    // A missing record (404) is usually a stale link, so offer a way back.
    return <ApiErrorPanel error={error} onRetry={reload} />
  }

  if (data === null) {
    return (
      <Alert variant="info">
        <p className="small">No data was returned. Try reloading the page.</p>
      </Alert>
    )
  }

  return <>{children(data)}</>
}

export function ApiErrorPanel({
  error,
  onRetry,
}: {
  error: ApiError | unknown
  onRetry?: () => void
}) {
  const apiError = isApiError(error) ? error : toApiError(error)

  return (
    <div className="card">
      <div className="card__body">
        <Alert
          variant="error"
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" icon={<RefreshCw size={15} />} onClick={onRetry}>
                Retry
              </Button>
            ) : undefined
          }
        >
          <p className="strong">{isNetworkErrorHeading(apiError)}</p>
          <p className="small">{apiError.message}</p>
          {apiError.status ? (
            <p className="xsmall" style={{ opacity: 0.8 }}>
              HTTP {apiError.status}
            </p>
          ) : null}
        </Alert>
      </div>
    </div>
  )
}

/** Distinguishes "server unreachable" from "the request was rejected". */
function isNetworkErrorHeading(error: ApiError): string {
  if (error.isNetworkError) return 'Cannot reach the server'
  if (error.status === 404) return 'Record not found'
  if (error.status === 403) return 'Not permitted'
  if (error.status === 401) return 'Session expired'
  return 'Something went wrong'
}

function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    'status' in value &&
    'isNetworkError' in value
  )
}

/** Small inline variant for forms and panels. */
export function InlineError({ error }: { error: unknown }) {
  const apiError = toApiError(error)
  if (!apiError.message) return null
  return (
    <div className="alert alert--error">
      <span className="alert__icon">
        <AlertTriangle size={18} aria-hidden="true" />
      </span>
      <div className="grow">
        <p className="strong">{isNetworkErrorHeading(apiError)}</p>
        <p className="small">{apiError.message}</p>
      </div>
    </div>
  )
}