import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { PageHeader, Card } from '../components/ui.jsx'
import { useAuth } from '../auth/AuthContext.jsx'

const inputClass =
  'w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-[14.5px] text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100'

export default function Settings() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [provider, setProvider] = useState('Gemini API')
  const [stepLimit, setStepLimit] = useState(20)
  const [tokenBudget, setTokenBudget] = useState(40000)
  const [saved, setSaved] = useState(false)

  function save(e) {
    e.preventDefault()
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Settings']}
        title="Settings"
        subtitle="Provider, limits and approval rules that apply to every task."
      />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        <form onSubmit={save} className="space-y-6">
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              AI provider
            </h2>
            <div className="grid grid-cols-2 gap-5">
              <div>
                <label className="mb-1.5 block text-[14px] font-medium text-slate-800">
                  Default provider
                </label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  className={inputClass}
                >
                  <option>Gemini API</option>
                  <option>OpenAI API</option>
                  <option>Ollama (local)</option>
                </select>
                <p className="mt-1.5 text-[13px] text-slate-500">
                  Switching provider is a configuration change, not a code
                  change.
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-[14px] font-medium text-slate-800">
                  API key
                </label>
                <input
                  type="password"
                  value="sk-••••••••••••••••"
                  readOnly
                  className={inputClass}
                />
                <p className="mt-1.5 text-[13px] text-slate-500">
                  Stored in the OS keychain, never in the repository.
                </p>
              </div>
            </div>
          </Card>

          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Limits
            </h2>
            <div className="grid grid-cols-2 gap-5">
              <div>
                <label className="mb-1.5 block text-[14px] font-medium text-slate-800">
                  Maximum steps per task
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={stepLimit}
                  onChange={(e) => setStepLimit(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[14px] font-medium text-slate-800">
                  AI token budget per task
                </label>
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  value={tokenBudget}
                  onChange={(e) => setTokenBudget(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <p className="mt-3 text-[13px] text-slate-500">
              A runaway agent stops itself when it hits either limit.
            </p>
          </Card>

          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Approvals
            </h2>
            <ul className="space-y-3.5">
              {[
                ['Payments', 'Always required'],
                ['Deleting files', 'Always required'],
                ['Submitting forms', 'Always required'],
              ].map(([label, note]) => (
                <li
                  key={label}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3"
                >
                  <span className="text-[14.5px] text-slate-800">{label}</span>
                  <span className="flex items-center gap-2.5 text-[13.5px] text-slate-500">
                    <Lock size={14} />
                    {note}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3.5 text-[13px] text-slate-500">
              These approvals apply to every agent and cannot be turned off.
            </p>
          </Card>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="rounded-lg bg-brand-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
            >
              Save settings
            </button>
            {saved ? (
              <span className="text-[13.5px] font-medium text-success">
                Settings saved.
              </span>
            ) : null}
          </div>
        </form>

        <Card className="px-6 py-5">
          <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
            Account
          </h2>
          <dl className="space-y-3.5 text-[14px]">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Email</dt>
              <dd className="text-slate-800">{user?.email ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Plan</dt>
              <dd className="text-slate-800">Local, single user</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Session</dt>
              <dd className="text-right text-slate-800">
                Access 15 min · refresh 7 days
              </dd>
            </div>
          </dl>
          <button
            onClick={async () => {
              await logout()
              navigate('/login', { replace: true })
            }}
            className="mt-5 w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
          >
            Sign out
          </button>

          <div className="mt-6 border-t border-slate-100 pt-4 text-[13.5px] leading-snug text-slate-500">
            Usage counter: 18,400 of {tokenBudget.toLocaleString()} tokens used
            this week.
          </div>
        </Card>
      </div>
    </div>
  )
}
