import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock, Play, Plus, Trash2 } from 'lucide-react'
import { PageHeader, Card, Badge, Modal } from '../components/ui.jsx'
import {
  createWorkflow,
  deleteWorkflow,
  fetchTaskSteps,
  fetchTasks,
  fetchWorkflows,
  runWorkflow,
  timeAgo,
} from '../api/data.js'
import { useLive } from '../live/useLive.js'

// The schedules the backend will actually fire (routes/workflows.rs).
const schedules = ['Manual only', 'Every Monday, 08:00', 'Weekdays, 09:30', 'Every 6 hours']

/** Mirrors the worker's view of a queued task onto the card that ran it. */
function trackTask(runs, task) {
  let changed = false
  const next = { ...runs }
  for (const [id, run] of Object.entries(runs)) {
    if (run.taskId === task.id && task.status && task.status !== run.status) {
      next[id] = { ...run, status: task.status }
      changed = true
    }
  }
  return changed ? next : runs
}

export default function Workflows() {
  const navigate = useNavigate()
  const [workflows, setWorkflows] = useState(null) // null = loading
  const [error, setError] = useState('')
  // workflow id -> { taskId, status } for runs started from this page.
  const [runs, setRuns] = useState({})

  // "Save current task as workflow" dialog.
  const [open, setOpen] = useState(false)
  const [tasks, setTasks] = useState(null) // null = loading the task list
  const [taskId, setTaskId] = useState('')
  const [name, setName] = useState('')
  const [schedule, setSchedule] = useState(schedules[0])
  const [plan, setPlan] = useState([]) // steps recorded by the chosen task
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  async function load() {
    setError('')
    try {
      setWorkflows(await fetchWorkflows())
    } catch (err) {
      setError(err.message)
      setWorkflows([])
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Live: a run (yours or a scheduled one) refreshes the grid, and the
  // worker's progress moves the badge on the card that queued the task.
  useLive((envelope) => {
    load()
    if (envelope.kind?.startsWith('task.') && envelope.data?.id) {
      setRuns((current) => trackTask(current, envelope.data))
    }
  })

  async function onRun(workflow) {
    try {
      const task = await runWorkflow(workflow.id)
      setRuns((current) => ({
        ...current,
        [workflow.id]: { taskId: task.id, status: task.status },
      }))
      setWorkflows((list) =>
        (list ?? []).map((wf) =>
          wf.id === workflow.id ? { ...wf, last_run_at: new Date().toISOString() } : wf,
        ),
      )
    } catch (err) {
      setError(err.message)
    }
  }

  async function onRemove(workflow) {
    const question = `Delete "${workflow.name}"? The tasks it already ran stay.`
    if (!window.confirm(question)) return
    try {
      await deleteWorkflow(workflow.id)
      setWorkflows((list) => (list ?? []).filter((wf) => wf.id !== workflow.id))
      setRuns((current) => {
        const next = { ...current }
        delete next[workflow.id]
        return next
      })
    } catch (err) {
      setError(err.message)
    }
  }

  async function openDialog() {
    setFormError('')
    setPlan([])
    setOpen(true)
    if (tasks !== null) return
    try {
      const list = await fetchTasks()
      setTasks(list)
      if (list[0]) {
        setTaskId(list[0].id)
        setName(list[0].prompt.slice(0, 80))
      }
    } catch (err) {
      setFormError(err.message)
      setTasks([])
    }
  }

  // Copy the plan the chosen task already recorded, so the card counts steps
  // that really happened instead of a number we made up.
  useEffect(() => {
    if (!open || !taskId) {
      setPlan([])
      return
    }
    let cancelled = false
    fetchTaskSteps(taskId)
      .then((steps) => {
        if (!cancelled) setPlan(steps.map((step) => step.message))
      })
      .catch(() => {
        if (!cancelled) setPlan([])
      })
    return () => {
      cancelled = true
    }
  }, [open, taskId])

  async function save(event) {
    event.preventDefault()
    const task = (tasks ?? []).find((t) => t.id === taskId)
    if (!task) {
      setFormError('Pick a task to save as a workflow.')
      return
    }
    if (!name.trim()) {
      setFormError('Give the workflow a name.')
      return
    }

    setSaving(true)
    setFormError('')
    try {
      await createWorkflow({
        name: name.trim(),
        prompt: task.prompt,
        agent_id: task.agent_id ?? null,
        schedule,
        steps: plan.length ? plan : undefined,
      })
      setOpen(false)
      await load()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const loading = workflows === null
  const empty = !loading && workflows.length === 0 && !error

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Workflows']}
        title="Workflows"
        subtitle="Saved plans you can re-run without writing the instruction again."
        actions={
          <button
            onClick={openDialog}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus size={16} />
            Save current task as workflow
          </button>
        }
      />

      {error ? (
        <Card className="mb-5 px-5 py-4">
          <p className="text-[14px] text-danger">{error}</p>
        </Card>
      ) : null}

      {loading ? (
        <Card className="px-5 py-6">
          <p className="text-[14px] text-slate-500">Loading workflows…</p>
        </Card>
      ) : null}

      {empty ? (
        <Card className="px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-slate-800">No workflows yet</p>
          <p className="mx-auto mt-1.5 max-w-md text-[14px] text-slate-500">
            Save a task you have already run and its plan comes with it — the
            next run is one click, or hand it to a schedule.
          </p>
          <button
            onClick={openDialog}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus size={16} />
            Save current task as workflow
          </button>
        </Card>
      ) : null}

      {workflows && workflows.length > 0 ? (
        <div className="grid grid-cols-2 gap-5">
          {workflows.map((wf) => {
            const run = runs[wf.id]
            const status = run?.status
            const running = status === 'queued' || status === 'running'
            const steps = wf.steps ?? []

            return (
              <Card key={wf.id} className="flex flex-col px-6 py-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-[15.5px] font-semibold text-slate-900">{wf.name}</h3>
                    <div className="mt-1 text-[13.5px] text-slate-500">
                      {wf.agent ?? 'Any agent'} · {steps.length} step
                      {steps.length === 1 ? '' : 's'}
                    </div>
                  </div>
                  <Badge tone={status === 'running' ? 'running' : running ? 'waiting' : 'idle'}>
                    {status === 'running' ? 'Running now' : running ? 'Queued' : 'Saved'}
                  </Badge>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-4 text-[13.5px] text-slate-600">
                  <span className="flex items-center gap-2">
                    <Clock size={14} className="text-slate-400" />
                    {wf.schedule}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>Last run {timeAgo(wf.last_run_at)}</span>
                </div>

                <div className="mt-4 flex flex-1 items-center gap-3">
                  <button
                    onClick={() => onRun(wf)}
                    disabled={running}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Play size={14} />
                    {running ? 'Workflow running…' : 'Run workflow'}
                  </button>

                  {run ? (
                    <button
                      onClick={() => navigate(`/tasks/${run.taskId}`)}
                      className="text-[13.5px] font-medium text-brand-600 hover:text-brand-700"
                    >
                      View task
                    </button>
                  ) : null}

                  <button
                    onClick={() => onRemove(wf)}
                    title={`Delete ${wf.name}`}
                    aria-label={`Delete ${wf.name}`}
                    className="ml-auto rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-danger"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </Card>
            )
          })}
        </div>
      ) : null}

      {open ? (
        <Modal
          title="Save current task as workflow"
          subtitle="Its instruction and the plan it already ran come along."
          onClose={() => setOpen(false)}
          footer={
            <>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={save}
                disabled={saving}
                className="rounded-lg bg-brand-600 px-4 py-2 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save workflow'}
              </button>
            </>
          }
        >
          {tasks === null ? (
            <p className="text-[14px] text-slate-500">Loading your tasks…</p>
          ) : null}

          {tasks !== null && tasks.length === 0 ? (
            <p className="text-[14px] text-slate-500">
              You have no tasks yet — run one first, then save it here.
            </p>
          ) : null}

          {tasks !== null && tasks.length > 0 ? (
            <form onSubmit={save} className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-slate-600">
                  Task to re-run
                </span>
                <select
                  value={taskId}
                  onChange={(e) => setTaskId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-800 focus:border-brand-500 focus:outline-none"
                >
                  {tasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.prompt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-slate-600">
                  Workflow name
                </span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  placeholder="Weekly competitive scan"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-[14.5px] text-slate-700 placeholder:text-slate-500 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-slate-600">
                  Schedule
                </span>
                <select
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-800 focus:border-brand-500 focus:outline-none"
                >
                  {schedules.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <p className="rounded-lg bg-slate-50 px-3.5 py-3 text-[13px] leading-relaxed text-slate-500">
                {plan.length
                  ? `The plan comes from that task: ${plan.length} step${
                      plan.length === 1 ? '' : 's'
                    } copied.`
                  : 'That task has no recorded steps yet, so only the instruction is saved.'}
                {schedule === 'Manual only'
                  ? ' It runs only when you click Run.'
                  : ' On that schedule the backend queues it for you.'}
              </p>

              {formError ? <p className="text-[13px] text-danger">{formError}</p> : null}
            </form>
          ) : null}
        </Modal>
      ) : null}
    </div>
  )
}
