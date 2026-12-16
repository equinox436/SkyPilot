// Thin fetch wrapper around the SkyPilot API.
//
// Responsibilities:
//  - attach the access token
//  - refresh and retry once on 401 (token rotation)
//  - keep the refresh token in localStorage so a reload stays signed in
//  - turn non-2xx responses into thrown Error objects with the API message

const BASE = import.meta.env.VITE_API_URL || ''

const ACCESS_KEY = 'skypilot.access_token'
const REFRESH_KEY = 'skypilot.refresh_token'

let accessToken = localStorage.getItem(ACCESS_KEY)
let expiresAt = 0
let refreshing = null
const onUnauthenticated = new Set()

/** Called by AuthContext when the session ends anywhere in the app. */
export function onUnauthenticatedChange(fn) {
  onUnauthenticated.add(fn)
  return () => onUnauthenticated.delete(fn)
}

export function getAccessToken() {
  return accessToken
}

export function saveSession({ access_token, refresh_token, expires_in }) {
  accessToken = access_token
  expiresAt = Date.now() + (expires_in - 30) * 1000 // refresh 30s early
  localStorage.setItem(ACCESS_KEY, access_token)
  localStorage.setItem(REFRESH_KEY, refresh_token)
}

export function clearSession() {
  accessToken = null
  expiresAt = 0
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
}

function notifyUnauthenticated() {
  clearSession()
  onUnauthenticated.forEach((fn) => fn())
}

/** Exchanges the stored refresh token for a new pair. Deduplicates calls. */
async function refreshSession() {
  if (refreshing) return refreshing
  const refreshToken = localStorage.getItem(REFRESH_KEY)
  if (!refreshToken) return false

  refreshing = (async () => {
    try {
      const res = await fetch(`${BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      if (!res.ok) return false
      saveSession(await res.json())
      return true
    } catch {
      return false
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

/**
 * Runs a request, transparently refreshing an expired access token first.
 * `auth: false` skips the token entirely (login, register).
 */
export async function api(path, { method = 'GET', body, auth = true } = {}) {
  if (auth && accessToken && Date.now() > expiresAt) {
    const ok = await refreshSession()
    if (!ok) {
      notifyUnauthenticated()
      throw new Error('Your session expired. Please sign in again.')
    }
  }

  const headers = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (auth && accessToken) headers.authorization = `Bearer ${accessToken}`

  let res
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Cannot reach the SkyPilot backend. Is it running on :8080?')
  }

  // One retry after a forced refresh when the server rejects the token.
  if (res.status === 401 && auth) {
    const ok = await refreshSession()
    if (ok) {
      res = await fetch(BASE + path, {
        method,
        headers: {
          ...headers,
          authorization: `Bearer ${accessToken}`,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    }
    if (res.status === 401) {
      notifyUnauthenticated()
      throw new Error('Your session expired. Please sign in again.')
    }
  }

  if (res.status === 204) return null

  let payload = null
  try {
    payload = await res.json()
  } catch {
    /* empty body */
  }

  if (!res.ok) {
    const message = payload?.error || `Request failed (${res.status})`
    const error = new Error(message)
    error.status = res.status
    throw error
  }
  return payload
}

export const apiGet = (path, opts) => api(path, opts)
export const apiPost = (path, body, opts) => api(path, { ...opts, method: 'POST', body })
