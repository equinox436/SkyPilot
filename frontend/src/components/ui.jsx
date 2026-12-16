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
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-medium ${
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
