// Thin fetch wrapper around the SkyPilot API.
//
// Responsibilities:
//  - attach the access token
//  - refresh and retry once on 401 (token rotation)
//  - keep the refresh token in localStorage so a reload stays signed in
//  - turn non-2xx responses into thrown Error objects with the API message

/**
 * True inside the Tauri desktop shell, which loads this dashboard from its
 * own origin (tauri://localhost or http://tauri.localhost).
 */
export function isDesktop() {
  return Boolean(window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke)
}

/**
 * Where the API lives. Same origin on the web (Vite proxies /api in dev), the
 * local API process in the desktop shell, VITE_API_URL when it is set.
 */
export function apiBase() {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL
  if (isDesktop()) return localStorage.getItem('skypilot.api_url') || 'http://127.0.0.1:8080'
  return ''
}

/** WebSocket URL for the live channel, following the same base as apiBase. */
export function wsUrl(token) {
  const suffix = `/api/v1/ws?token=${encodeURIComponent(token)}`
  const base = apiBase()
  if (base) return `${base.replace(/^http/, 'ws')}${suffix}`
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${window.location.host}${suffix}`
}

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

/**
 * Returns a usable access token, rotating the refresh token first when the
 * current one is expired. Used before opening the WebSocket, which cannot
 * attach an Authorization header.
 *
 * `null` means the session is definitively gone; a backend that is merely
 * unreachable keeps the current token so the caller can retry later.
 */
export async function ensureFreshToken() {
  if (accessToken && Date.now() < expiresAt) return accessToken
  const outcome = await refreshSession()
  if (outcome === 'ok') return accessToken
  if (outcome === 'denied') return null
  return accessToken || null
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
/**
 * Rotates the refresh token and stores the new pair.
 *
 * Returns why the attempt ended, because the difference matters: `denied`
 * means the session is genuinely gone, while `offline` means the backend was
 * unreachable and the session must be kept for the next attempt. A network
 * blip must never sign the user out.
 *
 * @returns {Promise<'ok' | 'denied' | 'offline'>}
 */
async function refreshSession() {
  if (refreshing) return refreshing
  const refreshToken = localStorage.getItem(REFRESH_KEY)
  if (!refreshToken) return 'denied'

  refreshing = (async () => {
    try {
      const res = await fetch(`${apiBase()}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      if (!res.ok) {
        // Only an explicit rejection ends the session. A 5xx — or the dev
        // proxy answering while the API is down — is an outage to retry,
        // never a sign-out.
        return res.status === 401 || res.status === 403 ? 'denied' : 'offline'
      }
      saveSession(await res.json())
      return 'ok'
    } catch {
      return 'offline'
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
    const outcome = await refreshSession()
    // `offline` falls through: the request below still has a chance, and a
    // failed connection is reported as such instead of as a sign-out.
    if (outcome === 'denied') {
      notifyUnauthenticated()
      throw new Error('Your session expired. Please sign in again.')
    }
  }

  const headers = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (auth && accessToken) headers.authorization = `Bearer ${accessToken}`

  let res
  try {
    res = await fetch(apiBase() + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    const error = new Error('Cannot reach the SkyPilot backend. Is it running on :8080?')
    error.offline = true
    throw error
  }

  // One retry after a forced refresh when the server rejects the token.
  if (res.status === 401 && auth) {
    const outcome = await refreshSession()
    if (outcome === 'offline') {
      // Backend unreachable: keep the session, report the outage.
      const error = new Error('Cannot reach the SkyPilot backend. Is it running on :8080?')
      error.offline = true
      throw error
    }
    if (outcome === 'ok') {
      res = await fetch(apiBase() + path, {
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
    // A server error is an outage, not an application error: mark it offline
    // so a reload during downtime keeps the session instead of signing out.
    const outage = res.status >= 500
    const message =
      payload?.error ||
      (outage
        ? 'Cannot reach the SkyPilot backend. Is it running on :8080?'
        : `Request failed (${res.status})`)
    const error = new Error(message)
    error.status = res.status
    if (outage) error.offline = true
    throw error
  }
  return payload
}

export const apiGet = (path, opts) => api(path, opts)
export const apiPost = (path, body, opts) => api(path, { ...opts, method: 'POST', body })
