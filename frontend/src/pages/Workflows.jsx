import { useState } from 'react'
import { Play, Plus, Clock } from 'lucide-react'
import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { workflows } from '../data/mock.js'

export default function Workflows() {
  const [ran, setRan] = useState({})

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Workflows']}
        title="Workflows"
        subtitle="Saved plans you can re-run without writing the instruction again."
        actions={
          <button className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700">
            <Plus size={16} />
            Save current task as workflow
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-5">
        {workflows.map((wf) => (
          <Card key={wf.id} className="px-6 py-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-[15.5px] font-semibold text-slate-900">
                  {wf.name}
                </h3>
                <div className="mt-1 text-[13.5px] text-slate-500">
                  {wf.agent} · {wf.steps} steps
                </div>
              </div>
              <Badge tone={ran[wf.id] ? 'running' : 'idle'}>
                {ran[wf.id] ? 'Running now' : 'Saved'}
              </Badge>
            </div>

            <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-4 text-[13.5px] text-slate-600">
              <span className="flex items-center gap-2">
                <Clock size={14} className="text-slate-400" />
                {wf.schedule}
              </span>
              <span className="text-slate-400">·</span>
              <span>Last run {wf.lastRun}</span>
            </div>

            <button
              onClick={() => setRan((p) => ({ ...p, [wf.id]: true }))}
              disabled={ran[wf.id]}
              className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Play size={14} />
              {ran[wf.id] ? 'Workflow running…' : 'Run workflow'}
            </button>
          </Card>
        ))}
      </div>
    </div>
  )
}
