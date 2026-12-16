import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import { Card, PageHeader } from '../components/ui.jsx'
import { createAgent, updateAgent } from '../api/data.js'

const roles = ['Research', 'Manager', 'Browser', 'Analysis', 'Document', 'Computer']
const providers = ['Gemini API', 'OpenAI API', 'Ollama (local)']

const tools = [
  {
    id: 'web',
    apiId: 'web_browsing',
    label: 'Web browsing',
    desc: 'Visit pages and read content through the Browser Agent.',
    defaultOn: true,
  },
  {
    id: 'doc',
    apiId: 'document_writer',
    label: 'Document writer',
    desc: 'Create reports and notes in the Documents area.',
    defaultOn: true,
  },
  {
    id: 'file',
    apiId: 'file_access',
    label: 'File access',
    desc: 'Read and write inside folders you choose in the desktop app.',
    defaultOn: false,
  },
  {
    id: 'email',
    apiId: 'email_drafts',
    label: 'Email drafts',
    desc: 'Prepare messages for you to review. Nothing is sent without approval.',
    defaultOn: false,
  },
]

function Field({ label, children, hint }) {
  return (
    <div>
      <label className="mb-1.5 block text-[14px] font-medium text-slate-800">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1.5 text-[13px] text-slate-500">{hint}</p> : null}
    </div>
  )
}

const inputClass =
  'w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-[14.5px] text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100'

export default function CreateAgent() {
  const navigate = useNavigate()
  const location = useLocation()
  // Editing an existing agent passes it through navigation state.
  const editing = location.state?.agent ?? null

  const [name, setName] = useState(editing?.name ?? 'Research Agent')
  const [role, setRole] = useState(editing?.role ?? 'Research')
  const [instructions, setInstructions] = useState(
    editing?.instructions ??
      'Research the topic using current, reliable sources. Collect key facts with links, and hand a structured summary to the Data Analyst Agent.',
  )
  const [provider, setProvider] = useState(editing?.provider ?? 'Gemini API')
  const [maxSteps, setMaxSteps] = useState(editing?.step_limit ?? 20)
  const [enabled, setEnabled] = useState(() => {
    if (editing) {
      const on = Object.fromEntries(tools.map((t) => [t.id, false]))
      for (const tool of editing.tools) {
        const match = tools.find((t) => t.apiId === tool)
        if (match) on[match.id] = true
      }
      return on
    }
    return Object.fromEntries(tools.map((t) => [t.id, t.defaultOn]))
  })
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const selectedTools = tools.filter((t) => enabled[t.id])

  function toggle(id) {
    setEnabled((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const payload = {
      name,
      role,
      instructions,
      provider,
      step_limit: Number(maxSteps),
      tools: selectedTools.map((t) => t.apiId),
    }
    try {
      if (editing) await updateAgent(editing.id, payload)
      else await createAgent(payload)
      setSaved(true)
      setTimeout(() => navigate('/agents'), 700)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['AI Agents', editing ? 'Edit Agent' : 'Create Agent']}
        title={editing ? 'Edit agent' : 'Create agent'}
        subtitle="Give the agent a role, instructions and only the tools it needs."
      />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        <Card className="px-7 py-6">
          <form onSubmit={submit} className="space-y-5">
            {error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13.5px] text-danger">
                {error}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-5">
              <Field label="Name">
                <input
                  className={inputClass}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <Field label="Role">
                <select
                  className={inputClass}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  {roles.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </Field>
            </div>

            <Field
              label="Instructions"
              hint="Written in plain language. The orchestrator adds the task plan around it."
            >
              <textarea
                rows={4}
                className={`${inputClass} resize-none leading-relaxed`}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </Field>

            <div className="grid grid-cols-2 gap-5">
              <Field label="AI provider">
                <select
                  className={inputClass}
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                >
                  {providers.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </Field>
              <Field label="Maximum steps per task">
                <input
                  type="number"
                  min="1"
                  max="100"
                  className={inputClass}
                  value={maxSteps}
                  onChange={(e) => setMaxSteps(e.target.value)}
                />
              </Field>
            </div>

            <div className="rounded-xl border border-slate-200 px-5 py-4">
              <h3 className="mb-3 text-[14px] font-semibold text-slate-900">
                Tools
              </h3>
              <div className="space-y-3.5">
                {tools.map((tool) => (
                  <label
                    key={tool.id}
                    className="flex cursor-pointer items-start gap-3"
                  >
                    <input
                      type="checkbox"
                      checked={enabled[tool.id]}
                      onChange={() => toggle(tool.id)}
                      className="mt-0.5 h-[17px] w-[17px] shrink-0 accent-[#17659f]"
                    />
                    <span>
                      <span className="block text-[14px] font-medium text-slate-800">
                        {tool.label}
                      </span>
                      <span className="block text-[13px] text-slate-500">
                        {tool.desc}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-brand-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
              >
                {saved ? 'Saved' : busy ? 'Saving…' : editing ? 'Save changes' : 'Create agent'}
              </button>
            </div>
          </form>
        </Card>

        {/* Live preview */}
        <Card className="px-6 py-5">
          <div className="mb-4 text-[13px] font-medium text-slate-500">
            Preview
          </div>

          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-50 text-[17px] font-semibold text-brand-700">
              {(name.trim()[0] || 'A').toUpperCase()}
            </span>
            <div>
              <div className="text-[16px] font-semibold text-slate-900">
                {name || 'Untitled agent'}
              </div>
              <div className="text-[13px] text-slate-500">
                {role} · {provider}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {selectedTools.length ? (
              selectedTools.map((t) => (
                <span
                  key={t.id}
                  className="rounded-full bg-slate-100 px-3 py-1 text-[12.5px] text-slate-700"
                >
                  {t.label}
                </span>
              ))
            ) : (
              <span className="text-[13px] text-slate-400">No tools selected</span>
            )}
          </div>

          <div className="mt-6 border-t border-slate-200 pt-5">
            <h4 className="mb-3 text-[14.5px] font-semibold text-slate-900">
              Always asks you first
            </h4>
            <ul className="space-y-2.5">
              {['Payments', 'Deleting files', 'Submitting forms'].map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2.5 text-[14px] text-slate-700"
                >
                  <Check size={15} className="text-success" strokeWidth={2.6} />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3.5 text-[13px] leading-snug text-slate-500">
              These approvals apply to every agent and cannot be turned off.
            </p>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4 text-[14px]">
            <span className="text-slate-600">Step limit per task</span>
            <span className="font-semibold text-slate-900">{maxSteps}</span>
          </div>
        </Card>
      </div>
    </div>
  )
}
