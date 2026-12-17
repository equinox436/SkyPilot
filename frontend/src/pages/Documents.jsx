import { useEffect, useState } from 'react'
import { PageHeader, Card } from '../components/ui.jsx'
import {
  deleteDocument,
  fetchDocument,
  fetchDocuments,
  formatBytes,
  formatWhen,
} from '../api/data.js'
import { useLive } from '../live/useLive.js'

const tone = {
  Markdown: 'bg-brand-50 text-brand-700',
  CSV: 'bg-success/10 text-success',
  PDF: 'bg-danger/10 text-danger',
}

export default function Documents() {
  const [docs, setDocs] = useState(null) // null = loading
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null) // { title, kind, content, ... }
  const [loadingDoc, setLoadingDoc] = useState('')

  useEffect(() => {
    fetchDocuments()
      .then(setDocs)
      .catch((err) => {
        setError(err.message)
        setDocs([])
      })
  }, [])

  // Live: a file saved by an agent shows up immediately.
  useLive(() => {
    fetchDocuments().then(setDocs).catch(() => {})
  })

  async function openDoc(doc) {
    setLoadingDoc(doc.id)
    setError('')
    try {
      setOpen(await fetchDocument(doc.id))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingDoc('')
    }
  }

  async function remove() {
    const target = open
    setOpen(null)
    setDocs((list) => (list ?? []).filter((d) => d.id !== target.id))
    try {
      await deleteDocument(target.id)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Documents']}
        title="Documents"
        subtitle="Reports and files your agents produced, saved from the tasks that created them."
      />

      {error ? (
        <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-danger">
          {error}
        </div>
      ) : null}

      <Card className="px-5 py-4">
        {docs === null && !error ? (
          <p className="py-10 text-center text-[14px] text-slate-500">
            Loading documents…
          </p>
        ) : (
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
              {(docs ?? []).map((doc) => (
                <tr
                  key={doc.id}
                  className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70"
                >
                  <td className="py-3.5 pr-4 text-[14.5px] font-medium text-slate-800">
                    {doc.title}
                  </td>
                  <td className="py-3.5 pr-4">
                    <span
                      className={`rounded px-2 py-1 text-[12.5px] font-medium ${
                        tone[doc.kind] || 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {doc.kind}
                    </span>
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] tabular-nums text-slate-600">
                    {formatBytes(doc.bytes)}
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] text-slate-500">
                    {formatWhen(doc.created_at)}
                  </td>
                  <td className="max-w-[260px] truncate py-3.5 pr-4 text-[14px] text-slate-600">
                    {doc.task ?? '—'}
                  </td>
                  <td className="py-3.5 text-right">
                    <button
                      onClick={() => openDoc(doc)}
                      disabled={loadingDoc === doc.id}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {loadingDoc === doc.id ? 'Opening…' : 'Open'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {docs && docs.length === 0 && !error ? (
          <p className="py-10 text-center text-[14px] text-slate-500">
            No documents yet. Files your agents produce will appear here.
          </p>
        ) : null}
      </Card>

      <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-5 text-[13.5px] text-slate-500">
        Files are written through the Tauri desktop app into folders you have
        approved. Every save is recorded in the audit log.
      </div>

      {/* Preview */}
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-6"
          onClick={() => setOpen(null)}
        >
          <div
            className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[15.5px] font-semibold text-slate-900">
                  {open.title}
                </div>
                <div className="text-[13px] text-slate-500">
                  {open.kind} · {formatBytes(open.bytes)}
                </div>
              </div>
              <button
                onClick={() => setOpen(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <pre className="flex-1 overflow-auto px-6 py-5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-slate-700">
              {open.content || '(empty file)'}
            </pre>
            <div className="flex items-center justify-between border-t border-slate-100 px-6 py-3.5">
              <span className="text-[13px] text-slate-500">
                {open.task ? `From task: ${open.task}` : 'Standalone file'}
              </span>
              <button
                onClick={remove}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-medium text-danger hover:bg-red-50"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
