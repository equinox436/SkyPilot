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

export const createTask = (prompt, agentId) =>
  apiPost('/api/v1/tasks', { prompt, agent_id: agentId ?? null })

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
