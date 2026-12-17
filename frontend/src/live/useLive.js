import { useEffect, useRef, useState } from 'react'
import { liveStatus, subscribe, subscribeStatus } from './live.js'

/**
 * Runs `onEvent` for every live update from the backend while mounted.
 *
 * The handler is kept in a ref so pages can pass a fresh closure on every
 * render without resubscribing the socket.
 */
export function useLive(onEvent) {
  const ref = useRef(onEvent)
  useEffect(() => {
    ref.current = onEvent
  })

  useEffect(() => subscribe((envelope) => ref.current(envelope)), [])
}

/** Connection state for the sidebar indicator. */
export function useLiveStatus() {
  const [status, setStatus] = useState(liveStatus)
  useEffect(() => subscribeStatus(setStatus), [])
  return status
}
