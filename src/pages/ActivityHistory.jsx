import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { auditLog } from '../data/mock.js'

export default function ActivityHistory() {
  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Computer Agent', 'Activity History']}
        title="Activity History"
        subtitle="Every sensitive action, approval and denial, recorded as it happened."
      />

      <Card className="px-5 py-4">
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
            {auditLog.map((row) => (
              <tr
                key={row.id}
                className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70"
              >
                <td className="py-3.5 pr-4 text-[14.5px] font-medium text-slate-800">
                  {row.action}
                </td>
                <td className="py-3.5 pr-4 text-[14px] text-slate-600">
                  {row.target}
                </td>
                <td className="py-3.5 pr-4 text-[14px] text-slate-600">
                  {row.by}
                </td>
                <td className="py-3.5 pr-4 text-[14px] text-slate-500">
                  {row.time}
                </td>
                <td className="py-3.5">
                  <Badge tone={row.tone}>
                    {row.tone === 'approved'
                      ? 'Approved'
                      : row.tone === 'denied'
                        ? 'Denied'
                        : 'Recorded'}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <p className="mt-4 text-[13.5px] text-slate-500">
        Audit rows are written by the Rust backend and cannot be edited from the
        dashboard.
      </p>
    </div>
  )
}
