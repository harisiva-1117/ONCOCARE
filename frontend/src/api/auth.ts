/** Authentication endpoints - see /docs Authentication tag. */
import { get, post } from './client'
import type { LoginRequest, Token, UserCreate, UserRead } from '@/types/api'

/** `POST /api/auth/login` - public. Returns the JWT plus the embedded user. */
export function login(payload: LoginRequest) {
  return post<Token>('/api/auth/login', payload)
}

/** `GET /api/auth/me` - requires a bearer token. */
export function me() {
  return get<UserRead>('/api/auth/me')
}

/**
 * `POST /api/auth/register` - public.
 *
 * The backend accepts patients only; a doctor role is refused with 403.
 */
export function register(payload: UserCreate) {
  return post<Token>('/api/auth/register', payload)
}

// The backend exposes no logout endpoint: signing out means disposing of the
// stored JWT, which AuthContext handles.