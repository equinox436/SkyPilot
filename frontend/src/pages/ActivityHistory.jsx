import { useEffect, useState } from 'react'
import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { fetchActivity, formatWhen } from '../api/data.js'
import { useLive } from '../live/useLive.js'

const resultLabel = {
  approved: 'Approved',
  denied: 'Denied',
  recorded: 'Recorded',
}

export default function ActivityHistory() {
  const [rows, setRows] = useState(null) // null = loading
  const [error, setError] = useState('')

  useEffect(() => {
    fetchActivity()
      .then(setRows)
      .catch((err) => {
        setError(err.message)
        setRows([])
      })
  }, [])

  // Live: audit rows arrive as they are written by the backend.
  useLive(() => {
    fetchActivity().then(setRows).catch(() => {})
  })

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Computer Agent', 'Activity History']}
        title="Activity History"
        subtitle="Every sensitive action, approval and denial, recorded as it happened."
      />

      <Card className="px-5 py-4">
        {error ? (
          <p className="py-8 text-center text-[14px] text-danger">{error}</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100 text-[12.5px] uppercase tracking-wide text-slate-400">
                <th className="pb-3 font-medium">Action</th>
                <th className="pb-3 font-medium">Target</th>
                <th className="pb-3 font-medium">Approved by</th>
                <th className="pb-3 font-medium">When</th>
                <th className="pb-3 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70"
                >
                  <td className="py-3.5 pr-4 text-[14.5px] font-medium text-slate-800">
                    {row.action}
                  </td>
                  <td className="max-w-[280px] truncate py-3.5 pr-4 text-[14px] text-slate-600">
                    {row.target || '—'}
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] text-slate-600">
                    {row.actor}
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] text-slate-500">
                    {formatWhen(row.created_at)}
                  </td>
                  <td className="py-3.5">
                    <Badge tone={row.result === 'recorded' ? 'neutral' : row.result}>
                      {resultLabel[row.result] ?? row.result}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {rows && rows.length === 0 && !error ? (
          <p className="py-10 text-center text-[14px] text-slate-500">
            Nothing recorded yet. Actions appear here as soon as you create an
            agent or queue a task.
          </p>
        ) : null}
        {rows === null && !error ? (
          <p className="py-10 text-center text-[14px] text-slate-500">
            Loading activity…
          </p>
        ) : null}
      </Card>

      <p className="mt-4 text-[13.5px] text-slate-500">
        Audit rows are written by the Rust backend and cannot be edited from the
        dashboard.
      </p>
    </div>
  )
}
