/**
 * Authentication state.
 *
 * The backend is the single source of truth: we hold the JWT it issued, then
 * call GET /api/auth/me to confirm the session and learn the role. No role is
 * ever assumed from client-side state alone.
 */
import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import * as authApi from '@/api/auth'
import { setUnauthorizedHandler, toApiError, tokenStore } from '@/api/client'
import type { ApiError } from '@/api/client'
import type { UserRead } from '@/types/api'

export interface AuthContextValue {
  user: UserRead | null
  /** True while the stored token is being verified against /api/auth/me. */
  isInitialising: boolean
  /** True while a login request is in flight. */
  isSigningIn: boolean
  error: ApiError | null
  isAuthenticated: boolean
  signIn: (email: string, password: string) => Promise<UserRead | null>
  signOut: () => void
  clearError: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserRead | null>(null)
  const [isInitialising, setIsInitialising] = useState<boolean>(
    () => tokenStore.get() !== null,
  )
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  // A 401 from any request means the stored token is no longer usable.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null)
      setIsInitialising(false)
    })
    return () => setUnauthorizedHandler(() => undefined)
  }, [])

  // Restore the session on first load when a token is already present.
  useEffect(() => {
    let cancelled = false
    const token = tokenStore.get()
    if (!token) {
      setIsInitialising(false)
      return
    }

    authApi
      .me()
      .then((profile) => {
        if (!cancelled) setUser(profile)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        tokenStore.clear()
        setUser(null)
        // A rejected token is an expected condition, not a page-level error.
        const apiError = toApiError(err)
        if (apiError.status !== 401) setError(apiError)
      })
      .finally(() => {
        if (!cancelled) setIsInitialising(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    setIsSigningIn(true)
    setError(null)
    try {
      const token = await authApi.login({ email, password })
      tokenStore.set(token.access_token)
      // Trust /api/auth/me over the token body: it also exposes patient_id.
      const profile = await authApi.me()
      setUser(profile)
      return profile
    } catch (err) {
      const apiError = toApiError(err)
      if (apiError.status === 401) {
        tokenStore.clear()
        setUser(null)
      }
      setError({
        ...apiError,
        message:
          apiError.status === 401
            ? 'Incorrect email or password. Please try again.'
            : apiError.message,
      })
      return null
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const signOut = useCallback(() => {
    tokenStore.clear()
    setUser(null)
    setError(null)
  }, [])

  const clearError = useCallback(() => setError(null), [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isInitialising,
      isSigningIn,
      error,
      isAuthenticated: user !== null,
      signIn,
      signOut,
      clearError,
    }),
    [user, isInitialising, isSigningIn, error, signIn, signOut, clearError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}