// Pure derivations the screens draw from API data. Kept free of React and
// fetch so the tests can exercise them directly.

/** The dashboard timeline track: 9 AM to 5 PM, in minutes. */
export const TRACK_MIN = 480

const ACTIVE = new Set(['queued', 'running', 'waiting'])

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

/**
 * Maps this user's tasks onto the dashboard's 9 AM - 5 PM track.
 *
 * A task shows up when it was created today, finished today, or is still in
 * flight; its bar runs from `created_at` to the last status change (or now,
 * while it runs), clamped to the track. At most six bars, oldest first, so a
 * busy day cannot turn the card into a wall.
 */
export function buildTimelineBars(tasks, now = new Date()) {
  const dayStart = new Date(now)
  dayStart.setHours(9, 0, 0, 0)
  const toMinutes = (date) =>
    Math.min(TRACK_MIN, Math.max(0, (date - dayStart) / 60_000))

  const bars = []
  for (const task of tasks) {
    const created = new Date(task.created_at)
    const finished = task.status === 'completed' || task.status === 'failed'
    const ended = finished ? new Date(task.updated_at) : now
    const active = ACTIVE.has(task.status)

    if (!sameDay(created, now) && !sameDay(ended, now) && !active) continue

    const start = Math.min(toMinutes(created), TRACK_MIN - 4)
    let end = toMinutes(ended)
    // Everything after 5 PM sits at the right edge: the track is a
    // business-day view, but an evening task still has to be visible.
    if (end <= start) end = Math.min(TRACK_MIN, start + 4)

    bars.push({ id: task.id, label: task.prompt, status: task.status, start, end })
  }

  return bars
    .sort((a, b) => b.end - a.end || b.start - a.start)
    .slice(0, 6)
    .sort((a, b) => a.start - b.start)
}

/**
 * How long one narrated step took: the gap since the previous step (or since
 * the task was queued for the first one), in the compact form the plan row
 * shows — "4 s", "2 m", "1 h".
 */
export function stepDuration(fromIso, toIso) {
  const seconds = Math.max(
    0,
    Math.round((new Date(toIso) - new Date(fromIso)) / 1000),
  )
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} m`
  return `${Math.floor(minutes / 60)} h`
}

/**
 * Folds freshly fetched or pushed history rows into the list already on
 * screen: newest first, ids never repeated, capped like the card.
 */
export function mergeHistory(incoming, existing) {
  const seen = new Set(existing.map((row) => row.id))
  return [...existing, ...incoming.filter((row) => !seen.has(row.id))].slice(
    0,
    12,
  )
}

/**
 * The Desktop Control action card: this session's rows first (they carry the
 * audit marker), then stored history minus every row a session row already
 * covers through its server id.
 */
export function mergeActionHistory(local, history) {
  const covered = new Set(
    local.map((row) => row.serverId).filter((id) => id !== undefined),
  )
  const rest = history.filter((row) => !covered.has(row.id))
  return [...local, ...rest].slice(0, 12)
}

/**
 * Turns the worker's narrated steps into execution-plan rows.
 *
 * Every recorded step already happened, so rows are done — except the newest
 * one while the task is still running or waiting, an error step, and the
 * newest step of a failed task.
 */
export function derivePlan(steps, task) {
  const last = steps.length - 1
  const status = task?.status

  return steps.map((step, index) => {
    let derived = 'done'
    if (step.kind === 'error') derived = 'failed'
    else if (index === last && (status === 'running' || status === 'waiting'))
      derived = status
    else if (index === last && status === 'failed') derived = 'failed'

    const previous = index === 0 ? task?.created_at : steps[index - 1].created_at
    return {
      n: step.seq,
      title: step.message,
      kind: step.kind,
      status: derived,
      duration: previous ? stepDuration(previous, step.created_at) : '',
    }
  })
}
