// Mock data for the SkyPilot UI. Replaced by API calls in Phases 3-6 of the plan.

export const agents = [
  { id: 'pm', name: 'Project Manager Agent', role: 'Manager', status: 'working' },
  { id: 'research', name: 'Research Agent', role: 'Research', status: 'working' },
  { id: 'browser', name: 'Browser Agent', role: 'Browser', status: 'idle' },
  { id: 'analyst', name: 'Data Analyst Agent', role: 'Analysis', status: 'idle' },
  { id: 'document', name: 'Document Agent', role: 'Document', status: 'idle' },
  { id: 'computer', name: 'Computer Agent', role: 'Computer', status: 'idle' },
]

export const stats = {
  activeAgents: 6,
  agentsWorking: 2,
  runningTasks: 3,
  waitingApproval: 1,
  completedTasks: 128,
  failedTasks: 4,
}

// Bars are drawn on a 9 AM - 5 PM track (8 hours = 480 minutes).
export const timeline = [
  {
    label: 'Rust frameworks report',
    status: 'running',
    start: 135, // 11:15
    end: 330, // 2:30
  },
  {
    label: 'AI coding tools deck',
    status: 'running',
    start: 200,
    end: 360,
  },
  {
    label: 'Weekly inbox summary',
    status: 'completed',
    start: 45,
    end: 125,
  },
  {
    label: 'Price comparison scrape',
    status: 'failed',
    start: 95,
    end: 165,
  },
  {
    label: 'Sales dataset analysis',
    status: 'completed',
    start: 165,
    end: 265,
  },
]

export const taskSteps = [
  {
    n: 1,
    title: 'Understand the instruction',
    agent: 'Project Manager Agent',
    status: 'done',
    duration: '4 s',
  },
  {
    n: 2,
    title: 'Create a step-by-step plan',
    agent: 'Project Manager Agent',
    status: 'done',
    duration: '9 s',
  },
  {
    n: 3,
    title: 'Research Rust web frameworks',
    agent: 'Research Agent',
    status: 'done',
    duration: '41 s',
  },
  {
    n: 4,
    title: 'Visit framework websites',
    agent: 'Browser Agent · page 3 of 5',
    status: 'running',
  },
  { n: 5, title: 'Compare the top five', agent: 'Data Analyst Agent', status: 'queued' },
  { n: 6, title: 'Write the report', agent: 'Document Agent', status: 'queued' },
  {
    n: 7,
    title: 'Save the document to your computer',
    agent: 'Computer Agent · asks your approval',
    status: 'queued',
  },
  {
    n: 8,
    title: 'Notify you when complete',
    agent: 'Project Manager Agent',
    status: 'queued',
  },
]

export const liveLog = [
  { time: '14:21', text: 'Opened the second framework site' },
  { time: '14:21', text: 'Extracted version, license and last release' },
  { time: '14:22', text: 'Opened the third framework site' },
  { time: '14:22', text: 'Saved page notes to task memory' },
  { time: '14:23', text: 'Reading documentation overview' },
]

export const actionLog = [
  { time: '14:19', text: 'Opened the search page' },
  { time: '14:19', text: 'Typed "rust web framework" into the search box' },
  { time: '14:20', text: 'Clicked the first result' },
  { time: '14:21', text: 'Scrolled and extracted the version number' },
  { time: '14:22', text: 'Went back to the results' },
  { time: '14:23', text: 'Reading result two', active: true },
]

export const agentList = [
  {
    id: 'pm',
    name: 'Project Manager Agent',
    role: 'Manager',
    provider: 'Gemini API',
    tools: ['Web browsing'],
    status: 'working',
    stepLimit: 20,
    tasksRun: 42,
    lastActive: '2 minutes ago',
  },
  {
    id: 'research',
    name: 'Research Agent',
    role: 'Research',
    provider: 'Gemini API',
    tools: ['Web browsing', 'Document writer'],
    status: 'working',
    stepLimit: 20,
    tasksRun: 38,
    lastActive: '2 minutes ago',
  },
  {
    id: 'browser',
    name: 'Browser Agent',
    role: 'Browser',
    provider: 'Gemini API',
    tools: ['Web browsing'],
    status: 'idle',
    stepLimit: 25,
    tasksRun: 61,
    lastActive: '6 minutes ago',
  },
  {
    id: 'analyst',
    name: 'Data Analyst Agent',
    role: 'Analysis',
    provider: 'Gemini API',
    tools: ['Document writer'],
    status: 'idle',
    stepLimit: 15,
    tasksRun: 27,
    lastActive: '18 minutes ago',
  },
  {
    id: 'document',
    name: 'Document Agent',
    role: 'Document',
    provider: 'Ollama (local)',
    tools: ['Document writer', 'File access'],
    status: 'idle',
    stepLimit: 15,
    tasksRun: 19,
    lastActive: '1 hour ago',
  },
  {
    id: 'email',
    name: 'Email Agent',
    role: 'Document',
    provider: 'Gemini API',
    tools: ['Email drafts'],
    status: 'paused',
    stepLimit: 10,
    tasksRun: 8,
    lastActive: '2 hours ago',
  },
]

export const taskList = [
  {
    id: 'rust-frameworks-report',
    title: 'Research the latest Rust frameworks',
    agent: 'Project Manager Agent',
    status: 'running',
    steps: '4 of 8',
    created: 'Today, 14:17',
  },
  {
    id: 'ai-coding-tools-deck',
    title: 'AI coding tools deck',
    agent: 'Project Manager Agent',
    status: 'running',
    steps: '2 of 6',
    created: 'Today, 13:05',
  },
  {
    id: 'price-comparison-scrape',
    title: 'Price comparison scrape',
    agent: 'Browser Agent',
    status: 'failed',
    steps: '4 of 9',
    created: 'Today, 11:42',
  },
  {
    id: 'weekly-inbox-summary',
    title: 'Weekly inbox summary',
    agent: 'Email Agent',
    status: 'completed',
    steps: '5 of 5',
    created: 'Today, 09:45',
  },
  {
    id: 'sales-dataset-analysis',
    title: 'Sales dataset analysis',
    agent: 'Data Analyst Agent',
    status: 'completed',
    steps: '7 of 7',
    created: 'Yesterday, 16:20',
  },
  {
    id: 'competitor-pricing-report',
    title: 'Competitor pricing report',
    agent: 'Research Agent',
    status: 'waiting',
    steps: '6 of 8',
    created: 'Yesterday, 15:02',
  },
  {
    id: 'release-notes-draft',
    title: 'Release notes draft',
    agent: 'Document Agent',
    status: 'completed',
    steps: '4 of 4',
    created: 'Yesterday, 10:11',
  },
  {
    id: 'supplier-portal-login',
    title: 'Supplier portal login check',
    agent: 'Browser Agent',
    status: 'failed',
    steps: '2 of 5',
    created: 'Mon, 08:30',
  },
]

export const workflows = [
  { id: 1, name: 'Weekly competitive scan', steps: 6, agent: 'Research Agent', lastRun: '3 days ago', schedule: 'Every Monday, 08:00' },
  { id: 2, name: 'Inbox triage and summary', steps: 5, agent: 'Email Agent', lastRun: 'Yesterday, 09:45', schedule: 'Weekdays, 09:30' },
  { id: 3, name: 'Price drop monitor', steps: 9, agent: 'Browser Agent', lastRun: 'Today, 11:42', schedule: 'Every 6 hours' },
  { id: 4, name: 'Release notes from commits', steps: 4, agent: 'Document Agent', lastRun: 'Yesterday, 10:11', schedule: 'Manual only' },
]

export const integrations = [
  { id: 'github', name: 'GitHub', desc: 'Read repositories and pull requests.', connected: true, account: 'sid-dev' },
  { id: 'gdrive', name: 'Google Drive', desc: 'Save generated documents to a chosen folder.', connected: true, account: 'sid@example.com' },
  { id: 'gmail', name: 'Gmail', desc: 'Draft replies for your review. Nothing is sent without approval.', connected: false, account: null },
  { id: 'slack', name: 'Slack', desc: 'Post task results to a channel.', connected: false, account: null },
  { id: 'notion', name: 'Notion', desc: 'Write reports into a database.', connected: false, account: null },
  { id: 'calendar', name: 'Calendar', desc: 'Read events and prepare agendas.', connected: false, account: null },
]

export const desktopFolders = [
  { path: 'C:\\Users\\sid\\Documents\\SkyPilot', access: 'Read and write', added: 'Added Mon, 10:04' },
  { path: 'C:\\Users\\sid\\Desktop\\Reports', access: 'Read and write', added: 'Added Mon, 10:05' },
  { path: 'C:\\Users\\sid\\Downloads', access: 'Read only', added: 'Added Tue, 08:47' },
]

export const desktopActions = [
  { id: 1, text: 'Wrote rust-frameworks-report.md to Documents\\SkyPilot', time: 'Today, 14:31', status: 'approved' },
  { id: 2, text: 'Read 12 files from Desktop\\Reports', time: 'Today, 12:02', status: 'approved' },
  { id: 3, text: 'Delete old-draft.md', time: 'Today, 12:10', status: 'denied' },
  { id: 4, text: 'Opened Notepad with release-notes-v0.3.md', time: 'Yesterday, 10:28', status: 'approved' },
]

export const searchResults = [
  {
    title: 'Framework one: documentation',
    desc: 'A short description of the framework appears here.',
  },
  {
    title: 'Framework two: getting started',
    desc: 'Version, license and last release are extracted from this page.',
    reading: true,
  },
  {
    title: 'Framework three: overview',
    desc: 'A short description of the framework appears here.',
  },
  {
    title: 'Framework four: guide',
    desc: 'A short description of the framework appears here.',
  },
  {
    title: 'Framework five: repository',
    desc: 'A short description of the framework appears here.',
  },
]
