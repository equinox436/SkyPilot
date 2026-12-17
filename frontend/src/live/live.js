// Live update channel: one shared WebSocket to /api/v1/ws.
//
// The backend pushes `{ kind, data }` envelopes for everything that changes
// (task.created, activity.created, agent.deleted, ...). Pages subscribe and
// refetch what they show, so the dashboard never needs a manual reload.

import { ensureFreshToken, onUnauthenticatedChange } from '../api/client.js'

const MAX_BACKOFF_MS = 15000

let socket = null
let reconnectTimer = null
let attempts = 0
let wanted = false

/** 'idle' | 'connecting' | 'live' | 'reconnecting' | 'signed-out' */
let status = 'idle'

const handlers = new Set()
const statusHandlers = new Set()

function setStatus(next) {
  if (status === next) return
  status = next
  statusHandlers.forEach((fn) => fn(next))
}

function endpoint() {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  // Same origin: in dev Vite proxies /api (including websockets) to :8080.
  return `${proto}://${window.location.host}/api/v1/ws`
}

function scheduleReconnect() {
  if (reconnectTimer || !wanted) return
  const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempts)
  attempts += 1
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    open()
  }, delay)
}

async function open() {
  if (!wanted || socket) return

  const token = await ensureFreshToken()
  if (!token) {
    // Signed out: wait for the next subscribe() after logging back in.
    setStatus('signed-out')
    return
  }

  setStatus(attempts > 0 ? 'reconnecting' : 'connecting')

  let ws
  try {
    ws = new WebSocket(`${endpoint()}?token=${encodeURIComponent(token)}`)
  } catch {
    scheduleReconnect()
    return
  }
  socket = ws

  ws.onopen = () => {
    attempts = 0
    setStatus('live')
  }

  ws.onmessage = (event) => {
    let envelope
    try {
      envelope = JSON.parse(event.data)
    } catch {
      return
    }
    if (!envelope || envelope.kind === 'hello' || envelope.kind === 'pong') return
    handlers.forEach((fn) => fn(envelope))
  }

  ws.onclose = () => {
    if (socket !== ws) return
    socket = null
    if (!wanted) {
      setStatus('idle')
      return
    }
    setStatus('reconnecting')
    scheduleReconnect()
  }

  ws.onerror = () => {
    // onclose always follows; nothing to do here.
  }
}

function close() {
  wanted = false
  attempts = 0
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (socket) {
    const ws = socket
    socket = null
    ws.close()
  }
  setStatus('idle')
}

/** Subscribes to every live event. Unsubscribing the last handler closes the socket. */
export function subscribe(fn) {
  handlers.add(fn)
  wanted = true
  if (!socket && !reconnectTimer) open()
  return () => {
    handlers.delete(fn)
    if (handlers.size === 0) close()
  }
}

/** Observes the connection status for indicators in the chrome. */
export function subscribeStatus(fn) {
  statusHandlers.add(fn)
  fn(status)
  return () => statusHandlers.delete(fn)
}

export function liveStatus() {
  return status
}

// A revoked session must not leave a socket open behind the login screen.
onUnauthenticatedChange(() => close())
