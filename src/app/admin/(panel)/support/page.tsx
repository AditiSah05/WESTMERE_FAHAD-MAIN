import { requireModule } from '@/lib/server/auth'
import SupportProjectsView from '@/components/admin/support/SupportProjectsView'
import { getSupportProjectsOverview } from '@/lib/server/support-projects'

export const metadata = { title: 'Support & Projects' }
export const dynamic = 'force-dynamic'

export default async function Page() {
  await requireModule('support')
  const data = await getSupportProjectsOverview()

  return (
    <SupportProjectsView
      initialTickets={data.tickets}
      stats={data.stats}
      projects={data.projects}
      deadlines={data.deadlines}
      team={data.team}
    />
  )
}
