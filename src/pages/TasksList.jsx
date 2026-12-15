import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { RotateCw, Search } from 'lucide-react'
import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { taskList } from '../data/mock.js'

const filters = ['All', 'Running', 'Waiting for approval', 'Completed', 'Failed']

const matchFilter = {
  All: () => true,
  Running: (t) => t.status === 'running',
  'Waiting for approval': (t) => t.status === 'waiting',
  Completed: (t) => t.status === 'completed',
  Failed: (t) => t.status === 'failed',
}

const label = {
  running: 'Running',
  waiting: 'Waiting for approval',
  completed: 'Completed',
  failed: 'Failed',
}

export default function TasksList() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState('All')
  const [query, setQuery] = useState('')

  const rows = taskList.filter(
    (t) =>
      matchFilter[filter](t) &&
      t.title.toLowerCase().includes(query.trim().toLowerCase()),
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

        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-slate-100 text-[12.5px] uppercase tracking-wide text-slate-400">
              <th className="pb-3 font-medium">Task</th>
              <th className="pb-3 font-medium">Agent</th>
              <th className="pb-3 font-medium">Plan</th>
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
                  {task.title}
                </td>
                <td className="py-3.5 pr-4 text-[14px] text-slate-600">
                  {task.agent}
                </td>
                <td className="py-3.5 pr-4 text-[14px] tabular-nums text-slate-600">
                  {task.steps}
                </td>
                <td className="py-3.5 pr-4 text-[14px] text-slate-500">
                  {task.created}
                </td>
                <td className="py-3.5 pr-4">
                  <Badge tone={task.status} dot>
                    {label[task.status]}
                  </Badge>
                </td>
                <td className="py-3.5 text-right">
                  {task.status === 'failed' ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        navigate(`/tasks/${task.id}`)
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

        {rows.length === 0 ? (
          <p className="py-8 text-center text-[14px] text-slate-500">
            No tasks match this filter.
          </p>
        ) : null}
      </Card>
    </div>
  )
}
