import { Link } from 'react-router-dom'
import { Send } from 'lucide-react'

/** Shared frame for the sign-in and sign-up screens (no app sidebar). */
export default function AuthScreen({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 px-6 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Send size={18} strokeWidth={2.2} />
          </span>
          <span className="text-[19px] font-semibold tracking-tight text-slate-900">
            SkyPilot
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-7 shadow-[0_1px_3px_rgba(16,24,40,0.06)]">
          <h1 className="text-[22px] font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="mt-1.5 text-[14px] text-slate-500">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>

        <p className="mt-5 text-center text-[14px] text-slate-600">{footer}</p>

        <p className="mt-6 text-center text-[12.5px] text-slate-400">
          <Link to="/dashboard" className="hover:text-slate-500">
            SkyPilot
          </Link>{' '}
          · local, single-user instance
        </p>
      </div>
    </div>
  )
}

export const fieldClass =
  'w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-[14.5px] text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100'

export function ErrorNote({ children }) {
  if (!children) return null
  return (
    <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13.5px] text-danger">
      {children}
    </div>
  )
}
