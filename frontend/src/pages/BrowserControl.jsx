import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Card, PageHeader, Spinner } from '../components/ui.jsx'
import { actionLog, searchResults } from '../data/mock.js'

const extraActions = [
  'Opened the third result',
  'Extracted the license from the page',
  'Went back to the results',
  'Reading result three',
]

function now() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes(),
  ).padStart(2, '0')}`
}

export default function BrowserControl() {
  const [log, setLog] = useState(actionLog)
  const [approval, setApproval] = useState('pending') // pending | approved | denied

  useEffect(() => {
    let i = 0
    const id = setInterval(() => {
      setLog((l) =>
        [...l, { time: now(), text: extraActions[i % extraActions.length] }].slice(-7),
      )
      i += 1
    }, 7000)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Computer Agent', 'Browser Control']}
        title="Browser Control"
        subtitle="Watch the Browser Agent work in a separate, isolated browser profile."
        actions={
          <>
            <button className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-medium text-slate-700 shadow-sm hover:bg-slate-50">
              Take over
            </button>
            <button className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-medium text-slate-700 shadow-sm hover:bg-slate-50">
              Pause agent
            </button>
          </>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        {/* Live view */}
        <Card className="px-6 py-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold text-slate-900">
              Live view
            </h2>
            <span className="text-[13px] text-slate-500">
              Task: Rust frameworks report · step 4 of 8
            </span>
          </div>

          {/* Browser chrome */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
              <span className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              </span>
              <span className="flex-1 truncate rounded-md bg-slate-100 px-3 py-1.5 text-center text-[13px] text-slate-600">
                example.com/search?q=rust+web+framework
              </span>
            </div>

            <div className="px-6 py-5">
              <p className="mb-4 text-[13.5px] text-slate-500">
                About 5 results
              </p>

              <div className="space-y-3">
                {searchResults.map((result) => (
                  <div
                    key={result.title}
                    className={`relative rounded-lg border px-4 py-3.5 ${
                      result.reading
                        ? 'border-brand-500 bg-brand-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    {result.reading ? (
                      <span className="absolute -top-3 right-3 flex items-center gap-1.5 rounded-md bg-brand-600 px-2.5 py-1 text-[12px] font-medium text-white">
                        <Spinner className="h-3 w-3 border-white/70" />
                        Agent reading
                      </span>
                    ) : null}
                    <div className="text-[14.5px] font-semibold text-brand-700">
                      {result.title}
                    </div>
                    <div className="mt-1 text-[13.5px] text-slate-600">
                      {result.desc}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex items-start gap-3 rounded-lg bg-slate-100 px-4 py-3 text-[13.5px]">
                <span className="font-medium text-slate-600">Instruction</span>
                <span className="text-slate-700">
                  Open each of the top five results and note version, license and
                  last release.
                </span>
              </div>
            </div>
          </div>
        </Card>

        <div className="space-y-6">
          {/* Approval */}
          {approval === 'pending' ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
              <div className="mb-2 flex items-center gap-2 text-[14.5px] font-semibold text-warning">
                <AlertTriangle size={16} />
                Approval needed
              </div>
              <p className="text-[13.5px] leading-snug text-slate-700">
                The Browser Agent wants to submit the form "Download the guide"
                on example.com. Form submissions always need your approval.
              </p>
              <div className="mt-4 flex gap-3">
                <button
                  onClick={() => setApproval('approved')}
                  className="rounded-lg bg-brand-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
                >
                  Approve
                </button>
                <button
                  onClick={() => setApproval('denied')}
                  className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  Deny
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
              <div className="text-[14.5px] font-semibold text-slate-900">
                {approval === 'approved'
                  ? 'Approved — form submission allowed'
                  : 'Denied — agent will skip this action'}
              </div>
              <p className="mt-1.5 text-[13.5px] text-slate-500">
                Recorded in the audit log as {approval} by you at {now()}.
              </p>
            </div>
          )}

          {/* Action log */}
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Action log
            </h2>
            <ul className="space-y-2.5">
              {log.map((entry, i) => (
                <li key={`${entry.time}-${i}`} className="flex gap-4 text-[13.5px]">
                  <span
                    className={`w-10 shrink-0 tabular-nums ${
                      i === log.length - 1
                        ? 'font-semibold text-brand-600'
                        : 'text-slate-500'
                    }`}
                  >
                    {entry.time}
                  </span>
                  <span className="text-slate-700">{entry.text}</span>
                </li>
              ))}
            </ul>
            <a
              href="/tasks/rust-frameworks-report"
              className="mt-4 inline-block text-[13.5px] font-medium text-brand-600 hover:underline"
            >
              Open full task history
            </a>
          </Card>

          {/* Safety */}
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Safety
            </h2>
            <dl className="space-y-3.5 text-[14px]">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Browser profile</dt>
                <dd className="text-right text-slate-800">
                  Isolated, no saved logins
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Page text</dt>
                <dd className="text-right text-slate-800">
                  Treated as data only
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500">Step limit</dt>
                <dd className="text-right text-slate-800">4 of 20 used</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  )
}
