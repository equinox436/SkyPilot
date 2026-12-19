import { useNavigate } from 'react-router-dom'
import { Lock, ArrowRight } from 'lucide-react'
import { PageHeader, Card } from '../components/ui.jsx'
import { useAuth } from '../auth/AuthContext.jsx'

export default function Settings() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Settings']}
        title="Settings"
        subtitle="Account, session and the approval rules every task runs under."
      />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        <div className="space-y-6">
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Provider &amp; step limits
            </h2>
            <p className="mb-4 text-[14px] leading-relaxed text-slate-600">
              There is no global default: each agent carries its own AI
              provider and step limit. Change them on the agent itself —{' '}
              <span className="font-medium text-slate-800">
                Create Agent
              </span>{' '}
              has both fields — and every task that agent runs shows the live
              step count against its limit on Browser Control.
            </p>
            <button
              onClick={() => navigate('/agents')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
            >
              Open My Agents
              <ArrowRight size={15} />
            </button>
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
        </div>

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
        </Card>
      </div>
    </div>
  )
}
