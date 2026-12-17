import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { fetchWorkerStatus } from '../api/data.js'
import { useLiveStatus } from '../live/useLive.js'
import {
  LayoutDashboard,
  Users,
  Monitor,
  GitBranch,
  ListChecks,
  Brain,
  Plug,
  FileText,
  Settings,
  Send,
  LogOut,
} from 'lucide-react'

const groups = [
  {
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'AI Agents',
    icon: Users,
    items: [
      { to: '/agents', label: 'My Agents' },
      { to: '/agents/new', label: 'Create Agent' },
      { to: '/agents/marketplace', label: 'Agent Marketplace' },
    ],
  },
  {
    label: 'Computer Agent',
    icon: Monitor,
    items: [
      { to: '/computer/browser', label: 'Browser Control' },
      { to: '/computer/desktop', label: 'Desktop Control' },
      { to: '/computer/activity', label: 'Activity History' },
    ],
  },
  {
    items: [{ to: '/workflows', label: 'Workflows', icon: GitBranch }],
  },
  {
    items: [{ to: '/tasks', label: 'Tasks', icon: ListChecks }],
  },
  {
    items: [{ to: '/memory', label: 'Memory', icon: Brain }],
  },
  {
    items: [{ to: '/integrations', label: 'Integrations', icon: Plug }],
  },
  {
    items: [{ to: '/documents', label: 'Documents', icon: FileText }],
  },
  {
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
]

function isActive(pathname, to) {
  if (to === '/dashboard') return pathname === '/dashboard' || pathname === '/'
  return pathname === to || pathname.startsWith(to + '/')
}

export default function Sidebar() {
  const pathname = window.location.pathname
  const { user, logout } = useAuth()
  const live = useLiveStatus()
  const [workerOnline, setWorkerOnline] = useState(false)

  // The worker reports in with every claim/step, so a short poll is enough
  // to know whether one is actually running.
  useEffect(() => {
    let cancelled = false
    const check = () =>
      fetchWorkerStatus()
        .then((status) => {
          if (!cancelled) setWorkerOnline(Boolean(status?.online))
        })
        .catch(() => {
          if (!cancelled) setWorkerOnline(false)
        })

    check()
    const id = setInterval(check, 20000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
          <Send size={17} strokeWidth={2.2} />
        </span>
        <span className="text-[17px] font-semibold tracking-tight text-slate-900">
          SkyPilot
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((group, gi) => {
          const Icon = group.icon
          const groupActive =
            group.items.length > 1 &&
            group.items.some((i) => isActive(pathname, i.to))
          return (
            <div key={gi} className="mb-1">
              {group.label ? (
                <div
                  className={`flex items-center gap-2.5 px-2.5 pt-3 pb-1.5 text-[13px] font-semibold ${
                    groupActive ? 'text-slate-900' : 'text-slate-700'
                  }`}
                >
                  <Icon size={16} className="text-slate-500" />
                  {group.label}
                </div>
              ) : null}

              {group.label
                ? group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={`block rounded-lg py-[7px] pl-9 pr-2.5 text-[13.5px] ${
                        isActive(pathname, item.to)
                          ? 'bg-brand-50 font-semibold text-brand-700'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {item.label}
                    </NavLink>
                  ))
                : group.items.map((item) => {
                    const Icon2 = item.icon
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-[9px] text-[13.5px] ${
                          isActive(pathname, item.to)
                            ? 'bg-brand-50 font-semibold text-brand-700'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon2
                          size={16}
                          className={
                            isActive(pathname, item.to)
                              ? 'text-brand-600'
                              : 'text-slate-500'
                          }
                        />
                        {item.label}
                      </NavLink>
                    )
                  })}
            </div>
          )
        })}
      </nav>

      <div className="space-y-2.5 p-3">
        {user ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[12px] font-semibold uppercase text-brand-700">
              {user.email[0]}
            </span>
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-slate-600">
              {user.email}
            </span>
            <button
              onClick={() => logout()}
              title="Sign out"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <LogOut size={15} />
            </button>
          </div>
        ) : null}

        <div
          className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-[12.5px] text-slate-600"
          title="Playwright worker polling for queued tasks"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              workerOnline ? 'bg-success' : 'bg-slate-300'
            }`}
          />
          {workerOnline ? 'Browser worker online' : 'Browser worker offline'}
        </div>

        <div
          className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-[12.5px] text-slate-600"
          title="WebSocket connection to the backend"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              live === 'live'
                ? 'bg-success'
                : live === 'connecting' || live === 'reconnecting'
                  ? 'animate-pulse bg-warning'
                  : 'bg-slate-400'
            }`}
          />
          {live === 'live'
            ? 'Live updates on'
            : live === 'connecting'
              ? 'Connecting…'
              : live === 'reconnecting'
                ? 'Reconnecting…'
                : 'Live updates off'}
        </div>
      </div>
    </aside>
  )
}
