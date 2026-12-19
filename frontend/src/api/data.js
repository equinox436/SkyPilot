// Frontend data access for SkyPilot resources.
// All calls go through api/client.js, which attaches the access token.

import { api, apiPost } from './client.js'

/** Dashboard counters, computed server-side from agents and tasks. */
export const fetchSummary = () => api('/api/v1/summary')

export const fetchAgents = () => api('/api/v1/agents')

export const createAgent = (agent) => apiPost('/api/v1/agents', agent)

export const updateAgent = (id, agent) =>
  api(`/api/v1/agents/${id}`, { method: 'PATCH', body: agent })

export const deleteAgent = (id) => api(`/api/v1/agents/${id}`, { method: 'DELETE' })

export const fetchTasks = () => api('/api/v1/tasks')

export const fetchTask = (id) => api(`/api/v1/tasks/${id}`)

/** Move a task to a new status (used to stop a running task). */
export const updateTaskStatus = (id, status) =>
  api(`/api/v1/tasks/${id}`, { method: 'PATCH', body: { status } })

/** The worker's narrated progress for one task, oldest first. */
export const fetchTaskSteps = (id) => api(`/api/v1/tasks/${id}/steps`)

/** Whether a browser worker has checked in recently (sidebar indicator). */
export const fetchWorkerStatus = () => api('/api/v1/worker/status')

export const createTask = (prompt, agentId) =>
  apiPost('/api/v1/tasks', { prompt, agent_id: agentId ?? null })

/** Marketplace templates (global) with this user's install state. */
export const fetchMarketplace = () => api('/api/v1/marketplace')

export const installTemplate = (slug) =>
  apiPost(`/api/v1/marketplace/${slug}/install`, {})

/** Saved workflows: re-runnable plans, optionally on a schedule. */
export const fetchWorkflows = () => api('/api/v1/workflows')

export const createWorkflow = (workflow) =>
  apiPost('/api/v1/workflows', workflow)

/** Queues the workflow's saved instruction as a task and returns it. */
export const runWorkflow = (id) => apiPost(`/api/v1/workflows/${id}/run`, {})

export const deleteWorkflow = (id) =>
  api(`/api/v1/workflows/${id}`, { method: 'DELETE' })

/** Catalog of connectable services with this account's connection state. */
export const fetchIntegrations = () => api('/api/v1/integrations')

/** Connects `account` (a handle or address, never a credential). */
export const connectIntegration = (id, account) =>
  apiPost(`/api/v1/integrations/${id}/connect`, { account })

export const disconnectIntegration = (id) =>
  api(`/api/v1/integrations/${id}`, { method: 'DELETE' })

/** Append-only audit trail. Read-only from the client, by design. */
export const fetchActivity = () => api('/api/v1/activity')

/** Folders the desktop agent may read or write, approved per account. */
export const fetchFolders = () => api('/api/v1/folders')

/** Approves one path. `access` is `read` (read only) or `write`. */
export const createFolder = (path, access) =>
  apiPost('/api/v1/folders', { path, access })

/** Revokes this account's access to one folder. */
export const deleteFolder = (id) =>
  api(`/api/v1/folders/${id}`, { method: 'DELETE' })

/** Long-term memory notes. */
export const fetchMemory = () => api('/api/v1/memory')

export const createMemory = (content, agentId) =>
  apiPost('/api/v1/memory', { content, agent_id: agentId ?? null })

export const deleteMemory = (id) => api(`/api/v1/memory/${id}`, { method: 'DELETE' })

/** Documents agents produced. */
export const fetchDocuments = () => api('/api/v1/documents')

export const fetchDocument = (id) => api(`/api/v1/documents/${id}`)

export const createDocument = (doc) => apiPost('/api/v1/documents', doc)

export const deleteDocument = (id) =>
  api(`/api/v1/documents/${id}`, { method: 'DELETE' })

/** "24 KB" style labels for the documents table. */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** "Today, 14:31" / "Yesterday, 15:19" / "Mon, 09:02" style timestamps. */
export function formatWhen(iso) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })
  const today = new Date()
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  if (sameDay(d, today)) return `Today, ${time}`
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (sameDay(d, yesterday)) return `Yesterday, ${time}`
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })}, ${time}`
}

/**
 * "just now" / "25m ago" / "3d ago" for "Last run …" labels. Compact on
 * purpose: the schedule and the last run share one line on the card.
 */
export function timeAgo(iso) {
  if (!iso) return 'never'
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 31) return `${days}d ago`
  return `on ${new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
}

/** Tool ids used by the API; labels are what the UI shows. */
export const TOOL_IDS = {
  'Web browsing': 'web_browsing',
  'Document writer': 'document_writer',
  'File access': 'file_access',
  'Email drafts': 'email_drafts',
}

export const TOOL_LABELS = Object.fromEntries(
  Object.entries(TOOL_IDS).map(([label, id]) => [id, label]),
)
