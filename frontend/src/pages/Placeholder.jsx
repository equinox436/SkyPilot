import { Card, PageHeader } from '../components/ui.jsx'

export default function Placeholder() {
  return (
    <div className="px-8 py-7">
      <PageHeader
        title="Coming soon"
        subtitle="This screen is scheduled for a later phase of the SkyPilot plan."
      />
      <Card className="px-6 py-6 text-[14.5px] text-slate-600">
        The four MVP screens built so far are the Dashboard, Create Agent, Task
        detail and Browser Control. Everything else lands as the roadmap phases
        are delivered.
      </Card>
    </div>
  )
}
