import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { Card, PageHeader, Spinner } from '../components/ui.jsx'
import { fetchTask, fetchTaskSteps, formatWhen, updateTaskStatus } from '../api/data.js'
import { derivePlan } from '../data/derive.js'
import { useLive } from '../live/useLive.js'

const statusLabel = {
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting for approval',
  completed: 'Completed',
  failed: 'Failed',
}

const kindLabel = {
  browser: 'Browser agent',
  log: 'Worker',
  result: 'Worker',
  error: 'Worker',
}

/** "14:17"-style clock for the live log column. */
const clock = (iso) => {
  const date = new Date(iso)
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`
}

function StepRow({ step }) {
  const done = step.status === 'done'
  const running = step.status === 'running'
  const waiting = step.status === 'waiting'
  const failed = step.status === 'failed'

  return (
    <li
      className={`flex items-center gap-4 px-5 py-3.5 ${
        running ? 'rounded-lg bg-brand-50/70' : ''
      }`}
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center">
        {done ? (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-success/10">
            <Check size={13} className="text-success" strokeWidth={3} />
          </span>
        ) : running ? (
          <Spinner className="h-[18px] w-[18px]" />
        ) : failed ? (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-danger/10">
            <X size={13} className="text-danger" strokeWidth={3} />
          </span>
        ) : waiting ? (
          <span className="h-[18px] w-[18px] rounded-full border-2 border-warning" />
        ) : (
          <span className="h-[18px] w-[18px] rounded-full border-2 border-slate-300" />
        )}
      </span>

      <div className="min-w-0 flex-1">
        <div
          className={`text-[14.5px] ${
            running ? 'font-semibold text-slate-900' : 'text-slate-800'
          }`}
        >
          {step.n}. {step.title}
        </div>
        <div className="mt-0.5 text-[13px] text-slate-500">{step.agent}</div>
      </div>

      <div className="shrink-0 text-right text-[13.5px]">
        {done ? (
          <span className="font-medium text-success">Done · {step.duration}</span>
        ) : running ? (
          <span className="font-medium text-brand-600">Watch live</span>
        ) : waiting ? (
          <span className="font-medium text-warning">Waiting for approval</span>
        ) : failed ? (
          <span className="font-medium text-danger">Failed</span>
        ) : (
          <span className="text-slate-500">Queued</span>
        )}
      </div>
    </li>
  )
}

export default function TaskDetail() {
  const { taskId } = useParams()
  const [task, setTask] = useState(null)
  const [steps, setSteps] = useState([])

  const loadTask = useCallback(() => {
    fetchTask(taskId)
      .then(setTask)
      .catch(() => setTask(undefined))
  }, [taskId])

  const loadSteps = useCallback(() => {
    fetchTaskSteps(taskId)
      .then(setSteps)
      .catch(() => {})
  }, [taskId])

  useEffect(() => {
    loadTask()
    loadSteps()
  }, [loadTask, loadSteps])

  // Live: new steps are appended as the worker writes them; anything else
  // (status changes, a finished run) refreshes the whole task.
  useLive((envelope) => {
    if (envelope.kind === 'task.step' && envelope.data?.task_id === taskId) {
      setSteps((current) =>
        current.some((step) => step.id === envelope.data.id)
          ? current
          : [...current, envelope.data],
      )
      return
    }
    loadTask()
    loadSteps()
  })

  const title = task?.prompt ?? ''
  const status = task?.status ?? 'queued'

  const stopTask = async () => {
    try {
      await updateTaskStatus(taskId, 'failed')
      loadTask()
    } catch {
      /* the live event will refresh it anyway */
    }
  }

  // A failed task can be requeued: the worker claims queued tasks, so this
  // is a real retry, not a cosmetic one.
  const retryTask = async () => {
    try {
      await updateTaskStatus(taskId, 'queued')
      loadTask()
    } catch {
      /* the live event will refresh it anyway */
    }
  }

  // Still loading, or the task does not exist for this user.
  if (task === null) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-7">
        <Spinner />
      </div>
    )
  }
  if (task === undefined) {
    return (
      <div className="px-8 py-7">
        <Card className="px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-slate-800">Task not found</p>
          <p className="mt-1.5 text-[14px] text-slate-500">
            It may have been deleted, or it belongs to another account.
          </p>
        </Card>
      </div>
    )
  }

  // Execution plan: the worker's own narration, step status derived from the
  // task's status and each step's kind.
  const plan = derivePlan(steps, task).map((step) => ({
    ...step,
    agent: kindLabel[step.kind] ?? 'Worker',
  }))

  const entries = steps.slice(-7).map((step) => ({
    time: clock(step.created_at),
    text: step.message,
  }))

  const barWidth =
    status === 'completed' || status === 'failed'
      ? 100
      : status === 'waiting'
        ? 75
        : status === 'running'
          ? 55
          : 8

  const statusNote =
    status === 'queued'
      ? 'Waiting for a browser worker to pick it up'
      : status === 'running'
        ? 'Browser agent is working through the steps below'
        : status === 'failed'
          ? 'Stopped — retry when the worker is available'
          : status === 'waiting'
            ? 'Waiting for your approval'
            : 'All steps finished'

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Tasks', title]}
        title={title}
        subtitle={task.prompt}
        actions={
          <>
            <span className="flex items-center gap-2 rounded-full bg-brand-50 px-3.5 py-2 text-[13.5px] font-medium text-brand-700">
              <span className="h-2 w-2 rounded-full bg-brand-500" />
              {statusLabel[status] || 'Running'}
            </span>
            {status === 'running' || status === 'waiting' ? (
              <button
                onClick={stopTask}
                className="rounded-lg border border-danger/30 bg-white px-4 py-2.5 text-[14px] font-medium text-danger shadow-sm hover:bg-red-50"
              >
                Stop task
              </button>
            ) : status === 'failed' ? (
              <button
                onClick={retryTask}
                className="rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
              >
                Retry task
              </button>
            ) : null}
          </>
        }
      />

      {/* Progress */}
      <Card className="mb-6 px-6 py-4">
        <div className="flex items-center justify-between">
          <span className="text-[14.5px] font-semibold text-slate-900">
            {steps.length} step{steps.length === 1 ? '' : 's'} recorded
          </span>
          <span className="text-[14px] text-slate-600">{statusNote}</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-2 rounded-full bg-brand-600 transition-all duration-1000"
            style={{ width: `${barWidth}%` }}
          />
        </div>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        {/* Execution plan */}
        <Card className="px-2 py-5">
          <h2 className="mb-2 px-4 text-[16px] font-semibold text-slate-900">
            Execution plan
          </h2>
          {plan.length === 0 ? (
            <p className="px-4 py-6 text-[14px] text-slate-500">
              No steps yet — the worker writes them here as it works, and they
              appear without reloading this page.
            </p>
          ) : (
            <ul>
              {plan.map((step) => (
                <StepRow key={step.n} step={step} />
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          {/* The worker's answer, once there is one */}
          {task.result ? (
            <Card className="px-6 py-5">
              <h2 className="mb-3 text-[15.5px] font-semibold text-slate-900">
                Result
              </h2>
              <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-700">
                {task.result}
              </p>
            </Card>
          ) : null}

          {/* Live log */}
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Live log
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
          </Card>

          {/* Task details */}
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Task details
            </h2>
            <dl className="space-y-3.5 text-[14px]">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Started</dt>
                <dd className="text-right text-slate-800">
                  {formatWhen(task.created_at)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Agent</dt>
                <dd className="text-right text-slate-800">
                  {task.agent ?? 'No agent assigned'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Status</dt>
                <dd className="text-right text-slate-800">
                  {statusLabel[status] ?? status}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Output</dt>
                <dd className="text-right text-slate-800">
                  {task.result ? 'Result recorded' : 'Pending'}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-[13px] text-slate-500">
              {steps.length ? (
                <>
                  {steps.length} step{steps.length === 1 ? '' : 's'} recorded,
                  last at {clock(steps[steps.length - 1].created_at)}.
                </>
              ) : (
                'Waiting for the worker to claim this task.'
              )}
            </p>
          </Card>
        </div>
      </div>
    </div>
  )
}
