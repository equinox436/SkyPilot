import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Sidebar from './components/Sidebar.jsx'
import Dashboard from './pages/Dashboard.jsx'
import CreateAgent from './pages/CreateAgent.jsx'
import TaskDetail from './pages/TaskDetail.jsx'
import BrowserControl from './pages/BrowserControl.jsx'
import Placeholder from './pages/Placeholder.jsx'

export default function App() {
  const location = useLocation()

  return (
    <div className="flex h-full">
      <Sidebar key={location.pathname} />
      <main className="flex-1 overflow-y-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/agents/new" element={<CreateAgent />} />
          <Route
            path="/tasks/rust-frameworks-report"
            element={<TaskDetail />}
          />
          <Route path="/computer/browser" element={<BrowserControl />} />
          <Route path="*" element={<Placeholder />} />
        </Routes>
      </main>
    </div>
  )
}
