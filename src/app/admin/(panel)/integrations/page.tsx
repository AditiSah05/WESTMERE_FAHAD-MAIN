import { requireModule } from '@/lib/server/auth'
import IntegrationsView from '@/components/admin/integrations/IntegrationsView'
import { getIntegrationsOverview } from '@/lib/server/integrations-crm'

export const metadata = { title: 'Integrations & APIs | Westmere Admin' }
export const dynamic = 'force-dynamic'

export default async function Page() {
  await requireModule('integrations')
  const data = await getIntegrationsOverview()

  return (
    <IntegrationsView
      initialStats={data.stats}
      initialServices={data.services}
      initialWebhooks={data.webhooks}
      initialApiKeys={data.apiKeys}
      initialLogs={data.logs}
    />
  )
}
