/**
 * Generic data-loading hook shared by every API-driven page.
 *
 * Handles the four states the UI must always cover: loading, error, empty and
 * ready. `reload` powers the Retry button; `deps` re-runs the fetch when a
 * filter or route parameter changes.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { toApiError, type ApiError } from '@/api/client'

export interface AsyncState<T> {
  data: T | null
  isLoading: boolean
  error: ApiError | null
  reload: () => void
  /** Replace the data locally, e.g. after a successful mutation. */
  setData: (value: T | null) => void
}

export function useApi<T>(
  loader: () => Promise<T>,
  deps: readonly unknown[] = [],
  options: { enabled?: boolean } = {},
): AsyncState<T> {
  const { enabled = true } = options
  const [data, setData] = useState<T | null>(null)
  const [isLoading, setIsLoading] = useState(enabled)
  const [error, setError] = useState<ApiError | null>(null)
  const [nonce, setNonce] = useState(0)

  // Keep the latest loader without making it a dependency of the effect.
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  useEffect(() => {
    /*
     * A disabled hook stays idle instead of firing a request that would be
     * thrown away. `isLoading` is cleared so a consumer that renders the hook
     * before enabling it does not show a spinner forever; `data` is left as-is
     * so re-enabling does not blank out a list that is already on screen.
     */
    if (!enabled) {
      setIsLoading(false)
      return
    }

    let cancelled = false
    setIsLoading(true)
    setError(null)

    loaderRef
      .current()
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(toApiError(err))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      // Ignore any response that arrives after the inputs changed.
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled])

  const reload = useCallback(() => setNonce((value) => value + 1), [])

  return { data, isLoading, error, reload, setData }
}