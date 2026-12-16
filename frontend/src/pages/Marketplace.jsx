import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader, Card } from '../components/ui.jsx'
import { fetchMarketplace, installTemplate, TOOL_LABELS } from '../api/data.js'

export default function Marketplace() {
  const navigate = useNavigate()
  const [items, setItems] = useState(null) // null = loading
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  useEffect(() => {
    fetchMarketplace()
      .then(setItems)
      .catch((err) => {
        setError(err.message)
        setItems([])
      })
  }, [])

  async function install(item) {
    setBusy(item.slug)
    setError('')
    try {
      await installTemplate(item.slug)
      setItems((list) =>
        (list ?? []).map((i) =>
          i.slug === item.slug ? { ...i, installed: true } : i,
        ),
      )
      setFlash(`${item.name} added to My Agents.`)
      setTimeout(() => setFlash(''), 4000)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['AI Agents', 'Agent Marketplace']}
        title="Agent Marketplace"
        subtitle="Start from a template, then change the role, instructions and tools."
        actions={
          <button
            onClick={() => navigate('/agents')}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            My Agents
          </button>
        }
      />

      {error ? (
        <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-danger">
          {error}
        </div>
      ) : null}
      {flash ? (
        <div className="mb-5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-[13.5px] text-slate-600">
          {flash}
        </div>
      ) : null}

      {items === null && !error ? (
        <Card className="px-5 py-6">
          <p className="text-[14px] text-slate-500">Loading templates…</p>
        </Card>
      ) : null}

      <div className="grid grid-cols-3 gap-5">
        {(items ?? []).map((item) => (
          <Card key={item.slug} className="flex flex-col px-5 py-5">
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-[15px] font-semibold uppercase text-brand-700">
                {item.name[0]}
              </span>
              <span className="text-[12.5px] text-slate-500">
                {item.installs.toLocaleString()} installs
              </span>
            </div>

            <h3 className="mt-3.5 text-[15.5px] font-semibold text-slate-900">
              {item.name}
            </h3>
            <div className="text-[13px] text-slate-500">{item.role}</div>
            <p className="mt-2.5 flex-1 text-[13.5px] leading-snug text-slate-600">
              {item.description}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {item.tools.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-[12.5px] text-slate-700"
                >
                  {TOOL_LABELS[t] ?? t}
                </span>
              ))}
            </div>

            <button
              onClick={() => install(item)}
              disabled={item.installed || busy === item.slug}
              className={`mt-4 rounded-lg px-4 py-2.5 text-[14px] font-semibold shadow-sm ${
                item.installed
                  ? 'border border-slate-200 bg-white text-slate-700'
                  : 'bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-60'
              }`}
            >
              {item.installed
                ? 'Installed'
                : busy === item.slug
                  ? 'Adding…'
                  : 'Add to My Agents'}
            </button>
          </Card>
        ))}
      </div>

      {items && items.length === 0 && !error ? (
        <Card className="px-5 py-10 text-center text-[14px] text-slate-500">
          No templates available yet.
        </Card>
      ) : null}
    </div>
  )
}
