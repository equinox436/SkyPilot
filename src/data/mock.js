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
