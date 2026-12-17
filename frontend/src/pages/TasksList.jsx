import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { RotateCw, Search } from 'lucide-react'
import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { fetchTasks, updateTaskStatus } from '../api/data.js'
import { useLive } from '../live/useLive.js'

const filters = ['All', 'Queued', 'Running', 'Waiting for approval', 'Completed', 'Failed']

const matchFilter = {
  All: () => true,
  Queued: (t) => t.status === 'queued',
  Running: (t) => t.status === 'running',
  'Waiting for approval': (t) => t.status === 'waiting',
  Completed: (t) => t.status === 'completed',
  Failed: (t) => t.status === 'failed',
}

const label = {
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting for approval',
  completed: 'Completed',
  failed: 'Failed',
}

const shortDate = (iso) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function TasksList() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [tasks, setTasks] = useState(null) // null = loading
  const [error, setError] = useState('')

  useEffect(() => {
    fetchTasks()
      .then(setTasks)
      .catch((err) => {
        setError(err.message)
        setTasks([])
      })
  }, [])

  // Live: the worker moving a task updates this list without a reload.
  useLive(() => {
    fetchTasks().then(setTasks).catch(() => {})
  })

  const rows = (tasks ?? []).filter(
    (t) =>
      matchFilter[filter](t) &&
      t.prompt.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Tasks']}
        title="Tasks"
        subtitle="Every task you have assigned, with its current state and plan progress."
      />

      <Card className="px-5 py-4">
        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          {filters.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-3.5 py-1.5 text-[13.5px] font-medium ${
                filter === f
                  ? 'bg-brand-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f}
            </button>
          ))}

          <label className="ml-auto flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <Search size={15} className="text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tasks"
              className="w-44 bg-transparent text-[13.5px] text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
          </label>
        </div>

        {error ? (
          <p className="py-8 text-center text-[14px] text-danger">{error}</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100 text-[12.5px] uppercase tracking-wide text-slate-400">
                <th className="pb-3 font-medium">Task</th>
                <th className="pb-3 font-medium">Agent</th>
                <th className="pb-3 font-medium">Created</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((task) => (
                <tr
                  key={task.id}
                  className="cursor-pointer border-b border-slate-50 last:border-0 hover:bg-slate-50/70"
                  onClick={() => navigate(`/tasks/${task.id}`)}
                >
                  <td className="py-3.5 pr-4 text-[14.5px] font-medium text-slate-800">
                    {task.prompt}
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] text-slate-600">
                    {task.agent ?? '—'}
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] text-slate-500">
                    {shortDate(task.created_at)}
                  </td>
                  <td className="py-3.5 pr-4">
                    <Badge tone={task.status === 'queued' ? 'waiting' : task.status} dot>
                      {label[task.status] ?? task.status}
                    </Badge>
                  </td>
                  <td className="py-3.5 text-right">
                    {task.status === 'failed' ? (
                      <button
                        onClick={async (e) => {
                          e.stopPropagation()
                          // Put it back in the queue; the live channel
                          // refreshes this row as soon as the API answers.
                          try {
                            await updateTaskStatus(task.id, 'queued')
                          } catch {
                            /* already refreshed by the live event */
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCw size={13} />
                        Retry
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tasks !== null && !error && rows.length === 0 ? (
          <p className="py-8 text-center text-[14px] text-slate-500">
            No tasks match this filter.
          </p>
        ) : null}
        {tasks === null && !error ? (
          <p className="py-8 text-center text-[14px] text-slate-500">Loading tasks…</p>
        ) : null}
      </Card>
    </div>
  )
}
