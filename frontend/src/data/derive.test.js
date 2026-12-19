import { describe, expect, it } from 'vitest'
import {
  buildTimelineBars,
  derivePlan,
  mergeActionHistory,
  mergeHistory,
  stepDuration,
  TRACK_MIN,
} from './derive.js'

const iso = (h, m, s = 0) => {
  const d = new Date()
  d.setHours(h, m, s, 0)
  return d.toISOString()
}

const task = (overrides) => ({
  id: 't1',
  prompt: 'Summarize the inbox',
  status: 'running',
  created_at: iso(10, 0),
  updated_at: iso(10, 0),
  ...overrides,
})

describe('buildTimelineBars', () => {
  const now = iso(12, 0)

  it('returns an empty track when there is nothing to show', () => {
    expect(buildTimelineBars([], new Date(now))).toEqual([])
  })

  it('draws a running task from creation to now', () => {
    const [bar] = buildTimelineBars([task({ created_at: iso(10, 0) })], new Date(now))
    expect(bar.status).toBe('running')
    expect(bar.start).toBe(60) // 10:00 on a 9 AM track
    expect(bar.end).toBe(180) // 12:00 now
  })

  it('ends a completed task at its last status change', () => {
    const [bar] = buildTimelineBars(
      [task({ status: 'completed', updated_at: iso(10, 30) })],
      new Date(now),
    )
    expect(bar.end).toBe(90)
  })

  it('keeps a task from yesterday that is still in flight', () => {
    const created = new Date(now)
    created.setDate(created.getDate() - 1)
    const [bar] = buildTimelineBars(
      [task({ created_at: created.toISOString() })],
      new Date(now),
    )
    expect(bar.start).toBe(0) // clamped to the start of the track
  })

  it('shows an evening task as a nub at the right edge of the track', () => {
    const [bar] = buildTimelineBars([task({ created_at: iso(18, 0) })], new Date(now))
    expect(bar.start).toBe(TRACK_MIN - 4)
    expect(bar.end).toBe(TRACK_MIN)
  })

  it('keeps a visible nub for a task that started and ended in one minute', () => {
    const [bar] = buildTimelineBars(
      [task({ status: 'failed', created_at: iso(9, 0), updated_at: iso(9, 0) })],
      new Date(now),
    )
    expect(bar.end).toBeGreaterThan(bar.start)
  })

  it('caps the card at six bars, preferring the most recent', () => {
    const tasks = Array.from({ length: 8 }, (_, i) =>
      task({ id: `t${i}`, created_at: iso(9, i) }),
    )
    const bars = buildTimelineBars(tasks, new Date(now))
    expect(bars).toHaveLength(6)
    expect(bars.map((b) => b.id)).not.toContain('t0')
    // Still drawn oldest-first for the card.
    expect(bars.map((b) => b.start)).toEqual([...bars.map((b) => b.start)].sort((a, b) => a - b))
  })

  it('maps every task status to a bar', () => {
    for (const status of ['queued', 'running', 'waiting', 'completed', 'failed']) {
      const [bar] = buildTimelineBars([task({ status, updated_at: iso(11, 0) })], new Date(now))
      expect(bar.status).toBe(status)
    }
    expect(TRACK_MIN).toBe(480)
  })
})

describe('stepDuration', () => {
  it('formats seconds, minutes and hours', () => {
    const from = iso(10, 0, 0)
    expect(stepDuration(from, iso(10, 0, 4))).toBe('4 s')
    expect(stepDuration(from, iso(10, 2, 0))).toBe('2 m')
    expect(stepDuration(from, iso(13, 0, 0))).toBe('3 h')
  })

  it('never reports a negative gap', () => {
    expect(stepDuration(iso(10, 0), iso(9, 0))).toBe('0 s')
  })
})

describe('derivePlan', () => {
  const steps = [
    { seq: 1, kind: 'log', message: 'Opened the inbox', created_at: iso(10, 0, 0) },
    { seq: 2, kind: 'browser', message: 'Read message three', created_at: iso(10, 0, 5) },
    { seq: 3, kind: 'error', message: 'Could not send', created_at: iso(10, 0, 9) },
  ]

  it('marks an error step failed regardless of task status', () => {
    const plan = derivePlan(steps, { status: 'completed', created_at: iso(9, 59) })
    expect(plan.map((s) => s.status)).toEqual(['done', 'done', 'failed'])
  })

  it('puts the newest step in flight while the task runs', () => {
    const plan = derivePlan(steps.slice(0, 2), { status: 'running', created_at: iso(9, 59) })
    expect(plan.map((s) => s.status)).toEqual(['done', 'running'])
  })

  it('shows the newest step as waiting when the task waits for approval', () => {
    const plan = derivePlan(steps.slice(0, 2), { status: 'waiting', created_at: iso(9, 59) })
    expect(plan[1].status).toBe('waiting')
  })

  it('fails the newest step of a failed task that has no error row', () => {
    const plan = derivePlan(steps.slice(0, 2), { status: 'failed', created_at: iso(9, 59) })
    expect(plan.map((s) => s.status)).toEqual(['done', 'failed'])
  })

  it('numbers rows from the worker sequence and times them from the task', () => {
    const plan = derivePlan(steps.slice(0, 1), { status: 'queued', created_at: iso(10, 0, 0) })
    expect(plan[0]).toMatchObject({ n: 1, title: 'Opened the inbox', kind: 'log' })
    expect(plan[0].duration).toBe('0 s')
  })

  it('measures each step against the previous one', () => {
    const plan = derivePlan(steps.slice(0, 2), { status: 'completed', created_at: iso(9, 0) })
    expect(plan[1].duration).toBe('5 s')
  })

  it('handles a task with no steps yet', () => {
    expect(derivePlan([], { status: 'queued' })).toEqual([])
  })
})

describe('mergeHistory', () => {
  const row = (id) => ({ id, target: `row ${id}`, result: 'recorded', at: iso(10, 0) })

  it('keeps existing rows first and never repeats an id', () => {
    const merged = mergeHistory([row('a'), row('b')], [row('b')])
    expect(merged.map((r) => r.id)).toEqual(['b', 'a'])
  })

  it('starts from an empty list', () => {
    expect(mergeHistory([row('a')], []).map((r) => r.id)).toEqual(['a'])
  })

  it('caps the card at twelve rows', () => {
    const many = Array.from({ length: 15 }, (_, i) => row(`n${i}`))
    expect(mergeHistory(many, [])).toHaveLength(12)
    // Incoming is newest first: the cap keeps the first twelve.
    expect(mergeHistory(many, [])[11].id).toBe('n11')
  })
})

describe('mergeActionHistory', () => {
  const local = [
    { id: 'l1', target: 'Moved pointer', result: 'approved', at: iso(12, 0), audit: 'saved', serverId: 's1' },
    { id: 'l2', target: 'Typed 4 characters', result: 'denied', at: iso(12, 1), audit: 'failed' },
  ]
  const history = [
    { id: 's1', target: 'Moved pointer', result: 'approved', at: iso(12, 0), audit: 'saved' },
    { id: 's0', target: 'Armed control', result: 'recorded', at: iso(11, 0), audit: 'saved' },
  ]

  it('puts session rows first and drops the history copy they cover', () => {
    const merged = mergeActionHistory(local, history)
    expect(merged.map((r) => r.id)).toEqual(['l1', 'l2', 's0'])
  })

  it('keeps history rows from earlier sessions', () => {
    const merged = mergeActionHistory([], history)
    expect(merged.map((r) => r.id)).toEqual(['s1', 's0'])
  })

  it('shows a session row whose audit write failed (no server id)', () => {
    const merged = mergeActionHistory([local[1]], [])
    expect(merged[0].audit).toBe('failed')
  })

  it('treats a missing history as empty', () => {
    expect(mergeActionHistory(local, []).map((r) => r.id)).toEqual([
      'l1',
      'l2',
    ])
  })

  it('caps the merged card at twelve rows', () => {
    const manyLocal = Array.from({ length: 10 }, (_, i) => ({
      id: `l${i}`,
      target: 'x',
      result: 'recorded',
      at: iso(12, 0),
    }))
    const manyHistory = Array.from({ length: 10 }, (_, i) => ({
      id: `h${i}`,
      target: 'y',
      result: 'recorded',
      at: iso(11, 0),
    }))
    expect(mergeActionHistory(manyLocal, manyHistory)).toHaveLength(12)
  })
})
