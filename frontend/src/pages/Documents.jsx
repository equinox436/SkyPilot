import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { documents } from '../data/mock.js'

const tone = {
  Markdown: 'bg-brand-50 text-brand-700',
  CSV: 'bg-success/10 text-success',
  PDF: 'bg-danger/10 text-danger',
}

export default function Documents() {
  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Documents']}
        title="Documents"
        subtitle="Reports and files your agents produced, saved from the tasks that created them."
      />

      <Card className="px-5 py-4">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-slate-100 text-[12.5px] uppercase tracking-wide text-slate-400">
              <th className="pb-3 font-medium">File</th>
              <th className="pb-3 font-medium">Type</th>
              <th className="pb-3 font-medium">Size</th>
              <th className="pb-3 font-medium">Created</th>
              <th className="pb-3 font-medium">Source task</th>
              <th className="pb-3" />
            </tr>
          </thead>
          <tbody>
            {documents.map((doc) => (
              <tr
                key={doc.name}
                className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70"
              >
                <td className="py-3.5 pr-4 text-[14.5px] font-medium text-slate-800">
                  {doc.name}
                </td>
                <td className="py-3.5 pr-4">
                  <span
                    className={`rounded px-2 py-1 text-[12.5px] font-medium ${
                      tone[doc.type] || 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {doc.type}
                  </span>
                </td>
                <td className="py-3.5 pr-4 text-[14px] tabular-nums text-slate-600">
                  {doc.size}
                </td>
                <td className="py-3.5 pr-4 text-[14px] text-slate-500">
                  {doc.date}
                </td>
                <td className="py-3.5 pr-4 text-[14px] text-slate-600">
                  {doc.task}
                </td>
                <td className="py-3.5 text-right">
                  <button className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50">
                    Open
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-5 text-[13.5px] text-slate-500">
        Files are written through the Tauri desktop app into folders you have
        approved. Every save is recorded in the audit log.
      </div>
    </div>
  )
}
