import { useState } from 'react'
import { Brain, Trash2 } from 'lucide-react'
import { PageHeader, Card } from '../components/ui.jsx'
import { memoryEntries, agentList } from '../data/mock.js'

export default function Memory() {
  const [entries, setEntries] = useState(memoryEntries)
  const [agentFilter, setAgentFilter] = useState('All agents')

  const shown = entries.filter(
    (e) => agentFilter === 'All agents' || e.agent === agentFilter,
  )

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Memory']}
        title="Memory"
        subtitle="What your agents remember between tasks. Memory is retrieved into prompts automatically."
      />

      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        {['All agents', ...agentList.map((a) => a.name)].map((name) => (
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
                  {entry.agent}
                </span>
                <span className="text-[13px] text-slate-500">{entry.date}</span>
              </div>
              <p className="mt-1.5 text-[14.5px] leading-snug text-slate-700">
                {entry.content}
              </p>
            </div>
            <button
              onClick={() => setEntries((list) => list.filter((e) => e.id !== entry.id))}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-red-50 hover:text-danger"
              title="Forget this memory"
            >
              <Trash2 size={15} />
            </button>
          </Card>
        ))}

        {shown.length === 0 ? (
          <Card className="px-6 py-10 text-center text-[14px] text-slate-500">
            No stored memory for this agent yet.
          </Card>
        ) : null}
      </div>
    </div>
  )
}
