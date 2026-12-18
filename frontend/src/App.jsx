import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthContext.jsx'
import Sidebar from './components/Sidebar.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Agents from './pages/Agents.jsx'
import CreateAgent from './pages/CreateAgent.jsx'
import Marketplace from './pages/Marketplace.jsx'
import TasksList from './pages/TasksList.jsx'
import TaskDetail from './pages/TaskDetail.jsx'
import BrowserControl from './pages/BrowserControl.jsx'
import DesktopControl from './pages/DesktopControl.jsx'
import ActivityHistory from './pages/ActivityHistory.jsx'
import Workflows from './pages/Workflows.jsx'
import Memory from './pages/Memory.jsx'
import Integrations from './pages/Integrations.jsx'
import Documents from './pages/Documents.jsx'
import Settings from './pages/Settings.jsx'
import Login from './pages/Login.jsx'
import Register from './pages/Register.jsx'
import Placeholder from './pages/Placeholder.jsx'

function Loading() {
  const { offline } = useAuth()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3.5 bg-slate-50">
      <span className="h-7 w-7 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      {offline ? (
        <p className="text-[14px] text-slate-500">
          Can&apos;t reach the SkyPilot backend — keeping your session and
          retrying…
        </p>
      ) : null}
    </div>
  )
}

/** Gate: unauthenticated visitors are sent to /login. */
function Protected({ children }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <Loading />
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  return children
}

function Shell() {
  const location = useLocation()
  return (
    <div className="flex h-full">
      <Sidebar key={location.pathname} />
      <main className="flex-1 overflow-y-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />

          <Route path="/agents" element={<Agents />} />
          <Route path="/agents/new" element={<CreateAgent />} />
          <Route path="/agents/marketplace" element={<Marketplace />} />

          <Route path="/tasks" element={<TasksList />} />
          <Route path="/tasks/:taskId" element={<TaskDetail />} />

          <Route path="/computer/browser" element={<BrowserControl />} />
          <Route path="/computer/desktop" element={<DesktopControl />} />
          <Route path="/computer/activity" element={<ActivityHistory />} />

          <Route path="/workflows" element={<Workflows />} />
          <Route path="/memory" element={<Memory />} />
          <Route path="/integrations" element={<Integrations />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/settings" element={<Settings />} />

          <Route path="*" element={<Placeholder />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/*"
          element={
            <Protected>
              <Shell />
            </Protected>
          }
        />
      </Routes>
    </AuthProvider>
  )
}
