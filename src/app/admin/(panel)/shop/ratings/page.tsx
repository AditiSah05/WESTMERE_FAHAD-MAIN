import { requireModule } from '@/lib/server/auth'
import VisitorRatingsView from '@/components/admin/ratings/VisitorRatingsView'
import { getVisitorRatingsOverview } from '@/lib/server/visitor-ratings'

export const metadata = { title: 'Visitor ratings' }
export const dynamic = 'force-dynamic'

export default async function Page() {
  await requireModule('reviews')
  const data = await getVisitorRatingsOverview()

  return (
    <VisitorRatingsView
      initialRatings={data.ratings}
      stats={data.stats}
      distribution={data.distribution}
      trends={data.trends}
      sentiment={data.sentiment}
      feedback={data.feedback}
      widgetSettings={data.widgetSettings}
      submissionSettings={data.submissionSettings}
      moderation={data.moderation}
      activities={data.activities}
    />
  )
}
