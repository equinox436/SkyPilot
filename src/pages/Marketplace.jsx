import { useState } from 'react'
import { PageHeader, Card } from '../components/ui.jsx'
import { marketplace } from '../data/mock.js'

export default function Marketplace() {
  const [installed, setInstalled] = useState({})

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['AI Agents', 'Agent Marketplace']}
        title="Agent Marketplace"
        subtitle="Start from a template, then change the role, instructions and tools."
      />

      <div className="grid grid-cols-3 gap-5">
        {marketplace.map((item) => {
          const isInstalled = installed[item.id]
          return (
            <Card key={item.id} className="flex flex-col px-5 py-5">
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-[15px] font-semibold text-brand-700">
                  {item.name[0]}
                </span>
                <span className="text-[12.5px] text-slate-500">{item.uses}</span>
              </div>

              <h3 className="mt-3.5 text-[15.5px] font-semibold text-slate-900">
                {item.name}
              </h3>
              <div className="text-[13px] text-slate-500">{item.role}</div>
              <p className="mt-2.5 flex-1 text-[13.5px] leading-snug text-slate-600">
                {item.desc}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {item.tools.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-[12.5px] text-slate-700"
                  >
                    {t}
                  </span>
                ))}
              </div>

              <button
                onClick={() => setInstalled((p) => ({ ...p, [item.id]: !p[item.id] }))}
                className={`mt-4 rounded-lg px-4 py-2.5 text-[14px] font-semibold shadow-sm ${
                  isInstalled
                    ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    : 'bg-brand-600 text-white hover:bg-brand-700'
                }`}
              >
                {isInstalled ? 'Installed' : 'Add to My Agents'}
              </button>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
