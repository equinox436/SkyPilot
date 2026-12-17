import { useEffect, useState } from 'react'
import { Brain, Plus, Trash2 } from 'lucide-react'
import { PageHeader, Card } from '../components/ui.jsx'
import { createMemory, deleteMemory, fetchAgents, fetchMemory, formatWhen } from '../api/data.js'
import { useLive } from '../live/useLive.js'

export default function Memory() {
  const [entries, setEntries] = useState(null) // null = loading
  const [agents, setAgents] = useState([])
  const [agentFilter, setAgentFilter] = useState('All agents')
  const [draft, setDraft] = useState('')
  const [draftAgent, setDraftAgent] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    try {
      setEntries(await fetchMemory())
    } catch (err) {
      setError(err.message)
      setEntries([])
    }
  }

  useEffect(() => {
    load()
    fetchAgents()
      .then((list) => {
        setAgents(list)
        setDraftAgent(list[0]?.id ?? '')
      })
      .catch(() => setAgents([]))
  }, [])

  // Live: another surface storing a memory updates this list too.
  useLive(() => {
    load()
  })

  async function store(e) {
    e.preventDefault()
    if (!draft.trim()) return
    setBusy(true)
    setError('')
    try {
      const created = await createMemory(draft, draftAgent || null)
      setEntries((list) => [created, ...(list ?? [])])
      setDraft('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function forget(entry) {
    const previous = entries
    setEntries((list) => (list ?? []).filter((e) => e.id !== entry.id))
    try {
      await deleteMemory(entry.id)
    } catch (err) {
      setError(err.message)
      setEntries(previous)
    }
  }

  const shown = (entries ?? []).filter(
    (e) => agentFilter === 'All agents' || e.agent === agentFilter,
  )

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Memory']}
        title="Memory"
        subtitle="What your agents remember between tasks. Memory is retrieved into prompts automatically."
      />

      {/* Store a new note */}
      <Card className="mb-5 px-6 py-5">
        <form onSubmit={store} className="flex flex-wrap items-center gap-3">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={2000}
            placeholder="Add a note your agents should keep, e.g. always cite version numbers."
            className="min-w-[280px] flex-1 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-[14.5px] text-slate-700 placeholder:text-slate-500 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
          <select
            value={draftAgent}
            onChange={(e) => setDraftAgent(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-800 focus:border-brand-500 focus:outline-none"
          >
            <option value="">All agents</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
          >
            <Plus size={15} />
            Store memory
          </button>
        </form>
        {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      </Card>

      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        {['All agents', ...agents.map((a) => a.name)].map((name) => (
          <button
            key={name}
            onClick={() => setAgentFilter(name)}
            className={`rounded-full px-3.5 py-1.5 text-[13.5px] font-medium ${
              agentFilter === name
                ? 'bg-brand-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {shown.map((entry) => (
          <Card key={entry.id} className="flex items-start gap-4 px-6 py-5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <Brain size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <span className="text-[14.5px] font-semibold text-slate-900">
                  {entry.agent ?? 'All agents'}
                </span>
                <span className="text-[13px] text-slate-500">
                  {formatWhen(entry.created_at)}
                </span>
              </div>
              <p className="mt-1.5 text-[14.5px] leading-snug text-slate-700">
                {entry.content}
              </p>
            </div>
            <button
              onClick={() => forget(entry)}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-red-50 hover:text-danger"
              title="Forget this memory"
            >
              <Trash2 size={15} />
            </button>
          </Card>
        ))}

        {entries === null ? (
          <Card className="px-6 py-10 text-center text-[14px] text-slate-500">
            Loading memory…
          </Card>
        ) : null}
        {entries && shown.length === 0 ? (
          <Card className="px-6 py-10 text-center text-[14px] text-slate-500">
            No stored memory for this agent yet.
          </Card>
        ) : null}
      </div>
    </div>
  )
}
