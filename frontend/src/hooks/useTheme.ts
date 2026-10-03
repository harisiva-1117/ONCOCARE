/**
 * Global theme state.
 *
 * Both portals share one component language; only the CSS variable binding on
 * <body> differs. The portal supplies the *default* skin (doctor -> dark,
 * patient -> light) and the user may override it. The override is persisted in
 * localStorage so the choice survives reloads and new tabs.
 *
 * The preference is stored *per portal*. A single shared key let one portal's
 * explicit choice leak into the other: a doctor who picked dark forced the
 * patient portal dark on the next sign-in, so the patient portal almost never
 * got its light default on a shared machine. Each portal now remembers its own
 * choice and otherwise falls back to its own default.
 */
import { useCallback, useEffect, useState } from 'react'

export type ThemeSkin = 'dark' | 'light'
export type Portal = 'doctor' | 'patient'

const STORAGE_KEYS: Record<Portal, string> = {
  doctor: 'orthocare:theme:doctor',
  patient: 'orthocare:theme:patient',
}

/** Key written by earlier builds, read once so existing choices are not lost. */
const LEGACY_KEY = 'orthocare:theme'

function readRaw(key: string): ThemeSkin | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === 'dark' || raw === 'light' ? raw : null
  } catch {
    return null
  }
}

function readStored(portal: Portal): ThemeSkin | null {
  return readRaw(STORAGE_KEYS[portal]) ?? readRaw(LEGACY_KEY)
}

/** The portal's own default skin. */
export function defaultSkinFor(portal: Portal): ThemeSkin {
  return portal === 'doctor' ? 'dark' : 'light'
}

export function useTheme(portal: Portal) {
  const [skin, setSkin] = useState<ThemeSkin>(() => readStored(portal) ?? defaultSkinFor(portal))

  // A portal switch (sign out -> sign in as the other role) re-applies that
  // portal's default unless the user has explicitly chosen a skin *for it*.
  useEffect(() => {
    setSkin(readStored(portal) ?? defaultSkinFor(portal))
  }, [portal])

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS[portal], skin)
      // Drop the legacy key so it can never bleed across roles again.
      window.localStorage.removeItem(LEGACY_KEY)
    } catch {
      // Persisting is best-effort; the in-memory value still works.
    }
  }, [skin, portal])

  const toggle = useCallback(() => {
    setSkin((current) => (current === 'dark' ? 'light' : 'dark'))
  }, [])

  return { skin, setSkin, toggle }
}
