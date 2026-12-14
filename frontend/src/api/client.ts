/**
 * Centralised Axios client.
 *
 * Every request in the app goes through this instance: it owns the base URL,
 * the bearer token, error normalisation and the global 401 handling. No
 * component should ever construct its own Axios instance or hard-code a URL.
 */
import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'

/**
 * API origin.
 *
 * Every api/* module already includes the `/api` prefix in its path, so this
 * value is only an origin (or empty for same-origin). In production Vercel
 * serves the Vite app and rewrites `/api/*` to the FastAPI service on the same
 * domain, therefore the built app needs no base URL at all.
 *
 * - production build with no VITE_API_BASE_URL -> same origin (`/api/...`)
 * - local `vite dev` with no variable           -> http://localhost:8000
 * - explicit VITE_API_BASE_URL                  -> that origin
 */
const configuredBaseUrl: string = (import.meta.env.VITE_API_BASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '')

export const API_BASE_URL: string =
  configuredBaseUrl || (import.meta.env.DEV ? 'http://localhost:8000' : '')

const TOKEN_STORAGE_KEY = 'hcc.access_token'

/** Persisted JWT. The backend issues it from POST /api/auth/login. */
export const tokenStore = {
  get(): string | null {
    try {
      return window.localStorage.getItem(TOKEN_STORAGE_KEY)
    } catch {
      return null
    }
  },
  set(token: string): void {
    try {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } catch {
      /* storage unavailable - the session simply stays in memory */
    }
  },
  clear(): void {
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY)
    } catch {
      /* ignore */
    }
  },
}

/** A normalised, user-safe error. Never leaks a stack trace. */
export interface ApiError {
  /** HTTP status, or 0 when the request never reached the server. */
  status: number;
  /** Short, human-readable message suitable for display. */
  message: string;
  /** Per-field validation errors, when the backend returned any. */
  fieldErrors: Record<string, string>;
  /** True when the failure was a transport problem rather than an HTTP error. */
  isNetworkError: boolean;
}

const GENERIC_MESSAGES: Record<number, string> = {
  400: 'That request could not be processed. Please review the details and try again.',
  401: 'Your session has expired. Please sign in again.',
  403: 'You do not have permission to view or change this record.',
  404: 'We could not find what you were looking for.',
  409: 'That record already exists.',
  413: 'That file is too large to upload.',
  422: 'Some of the details provided are not valid.',
  500: 'Something went wrong on the server. Please try again.',
  502: 'The AI service could not be reached. Please try again in a moment.',
  503: 'AI features are not available on this server right now.',
}

/**
 * Turn any backend failure into a displayable ApiError.
 *
 * The FastAPI error handler produces `detail` as either a plain string or an
 * array of validation errors, so both shapes are handled here. A blob request
 * (the document viewer) receives its errors as a Blob too, so that is decoded
 * before parsing.
 */
export function toApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<unknown>
    const status = axiosError.response?.status ?? 0

    if (!axiosError.response) {
      return {
        status: 0,
        message:
          'Unable to reach the server. Check that the backend is running and try again.',
        fieldErrors: {},
        isNetworkError: true,
      }
    }

    const payload = axiosError.response.data

    // A blob request (the document viewer) also receives its error as a Blob,
    // which cannot be read synchronously here - `apiErrorFromBlob` handles that
    // case, so fall back to the status message.
    if (typeof Blob !== 'undefined' && payload instanceof Blob) {
      return {
        status,
        message:
          GENERIC_MESSAGES[status] ?? 'Something went wrong. Please try again.',
        fieldErrors: {},
        isNetworkError: false,
      }
    }

    const fieldErrors: Record<string, string> = {}
    let message = GENERIC_MESSAGES[status] ?? 'Something went wrong. Please try again.'

    if (typeof payload === 'string' && payload.trim()) {
      message = payload
    } else if (payload && typeof payload === 'object') {
      const body = payload as Record<string, unknown>
      const detail = body.detail

      if (typeof detail === 'string' && detail.trim()) {
        message = detail
      } else if (Array.isArray(detail)) {
        // 422 shape: one readable line per invalid field.
        const lines = detail
          .map((entry) => {
            if (!entry || typeof entry !== 'object') return ''
            const item = entry as { loc?: unknown; msg?: unknown }
            const location = Array.isArray(item.loc) ? item.loc.filter((p) => p !== 'body').join('.') : ''
            const text = typeof item.msg === 'string' ? item.msg : 'Invalid value'
            const prefix = status === 422 && location ? `${location}: ` : ''
            return `${prefix}${text}`
          })
          .filter(Boolean)
        if (lines.length) message = lines.join(' · ')
      }
    }

    return { status, message, fieldErrors, isNetworkError: false }
  }

  return {
    status: 0,
    message: 'Something went wrong. Please try again.',
    fieldErrors: {},
    isNetworkError: true,
  }
}

/** Decode a blob error body so its `detail` can be shown to the user. */
export async function apiErrorFromBlob(error: unknown): Promise<ApiError> {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      try {
        const text = await data.text()
        const parsed: unknown = JSON.parse(text)
        return normaliseApiError(error, parsed)
      } catch {
        /* fall through to the status-based message */
      }
    }
  }
  return toApiError(error)
}

function normaliseApiError(error: AxiosError<unknown>, payload: unknown): ApiError {
  const status = error.response?.status ?? 0
  let message = GENERIC_MESSAGES[status] ?? 'Something went wrong. Please try again.'
  const detail = (payload as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string' && detail.trim()) message = detail
  return { status, message, fieldErrors: {}, isNetworkError: false }
}

/** Notified when the API rejects the stored token, so AuthContext can clear it. */
type UnauthorizedHandler = () => void
let onUnauthorized: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(handler: UnauthorizedHandler): void {
  onUnauthorized = handler
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json' },
})

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenStore.get()
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      tokenStore.clear()
      onUnauthorized?.()
    }
    return Promise.reject(error)
  },
)

/**
 * Thin typed wrapper used by every api/* module.
 *
 * `query` values of `undefined`/`null` are dropped so optional filters are never
 * sent as the literal string "undefined".
 */
export async function get<T>(
  url: string,
  query?: Record<string, unknown>,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await apiClient.get<T>(url, { params: cleanParams(query), ...config })
  return response.data
}

export async function post<T>(
  url: string,
  body?: unknown,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await apiClient.post<T>(url, body, config)
  return response.data
}

export async function put<T>(
  url: string,
  body?: unknown,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await apiClient.put<T>(url, body, config)
  return response.data
}

export async function patch<T>(
  url: string,
  body?: unknown,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await apiClient.patch<T>(url, body, config)
  return response.data
}

export async function del<T>(
  url: string,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await apiClient.delete<T>(url, config)
  return response.data
}

function cleanParams(query?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!query) return undefined
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    out[key] = value
  }
  return Object.keys(out).length ? out : undefined
}