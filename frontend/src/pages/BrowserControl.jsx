import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { Card, PageHeader, Spinner } from '../components/ui.jsx'
import {
  fetchAgents,
  fetchTaskSteps,
  fetchTasks,
  fetchWorkerStatus,
  updateTaskStatus,
} from '../api/data.js'
import { useLive } from '../live/useLive.js'

/** "14:17"-style clock for log rows. */
const clock = (iso) => {
  const date = new Date(iso)
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

const URL_RE = /https?:\/\/[^\s)"']+/

export default function BrowserControl() {
  const [tasks, setTasks] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [steps, setSteps] = useState([])
  const [worker, setWorker] = useState(null)
  const [agents, setAgents] = useState([])
  const [decision, setDecision] = useState(null) // null | 'approved' | 'denied'
  const [decisionAt, setDecisionAt] = useState(null)
  const [approvalError, setApprovalError] = useState('')

  const load = useCallback(async () => {
    try {
      const [list, status] = await Promise.all([
        fetchTasks(),
        fetchWorkerStatus().catch(() => ({ online: false })),
      ])
      setTasks(list)
      setWorker(status)
      setLoaded(true)
      setError('')
      // The task on screen: something running, else waiting, else the newest.
      const watch =
        list.find((t) => t.status === 'running') ??
        list.find((t) => t.status === 'waiting') ??
        list[0]
      setSteps(watch ? await fetchTaskSteps(watch.id).catch(() => []) : [])
    } catch (err) {
      setError(err?.message || 'Could not reach the backend')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    fetchAgents()
      .then(setAgents)
      .catch(() => {})
  }, [])

  // Live: a new step or a status change refreshes what this screen shows.
  useLive(() => {
    load()
  })

  const watch =
    tasks.find((t) => t.status === 'running') ??
    tasks.find((t) => t.status === 'waiting') ??
    tasks[0]
  const approvalTask = tasks.find((t) => t.status === 'waiting') ?? null
  const browserSteps = steps.filter((step) => step.kind === 'browser')
  const lastBrowser = browserSteps[browserSteps.length - 1]
  const withUrl = [...browserSteps].reverse().find((step) => URL_RE.test(step.message))
  const address = withUrl
    ? withUrl.message.match(URL_RE)[0]
    : lastBrowser
      ? lastBrowser.message
      : 'Waiting for the browser worker…'
  const stepAgent = agents.find((agent) => agent.id === watch?.agent_id)

  const entries = steps.slice(-7).map((step) => ({
    time: clock(step.created_at),
    text: step.message,
  }))

  async function decide(approve) {
    if (!approvalTask) return
    setApprovalError('')
    try {
      // The backend writes the audit row with the status change itself.
      await updateTaskStatus(approvalTask.id, approve ? 'queued' : 'failed')
      setDecision(approve ? 'approved' : 'denied')
      setDecisionAt(new Date().toISOString())
      load()
    } catch (err) {
      setApprovalError(err?.message || 'Could not save that decision')
    }
  }

  if (!loaded && !error) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-7">
        <Spinner />
      </div>
    )
  }

  if (!loaded && error) {
    return (
      <div className="px-8 py-7">
        <Card className="px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-slate-800">
            Browser control is unavailable
          </p>
          <p className="mt-1.5 text-[14px] text-slate-500">{error}</p>
          <button
            onClick={() => {
              setError('')
              load()
            }}
            className="mt-4 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            Try again
          </button>
        </Card>
      </div>
    )
  }

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Computer Agent', 'Browser Control']}
        title="Browser Control"
        subtitle="Watch the Browser Agent work in a separate, isolated browser profile."
        actions={
          <span
            className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-[13.5px] font-medium ${
              worker?.online ? 'bg-success/10 text-success' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                worker?.online ? 'bg-success' : 'bg-slate-400'
              }`}
            />
            {worker === null
              ? 'Checking worker…'
              : worker.online
                ? 'Worker online'
                : 'Worker offline'}
          </span>
        }
      />

      {error ? (
        <p className="mb-5 rounded-lg bg-amber-50 px-4 py-3 text-[13.5px] text-amber-800">
          {error} — showing the last data that loaded.
        </p>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        {/* Live view */}
        <Card className="px-6 py-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold text-slate-900">
              Live view
            </h2>
            <span className="text-[13px] text-slate-500">
              {watch
                ? `Task: ${clip(watch.prompt, 46)} · ${steps.length} step${steps.length === 1 ? '' : 's'}`
                : 'No task yet'}
            </span>
          </div>

          {/* Browser chrome */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
              <span className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              </span>
              <span className="flex-1 truncate rounded-md bg-slate-100 px-3 py-1.5 text-center text-[13px] text-slate-600">
                {address}
              </span>
            </div>

            <div className="px-6 py-5">
              <p className="mb-4 text-[13.5px] text-slate-500">
                {browserSteps.length
                  ? `${browserSteps.length} browser action${browserSteps.length === 1 ? '' : 's'} recorded`
                  : 'No browser actions yet'}
              </p>

              <div className="space-y-3">
                {browserSteps.length === 0 ? (
                  <p className="text-[13.5px] text-slate-500">
                    Nothing opened yet — the worker narrates every page here as
                    it works, and the cards appear without reloading.
                  </p>
                ) : (
                  browserSteps.map((step, i) => {
                    const reading =
                      i === browserSteps.length - 1 && watch?.status === 'running'
                    return (
                      <div
                        key={step.id}
                        className={`relative rounded-lg border px-4 py-3.5 ${
                          reading
                            ? 'border-brand-500 bg-brand-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        {reading ? (
                          <span className="absolute -top-3 right-3 flex items-center gap-1.5 rounded-md bg-brand-600 px-2.5 py-1 text-[12px] font-medium text-white">
                            <Spinner className="h-3 w-3 border-white/70" />
                            Agent reading
                          </span>
                        ) : null}
                        <div className="text-[14.5px] font-semibold text-brand-700">
                          {step.message}
                        </div>
                        <div className="mt-1 text-[13.5px] text-slate-600">
                          {clock(step.created_at)} · step {step.seq}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>

              <div className="mt-5 flex items-start gap-3 rounded-lg bg-slate-100 px-4 py-3 text-[13.5px]">
                <span className="font-medium text-slate-600">Instruction</span>
                <span className="text-slate-700">
                  {watch
                    ? watch.prompt
                    : 'No instruction yet — queue a task and the worker follows it here.'}
                </span>
              </div>
            </div>
          </div>
        </Card>

        <div className="space-y-6">
          {/* Approval */}
          {approvalTask ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
              <div className="mb-2 flex items-center gap-2 text-[14.5px] font-semibold text-warning">
                <AlertTriangle size={16} />
                Approval needed
              </div>
              <p className="text-[13.5px] leading-snug text-slate-700">
                This task is waiting for your approval:{' '}
                {clip(approvalTask.prompt, 150)}
              </p>
              {approvalError ? (
                <p className="mt-2 text-[13px] font-medium text-danger">
                  {approvalError}
                </p>
              ) : null}
              <div className="mt-4 flex gap-3">
                <button
                  onClick={() => decide(true)}
                  className="rounded-lg bg-brand-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
                >
                  Approve
                </button>
                <button
                  onClick={() => decide(false)}
                  className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  Deny
                </button>
              </div>
            </div>
          ) : decision ? (
            <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
              <div className="text-[14.5px] font-semibold text-slate-900">
                {decision === 'approved'
                  ? 'Approved — the worker continues'
                  : 'Denied — the task is stopped'}
              </div>
              <p className="mt-1.5 text-[13.5px] text-slate-500">
                Decided by you at {clock(decisionAt)} — the change is in the
                activity history.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
              <div className="text-[14.5px] font-semibold text-slate-900">
                Nothing waiting for approval
              </div>
              <p className="mt-1.5 text-[13.5px] text-slate-500">
                When a task needs your say-so, it appears here first.
              </p>
            </div>
          )}

          {/* Action log */}
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Action log
            </h2>
            {entries.length === 0 ? (
              <p className="text-[13.5px] text-slate-500">
                Nothing logged yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {entries.map((entry, i) => (
                  <li key={`${entry.time}-${i}`} className="flex gap-4 text-[13.5px]">
                    <span
                      className={`w-10 shrink-0 tabular-nums ${
                        i === entries.length - 1
                          ? 'font-semibold text-brand-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {entry.time}
                    </span>
                    <span className="text-slate-700">{entry.text}</span>
                  </li>
                ))}
              </ul>
            )}
            {watch ? (
              <Link
                to={`/tasks/${watch.id}`}
                className="mt-4 inline-block text-[13.5px] font-medium text-brand-600 hover:underline"
              >
                Open full task history
              </Link>
            ) : null}
          </Card>

          {/* Safety */}
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Safety
            </h2>
            <dl className="space-y-3.5 text-[14px]">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Browser profile</dt>
                <dd className="text-right text-slate-800">
                  Isolated, no saved logins
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Page text</dt>
                <dd className="text-right text-slate-800">
                  Treated as data only
                </dd>
              </div>
              {stepAgent ? (
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-slate-500">Step limit</dt>
                  <dd className="text-right text-slate-800">
                    {steps.length} of {stepAgent.step_limit} used
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>
        </div>
      </div>
    </div>
  )
}
