import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  api,
  clearSession,
  getAccessToken,
  onUnauthenticatedChange,
  saveSession,
} from '../api/client.js'

const AuthContext = createContext(null)

/**
 * Session state for the whole app.
 * status: 'loading' | 'authenticated' | 'anonymous'
 */
export function AuthProvider({ children }) {
  const [status, setStatus] = useState(
    getAccessToken() || localStorage.getItem('skypilot.refresh_token')
      ? 'loading'
      : 'anonymous',
  )
  const [user, setUser] = useState(null)

  const adopt = useCallback((me) => {
    setUser({ id: me.id, email: me.email })
    setStatus('authenticated')
  }, [])

  // Bootstrap: a reload keeps you signed in by rotating the stored refresh
  // token and re-reading the account from /users/me.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!localStorage.getItem('skypilot.refresh_token')) {
        if (!cancelled) setStatus('anonymous')
        return
      }

      // A backend that is restarting is not a dead session: retry a couple of
      // times, and never throw away the refresh token over a network error.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 1500))
        if (cancelled) return
        try {
          const me = await api('/api/v1/users/me')
          if (!cancelled) adopt(me)
          return
        } catch (err) {
          if (cancelled) return
          if (err?.offline && attempt < 2) continue
          if (err?.offline) {
            setStatus('anonymous')
            return
          }
          clearSession()
          setStatus('anonymous')
          return
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [adopt])

  // The API client tells us whenever a refresh fails anywhere.
  useEffect(
    () =>
      onUnauthenticatedChange(() => {
        setUser(null)
        setStatus('anonymous')
      }),
    [],
  )

  const login = useCallback(async (email, password) => {
    const session = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    })
    saveSession(session)
    adopt(session.user)
    return session.user
  }, [adopt])

  const register = useCallback(
    async (email, password) => {
      const session = await api('/api/v1/auth/register', {
        method: 'POST',
        body: { email, password },
        auth: false,
      })
      saveSession(session)
      adopt(session.user)
      return session.user
    },
    [adopt],
  )

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem('skypilot.refresh_token')
    if (refreshToken) {
      try {
        await api('/api/v1/auth/logout', {
          method: 'POST',
          body: { refresh_token: refreshToken },
          auth: false,
        })
      } catch {
        /* revoking locally still signs you out */
      }
    }
    clearSession()
    setUser(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
