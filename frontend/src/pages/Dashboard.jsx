import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserRound, Plus } from 'lucide-react'
import { Card, PageHeader, Avatar } from '../components/ui.jsx'
import { api } from '../api/client.js'
import {
  createTask,
  fetchActivity,
  fetchAgents,
  fetchSummary,
  fetchTasks,
  formatWhen,
} from '../api/data.js'
import { buildTimelineBars, TRACK_MIN } from '../data/derive.js'
import { useLive } from '../live/useLive.js'

const statusStyles = {
  queued: 'bg-slate-400',
  running: 'bg-brand-500',
  waiting: 'bg-warning',
  completed: 'bg-success',
  failed: 'bg-danger',
}

const dotStyles = {
  running: 'bg-brand-500',
  warning: 'bg-warning',
  completed: 'bg-success',
  failed: 'bg-danger',
}

function StatCard({ label, value, valueClass, note }) {
  return (
    <Card className="px-5 py-4">
      <div className="text-[13.5px] text-slate-500">{label}</div>
      <div className={`mt-1.5 text-[34px] font-bold leading-none ${valueClass}`}>
        {value}
      </div>
      <div className="mt-2.5 text-[13px] text-slate-500">{note}</div>
    </Card>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [prompt, setPrompt] = useState('')
  const [agentId, setAgentId] = useState('')
  const [flash, setFlash] = useState('')
  const [formError, setFormError] = useState('')

  // Live numbers from the Rust backend (agents + tasks tables).
  const [summary, setSummary] = useState(null)
  const [agents, setAgents] = useState([])
  const [activity, setActivity] = useState(null)
  // null = loading, array = bars, { unavailable } = backend out of reach.
  const [bars, setBars] = useState(null)

  async function loadSummary() {
    try {
      setSummary(await fetchSummary())
    } catch {
      setSummary({ unavailable: true })
    }
  }

  async function loadActivity() {
    try {
      const rows = await fetchActivity()
      setActivity(
        rows.slice(0, 5).map((r) => ({
          id: r.id,
          text: r.target ? `${r.action}: ${r.target}` : r.action,
          time: formatWhen(r.created_at),
          tone:
            r.result === 'approved'
              ? 'completed'
              : r.result === 'denied'
                ? 'failed'
                : 'running',
        })),
      )
    } catch {
      setActivity([])
    }
  }

  async function loadTimeline() {
    try {
      setBars(buildTimelineBars(await fetchTasks()))
    } catch {
      setBars({ unavailable: true })
    }
  }

  useEffect(() => {
    loadSummary()
    loadActivity()
    loadTimeline()
    fetchAgents()
      .then((list) => {
        setAgents(list)
        setAgentId((current) => current || list[0]?.id || '')
      })
      .catch(() => setAgents([]))
  }, [])

  // Live: any change on the backend refreshes the counters and the feed.
  useLive(() => {
    loadSummary()
    loadActivity()
    loadTimeline()
    fetchAgents()
      .then((list) => {
        setAgents(list)
        setAgentId((current) => current || list[0]?.id || '')
      })
      .catch(() => {})
  })

  async function runTask(e) {
    e.preventDefault()
    setFormError('')
    if (!prompt.trim()) {
      setFormError('Describe the task you want the agents to do.')
      return
    }
    try {
      await createTask(prompt, agentId || null)
      setPrompt('')
      setFlash('Task queued — open Tasks to watch the plan run.')
      await loadSummary()
      loadActivity()
      loadTimeline()
      setTimeout(() => setFlash(''), 4000)
    } catch (err) {
      setFormError(err.message)
    }
  }

  const offline = summary?.unavailable

  return (
    <div className="px-8 py-7">
      <PageHeader
        title="Dashboard"
        subtitle="Everything your agents are doing, in one place."
        actions={
          <>
            <button
              onClick={() => navigate('/agents/new')}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <Plus size={15} />
              New agent
            </button>
            <Avatar letter={<UserRound size={16} />} className="h-9 w-9" />
          </>
        }
      />

      {/* Quick task */}
      <Card className="mb-5 px-6 py-5">
        <h2 className="mb-3.5 text-[15.5px] font-semibold text-slate-900">
          Quick task
        </h2>
        <form onSubmit={runTask}>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="Research the latest Rust frameworks, compare the top five, prepare a report and save it to my computer."
            className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3.5 text-[14.5px] text-slate-700 placeholder:text-slate-500 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="text-[14px] text-slate-600">Assign to</label>
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[14px] text-slate-800 focus:border-brand-500 focus:outline-none"
            >
              {agents.length ? (
                agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))
              ) : (
                <option value="">No agents yet — create one</option>
              )}
            </select>
            <span className="text-[13px] text-slate-500">
              Payments, deletions and form submissions will ask for your approval.
            </span>
            <button
              type="submit"
              className="ml-auto rounded-lg bg-brand-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
            >
              Run task
            </button>
          </div>
          {formError ? (
            <p className="mt-3 text-[13px] font-medium text-danger">{formError}</p>
          ) : null}
          {flash ? (
            <p className="mt-3 text-[13px] font-medium text-success">{flash}</p>
          ) : null}
        </form>
      </Card>

      {/* Stats - real counts from /api/v1/summary */}
      <div className="mb-5 grid grid-cols-4 gap-5">
        <StatCard
          label="Active agents"
          value={offline ? '—' : summary?.active_agents ?? '…'}
          valueClass="text-slate-900"
          note={
            offline
              ? 'Backend offline'
              : `${summary?.agents_working ?? 0} working now`
          }
        />
        <StatCard
          label="Running tasks"
          value={offline ? '—' : summary?.running_tasks ?? '…'}
          valueClass="text-slate-900"
          note={`${summary?.waiting_approval ?? 0} waiting for approval`}
        />
        <StatCard
          label="Completed tasks"
          value={offline ? '—' : summary?.completed_tasks ?? '…'}
          valueClass="text-success"
          note="All time"
        />
        <StatCard
          label="Failed tasks"
          value={offline ? '—' : summary?.failed_tasks ?? '…'}
          valueClass="text-danger"
          note="Review and retry"
        />
      </div>

      {/* Timeline + activity */}
      <div className="grid grid-cols-[1.55fr_1fr] gap-5">
        <Card className="px-6 py-5">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold text-slate-900">
              Task execution timeline
            </h2>
            <span className="text-[13px] text-slate-500">Today</span>
          </div>

          <div className="space-y-3.5">
            {bars === null ? (
              <p className="text-[13.5px] text-slate-500">Loading timeline…</p>
            ) : bars.unavailable ? (
              <p className="text-[13.5px] text-slate-500">
                Timeline unavailable — the backend didn't respond.
              </p>
            ) : bars.length === 0 ? (
              <p className="text-[13.5px] text-slate-500">
                Nothing on today's track yet — queue a task from Quick task and
                it shows up here.
              </p>
            ) : (
              bars.map((row) => (
                <div key={row.id} className="flex items-center gap-4">
                  <div className="w-[175px] shrink-0 truncate text-[13.5px] text-slate-700">
                    {row.label}
                  </div>
                  <div className="relative h-3 flex-1 rounded-full bg-slate-100">
                    <div
                      className={`absolute top-0 h-3 rounded-full ${
                        statusStyles[row.status] ?? 'bg-slate-400'
                      }`}
                      style={{
                        left: `${(row.start / TRACK_MIN) * 100}%`,
                        width: `${((row.end - row.start) / TRACK_MIN) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-5 flex items-center gap-4 pl-[191px] text-[12.5px] text-slate-500">
            {['9 AM', '11 AM', '1 PM', '3 PM', '5 PM'].map((t) => (
              <span key={t} className="flex-1">
                {t}
              </span>
            ))}
            <span className="w-0 flex-none" />
          </div>

          <div className="mt-4 flex items-center gap-5 text-[13px] text-slate-600">
            {[
              ['bg-slate-400', 'Queued'],
              ['bg-brand-500', 'Running'],
              ['bg-warning', 'Waiting'],
              ['bg-success', 'Completed'],
              ['bg-danger', 'Failed'],
            ].map(([dot, label]) => (
              <span key={label} className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
                {label}
              </span>
            ))}
          </div>
        </Card>

        <Card className="px-6 py-5">
          <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
            Recent activity
          </h2>
          <ul className="space-y-4">
            {(activity ?? []).map((item) => (
              <li key={item.id} className="flex gap-3">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    dotStyles[item.tone]
                  }`}
                />
                <div>
                  <p className="text-[14px] leading-snug text-slate-800">
                    {item.text}
                  </p>
                  <p className="mt-1 text-[12.5px] text-slate-500">{item.time}</p>
                </div>
              </li>
            ))}
          </ul>
          {activity === null ? (
            <p className="text-[13.5px] text-slate-500">Loading activity…</p>
          ) : null}
          {activity && activity.length === 0 ? (
            <p className="text-[13.5px] text-slate-500">
              Nothing recorded yet — create an agent or queue a task and it will
              show up here.
            </p>
          ) : null}
        </Card>
      </div>
    </div>
  )
}
