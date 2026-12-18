import { useEffect } from 'react'
import { X } from 'lucide-react'

export function Breadcrumb({ items }) {
  return (
    <div className="mb-1.5 text-[13px] text-slate-500">
      {items.map((item, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1.5 text-slate-400">/</span>}
          <span className={i === items.length - 1 ? 'text-slate-600' : ''}>
            {item}
          </span>
        </span>
      ))}
    </div>
  )
}

export function PageHeader({ breadcrumb, title, subtitle, actions }) {
  return (
    <header className="mb-6 flex items-start justify-between gap-6">
      <div>
        {breadcrumb ? <Breadcrumb items={breadcrumb} /> : null}
        <h1 className="text-[30px] font-bold leading-tight tracking-tight text-slate-900">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1.5 text-[14.5px] text-slate-500">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2.5">{actions}</div> : null}
    </header>
  )
}

export function Card({ children, className = '' }) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] ${className}`}
    >
      {children}
    </div>
  )
}

export function Avatar({ letter = 'A', className = '' }) {
  return (
    <span
      className={`flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-[14px] font-semibold text-brand-700 ${className}`}
    >
      {letter}
    </span>
  )
}

const badgeTones = {
  running: 'bg-brand-50 text-brand-700',
  working: 'bg-brand-50 text-brand-700',
  completed: 'bg-success/10 text-success',
  failed: 'bg-danger/10 text-danger',
  waiting: 'bg-amber-50 text-warning',
  paused: 'bg-slate-100 text-slate-600',
  idle: 'bg-slate-100 text-slate-600',
  approved: 'bg-success/10 text-success',
  denied: 'bg-danger/10 text-danger',
  neutral: 'bg-slate-100 text-slate-600',
}

export function Badge({ tone = 'idle', children, dot = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-medium ${
        badgeTones[tone] || badgeTones.idle
      }`}
    >
      {dot ? (
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            tone === 'running' || tone === 'working'
              ? 'bg-brand-500'
              : tone === 'completed' || tone === 'approved'
                ? 'bg-success'
                : tone === 'failed' || tone === 'denied'
                  ? 'bg-danger'
                  : tone === 'waiting'
                    ? 'bg-warning'
                    : 'bg-slate-400'
          }`}
        />
      ) : null}
      {children}
    </span>
  )
}

export function Spinner({ className = '' }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin-slow rounded-full border-2 border-brand-500 border-t-transparent ${className}`}
    />
  )
}

/** Centered dialog used by the workflow and integration forms. */
export function Modal({ title, subtitle, onClose, children, footer }) {
  useEffect(() => {
    function onKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-[16px] font-semibold text-slate-900">{title}</h2>
            {subtitle ? (
              <p className="mt-1 text-[13px] text-slate-500">{subtitle}</p>
            ) : null}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="-mr-1.5 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5">{children}</div>

        {footer ? (
          <div className="flex justify-end gap-2.5 border-t border-slate-100 px-6 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}
