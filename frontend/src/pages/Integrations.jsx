import { useState } from 'react'
import { Plug, Check } from 'lucide-react'
import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { integrations as initial } from '../data/mock.js'

export default function Integrations() {
  const [items, setItems] = useState(initial)

  function toggle(id) {
    setItems((list) =>
      list.map((i) =>
        i.id === id
          ? {
              ...i,
              connected: !i.connected,
              account: i.connected ? null : 'sid@example.com',
            }
          : i,
      ),
    )
  }

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Integrations']}
        title="Integrations"
        subtitle="Services your agents may read from or write to. Credentials are stored encrypted, never in plain text."
      />

      <div className="grid grid-cols-3 gap-5">
        {items.map((item) => (
          <Card key={item.id} className="flex flex-col px-5 py-5">
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <Plug size={17} />
              </span>
              <Badge tone={item.connected ? 'completed' : 'idle'} dot>
                {item.connected ? 'Connected' : 'Not connected'}
              </Badge>
            </div>

            <h3 className="mt-3.5 text-[15.5px] font-semibold text-slate-900">
              {item.name}
            </h3>
            <p className="mt-1.5 flex-1 text-[13.5px] leading-snug text-slate-600">
              {item.desc}
            </p>

            {item.connected ? (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                <span className="flex items-center gap-2 text-[13.5px] text-success">
                  <Check size={14} strokeWidth={3} />
                  {item.account}
                </span>
                <button
                  onClick={() => toggle(item.id)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={() => toggle(item.id)}
                className="mt-4 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
              >
                Connect
              </button>
            )}
          </Card>
        ))}
      </div>
    </div>
  )
}
