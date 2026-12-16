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

export const recentActivity = [
  {
    id: 1,
    text: 'Browser Agent opened 5 repository pages',
    time: '2 minutes ago',
    tone: 'running',
  },
  {
    id: 2,
    text: 'Approval needed: save report to Documents',
    time: '6 minutes ago',
    tone: 'warning',
  },
  {
    id: 3,
    text: 'Data Analyst Agent finished the comparison table',
    time: '18 minutes ago',
    tone: 'completed',
  },
  {
    id: 4,
    text: 'Price comparison scrape failed at step 4',
    time: '1 hour ago',
    tone: 'failed',
  },
  {
    id: 5,
    text: 'Email Agent drafted 3 replies',
    time: '2 hours ago',
    tone: 'completed',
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

export const documents = [
  { name: 'rust-frameworks-report.md', type: 'Markdown', size: '24 KB', date: 'Today, 14:31', task: 'Research the latest Rust frameworks' },
  { name: 'competitor-pricing.csv', type: 'CSV', size: '8 KB', date: 'Yesterday, 15:19', task: 'Competitor pricing report' },
  { name: 'weekly-inbox-summary.md', type: 'Markdown', size: '6 KB', date: 'Today, 09:52', task: 'Weekly inbox summary' },
  { name: 'sales-analysis.pdf', type: 'PDF', size: '112 KB', date: 'Yesterday, 16:44', task: 'Sales dataset analysis' },
  { name: 'release-notes-v0.3.md', type: 'Markdown', size: '4 KB', date: 'Yesterday, 10:26', task: 'Release notes draft' },
]

export const workflows = [
  { id: 1, name: 'Weekly competitive scan', steps: 6, agent: 'Research Agent', lastRun: '3 days ago', schedule: 'Every Monday, 08:00' },
  { id: 2, name: 'Inbox triage and summary', steps: 5, agent: 'Email Agent', lastRun: 'Yesterday, 09:45', schedule: 'Weekdays, 09:30' },
  { id: 3, name: 'Price drop monitor', steps: 9, agent: 'Browser Agent', lastRun: 'Today, 11:42', schedule: 'Every 6 hours' },
  { id: 4, name: 'Release notes from commits', steps: 4, agent: 'Document Agent', lastRun: 'Yesterday, 10:11', schedule: 'Manual only' },
]

export const memoryEntries = [
  { id: 1, agent: 'Research Agent', content: 'Prefers primary sources with version numbers and licenses noted explicitly.', date: 'Today, 14:22' },
  { id: 2, agent: 'Data Analyst Agent', content: 'Comparison tables should always include a "last verified" column.', date: 'Today, 13:58' },
  { id: 3, agent: 'Document Agent', content: 'House style: H2 headings, short paragraphs, no bullet lists longer than six items.', date: 'Yesterday, 16:50' },
  { id: 4, agent: 'Browser Agent', content: 'example.com search results are ordered by relevance; take the top five only.', date: 'Yesterday, 11:14' },
  { id: 5, agent: 'Project Manager Agent', content: 'Always route report writing through the Document Agent before saving.', date: 'Mon, 09:02' },
]

export const integrations = [
  { id: 'github', name: 'GitHub', desc: 'Read repositories and pull requests.', connected: true, account: 'sid-dev' },
  { id: 'gdrive', name: 'Google Drive', desc: 'Save generated documents to a chosen folder.', connected: true, account: 'sid@example.com' },
  { id: 'gmail', name: 'Gmail', desc: 'Draft replies for your review. Nothing is sent without approval.', connected: false, account: null },
  { id: 'slack', name: 'Slack', desc: 'Post task results to a channel.', connected: false, account: null },
  { id: 'notion', name: 'Notion', desc: 'Write reports into a database.', connected: false, account: null },
  { id: 'calendar', name: 'Calendar', desc: 'Read events and prepare agendas.', connected: false, account: null },
]

export const auditLog = [
  { id: 1, action: 'Approved form submission', target: 'example.com "Download the guide"', by: 'You', time: 'Today, 14:23', tone: 'approved' },
  { id: 2, action: 'Denied file deletion', target: 'Documents/old-draft.md', by: 'You', time: 'Today, 12:10', tone: 'denied' },
  { id: 3, action: 'Approved file write', target: 'Documents/rust-frameworks-report.md', by: 'You', time: 'Today, 11:55', tone: 'approved' },
  { id: 4, action: 'Agent created', target: 'Data Analyst Agent', by: 'You', time: 'Yesterday, 16:02', tone: 'neutral' },
  { id: 5, action: 'Denied payment action', target: 'checkout.example.com', by: 'You', time: 'Yesterday, 09:31', tone: 'denied' },
  { id: 6, action: 'Integration connected', target: 'GitHub (sid-dev)', by: 'You', time: 'Mon, 10:12', tone: 'neutral' },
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

export const marketplace = [
  { id: 1, name: 'Research Assistant', role: 'Research', desc: 'Finds primary sources, extracts facts with links and hands a summary to the analyst.', uses: '1.2k installs', tools: ['Web browsing', 'Document writer'] },
  { id: 2, name: 'Inbox Triage', role: 'Document', desc: 'Reads new mail, drafts replies and flags anything that needs your approval.', uses: '860 installs', tools: ['Email drafts'] },
  { id: 3, name: 'Price Monitor', role: 'Browser', desc: 'Checks product pages on a schedule and alerts you when a price drops.', uses: '740 installs', tools: ['Web browsing'] },
  { id: 4, name: 'Report Writer', role: 'Document', desc: 'Turns raw notes into a structured report and saves it where you choose.', uses: '690 installs', tools: ['Document writer', 'File access'] },
  { id: 5, name: 'Code Reviewer', role: 'Analysis', desc: 'Reads a diff, lists risks and suggests changes. Never pushes on its own.', uses: '510 installs', tools: ['Web browsing'] },
  { id: 6, name: 'Meeting Prep', role: 'Manager', desc: 'Collects agenda items from your documents and drafts a one-page brief.', uses: '380 installs', tools: ['Document writer'] },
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
