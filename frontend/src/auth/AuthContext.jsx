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
  // Set while the backend is unreachable: the session is kept, not dropped,
  // and the shell says why instead of showing a login form that cannot work.
  const [offline, setOffline] = useState(false)

  const adopt = useCallback((me) => {
    setUser({ id: me.id, email: me.email })
    setStatus('authenticated')
  }, [])

  // Bootstrap: a reload keeps you signed in by rotating the stored refresh
  // token and re-reading the account from /users/me.
  useEffect(() => {
    let cancelled = false
    let timer

    async function boot() {
      if (!localStorage.getItem('skypilot.refresh_token')) {
        if (!cancelled) setStatus('anonymous')
        return
      }

      // A backend that is restarting — or unreachable altogether — is not a
      // dead session: keep the tokens, say so, and keep trying with a capped
      // backoff. Only an answer from the API can end a session.
      for (let attempt = 0; ; attempt += 1) {
        try {
          const me = await api('/api/v1/users/me')
          if (!cancelled) {
            setOffline(false)
            adopt(me)
          }
          return
        } catch (err) {
          if (cancelled) return
          if (!err?.offline) {
            clearSession()
            setStatus('anonymous')
            return
          }
          setOffline(true)
          const delay = Math.min(1500 * 2 ** attempt, 10000)
          await new Promise((resolve) => {
            timer = setTimeout(resolve, delay)
          })
          if (cancelled) return
        }
      }
    }

    boot()
    return () => {
      cancelled = true
      clearTimeout(timer)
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
    () => ({ status, user, offline, login, register, logout }),
    [status, user, offline, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
