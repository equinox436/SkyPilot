import { useEffect, useState } from 'react'
import { Plug, Check } from 'lucide-react'
import { PageHeader, Card, Badge, Modal } from '../components/ui.jsx'
import {
  connectIntegration,
  disconnectIntegration,
  fetchIntegrations,
} from '../api/data.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { useLive } from '../live/useLive.js'

export default function Integrations() {
  const { user } = useAuth()
  const [items, setItems] = useState(null) // null = loading
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState(null) // provider being connected
  const [account, setAccount] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  async function load() {
    setError('')
    try {
      setItems(await fetchIntegrations())
    } catch (err) {
      setError(err.message)
      setItems([])
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Live: a connection made anywhere (another tab, an agent) refreshes this.
  useLive(() => {
    load()
  })

  function openConnect(item) {
    setFormError('')
    setAccount(user?.email ?? '')
    setConnecting(item)
  }

  async function connect(event) {
    event.preventDefault()
    if (!account.trim()) {
      setFormError('Enter the account your agents should use.')
      return
    }

    setSaving(true)
    setFormError('')
    try {
      const updated = await connectIntegration(connecting.id, account.trim())
      setItems((list) => (list ?? []).map((i) => (i.id === updated.id ? updated : i)))
      setConnecting(null)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function disconnect(item) {
    const question = `Disconnect ${item.name} (${item.account})?`
    if (!window.confirm(question)) return
    try {
      await disconnectIntegration(item.id)
      setItems((list) =>
        (list ?? []).map((i) =>
          i.id === item.id
            ? { ...i, connected: false, account: null, connected_at: null }
            : i,
        ),
      )
    } catch (err) {
      setError(err.message)
    }
  }

  const loading = items === null

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Integrations']}
        title="Integrations"
        subtitle="Services your agents may read from or write to. Credentials are stored encrypted, never in plain text."
      />

      {error ? (
        <Card className="mb-5 px-5 py-4">
          <p className="text-[14px] text-danger">{error}</p>
        </Card>
      ) : null}

      {loading ? (
        <Card className="px-5 py-6">
          <p className="text-[14px] text-slate-500">Loading integrations…</p>
        </Card>
      ) : null}

      {items && items.length === 0 && !error ? (
        <Card className="px-6 py-10 text-center text-[14px] text-slate-500">
          No services available yet.
        </Card>
      ) : null}

      <div className="grid grid-cols-3 gap-5">
        {(items ?? []).map((item) => (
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
              <div className="mt-4 border-t border-slate-100 pt-4">
                <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-success">
                  <Check size={14} strokeWidth={3} className="shrink-0" />
                  <span className="truncate">{item.account}</span>
                </span>
                <button
                  onClick={() => disconnect(item)}
                  className="mt-3 w-full rounded-lg border border-slate-200 bg-white py-2 text-[13.5px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={() => openConnect(item)}
                className="mt-4 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
              >
                Connect
              </button>
            )}
          </Card>
        ))}
      </div>

      {connecting ? (
        <Modal
          title={`Connect ${connecting.name}`}
          subtitle="The account your agents will act as."
          onClose={() => setConnecting(null)}
          footer={
            <>
              <button
                onClick={() => setConnecting(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={connect}
                disabled={saving}
                className="rounded-lg bg-brand-600 px-4 py-2 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
              >
                {saving ? 'Connecting…' : 'Connect'}
              </button>
            </>
          }
        >
          <form onSubmit={connect} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-slate-600">
                Account
              </span>
              <input
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                maxLength={120}
                autoFocus
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-[14.5px] text-slate-700 placeholder:text-slate-500 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
              />
            </label>

            <p className="rounded-lg bg-slate-50 px-3.5 py-3 text-[13px] leading-relaxed text-slate-500">
              Only this account label is saved — SkyPilot keeps no password or
              token for {connecting.name}.
            </p>

            {formError ? <p className="text-[13px] text-danger">{formError}</p> : null}
          </form>
        </Modal>
      ) : null}
    </div>
  )
}
