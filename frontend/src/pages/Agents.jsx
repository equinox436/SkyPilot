import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Pencil, Trash2, Plus } from 'lucide-react'
import { Card, PageHeader, Badge } from '../components/ui.jsx'
import { deleteAgent, fetchAgents, TOOL_LABELS } from '../api/data.js'
import { useLive } from '../live/useLive.js'

export default function Agents() {
  const navigate = useNavigate()
  const [agents, setAgents] = useState(null) // null = loading
  const [error, setError] = useState('')

  async function load() {
    try {
      setAgents(await fetchAgents())
    } catch (err) {
      setError(err.message)
      setAgents([])
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Live: installing, editing or deleting an agent refreshes the grid.
  useLive(() => {
    load()
  })

  async function remove(agent) {
    if (!window.confirm(`Delete "${agent.name}"? Its tasks stay, but lose their agent.`)) {
      return
    }
    try {
      await deleteAgent(agent.id)
      setAgents((list) => (list ?? []).filter((a) => a.id !== agent.id))
    } catch (err) {
      setError(err.message)
    }
  }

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

      {error ? (
        <Card className="px-5 py-6">
          <p className="text-[14px] text-danger">{error}</p>
        </Card>
      ) : null}

      {agents === null && !error ? (
        <Card className="px-5 py-6">
          <p className="text-[14px] text-slate-500">Loading agents…</p>
        </Card>
      ) : null}

      {agents && agents.length === 0 && !error ? (
        <Card className="px-5 py-10 text-center">
          <p className="text-[15px] font-medium text-slate-800">No agents yet</p>
          <p className="mx-auto mt-1.5 max-w-md text-[14px] text-slate-500">
            Create your first agent — name it, pick its role and grant only the
            tools it needs.
          </p>
          <button
            onClick={() => navigate('/agents/new')}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus size={16} />
            Create agent
          </button>
        </Card>
      ) : null}

      <div className="grid grid-cols-3 gap-5">
        {(agents ?? []).map((agent) => (
          <Card key={agent.id} className="flex flex-col px-5 py-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-[15px] font-semibold uppercase text-brand-700">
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
              <Badge tone="idle" dot>
                Idle
              </Badge>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {agent.tools.length ? (
                agent.tools.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-[12.5px] text-slate-700"
                  >
                    {TOOL_LABELS[t] ?? t}
                  </span>
                ))
              ) : (
                <span className="text-[13px] text-slate-400">No tools granted</span>
              )}
            </div>

            <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-[13.5px]">
              <div className="flex justify-between">
                <dt className="text-slate-500">Step limit</dt>
                <dd className="text-slate-800">{agent.step_limit}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Created</dt>
                <dd className="text-slate-800">
                  {new Date(agent.created_at).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  })}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex gap-2">
              <button
                onClick={() => navigate('/agents/new', { state: { agent } })}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil size={14} />
                Edit
              </button>
              <button
                onClick={() => remove(agent)}
                className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[13.5px] font-medium text-slate-600 hover:bg-red-50 hover:text-danger"
              >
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
