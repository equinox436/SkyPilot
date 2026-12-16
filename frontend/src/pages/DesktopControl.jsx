import { useState } from 'react'
import { FolderPlus, Folder, ShieldCheck, X } from 'lucide-react'
import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { desktopFolders, desktopActions } from '../data/mock.js'

export default function DesktopControl() {
  const [folders, setFolders] = useState(desktopFolders)

  function addFolder() {
    setFolders((list) => [
      ...list,
      {
        path: `C:\\Users\\sid\\Documents\\New folder ${list.length + 1}`,
        access: 'Read only',
        added: 'Added just now',
      },
    ])
  }

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Computer Agent', 'Desktop Control']}
        title="Desktop Control"
        subtitle="The desktop app may only read and write inside folders you choose here."
        actions={
          <button
            onClick={addFolder}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <FolderPlus size={16} />
            Add folder
          </button>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        <div className="space-y-6">
          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Approved folders
            </h2>
            <ul className="space-y-3">
              {folders.map((folder, i) => (
                <li
                  key={folder.path + i}
                  className="flex items-center gap-4 rounded-lg border border-slate-200 px-4 py-3"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <Folder size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-slate-800">
                      {folder.path}
                    </div>
                    <div className="text-[12.5px] text-slate-500">
                      {folder.added}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[12.5px] font-medium ${
                      folder.access === 'Read only'
                        ? 'bg-slate-100 text-slate-600'
                        : 'bg-success/10 text-success'
                    }`}
                  >
                    {folder.access}
                  </span>
                  <button
                    onClick={() =>
                      setFolders((list) => list.filter((f) => f !== folder))
                    }
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-red-50 hover:text-danger"
                    title="Remove folder access"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[13px] text-slate-500">
              Paths outside this list are neither readable nor writable by any
              agent.
            </p>
          </Card>

          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Recent desktop actions
            </h2>
            <ul className="space-y-3.5">
              {desktopActions.map((action) => (
                <li key={action.id} className="flex items-center gap-4">
                  <Badge tone={action.status}>
                    {action.status === 'approved' ? 'Approved' : 'Denied'}
                  </Badge>
                  <span className="flex-1 text-[14px] text-slate-700">
                    {action.text}
                  </span>
                  <span className="text-[13px] text-slate-500">{action.time}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card className="px-6 py-5">
          <div className="mb-3 flex items-center gap-2 text-[15.5px] font-semibold text-slate-900">
            <ShieldCheck size={17} className="text-success" />
            Safety rules
          </div>
          <ul className="space-y-3 text-[13.5px] leading-snug text-slate-600">
            <li>• Deleting files always asks for your approval.</li>
            <li>• Payments and form submissions always ask for approval.</li>
            <li>• Screen, mouse and keyboard control arrive after file operations.</li>
            <li>• Every action is written to the activity history.</li>
          </ul>
          <div className="mt-5 border-t border-slate-100 pt-4 text-[13.5px]">
            <div className="flex justify-between">
              <span className="text-slate-500">Folders approved</span>
              <span className="font-semibold text-slate-900">{folders.length}</span>
            </div>
            <div className="mt-2.5 flex justify-between">
              <span className="text-slate-500">Actions today</span>
              <span className="font-semibold text-slate-900">
                {desktopActions.length}
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
