import { useNavigate } from 'react-router-dom'
import { Pencil, Trash2, Plus } from 'lucide-react'
import { Card, PageHeader, Badge } from '../components/ui.jsx'
import { agentList } from '../data/mock.js'

export default function Agents() {
  const navigate = useNavigate()

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['AI Agents', 'My Agents']}
        title="My Agents"
        subtitle="Agents you have configured, with the tools they are allowed to use."
        actions={
          <button
            onClick={() => navigate('/agents/new')}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus size={16} />
            New agent
          </button>
        }
      />

      <div className="grid grid-cols-3 gap-5">
        {agentList.map((agent) => (
          <Card key={agent.id} className="flex flex-col px-5 py-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-[15px] font-semibold text-brand-700">
                  {agent.name[0]}
                </span>
                <div>
                  <div className="text-[15px] font-semibold text-slate-900">
                    {agent.name}
                  </div>
                  <div className="text-[13px] text-slate-500">
                    {agent.role} · {agent.provider}
                  </div>
                </div>
              </div>
              <Badge tone={agent.status} dot>
                {agent.status === 'working'
                  ? 'Working'
                  : agent.status === 'paused'
                    ? 'Paused'
                    : 'Idle'}
              </Badge>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {agent.tools.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-[12.5px] text-slate-700"
                >
                  {t}
                </span>
              ))}
            </div>

            <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-[13.5px]">
              <div className="flex justify-between">
                <dt className="text-slate-500">Tasks run</dt>
                <dd className="text-slate-800">{agent.tasksRun}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Step limit</dt>
                <dd className="text-slate-800">{agent.stepLimit}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Last active</dt>
                <dd className="text-slate-800">{agent.lastActive}</dd>
              </div>
            </dl>

            <div className="mt-4 flex gap-2">
              <button
                onClick={() => navigate('/agents/new')}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil size={14} />
                Edit
              </button>
              <button className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] font-medium text-slate-600 hover:bg-red-50 hover:text-danger">
                <Trash2 size={14} />
                Delete
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
