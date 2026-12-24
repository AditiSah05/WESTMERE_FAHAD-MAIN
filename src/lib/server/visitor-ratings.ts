import 'server-only'
import { db } from './schema'

export type VisitorRating = {
  id: string
  visitorName: string
  visitorAvatar: string
  avatarBg: string
  avatarText: string
  rating: number
  feedback: string
  submissionDate: string
  time: string
  device: 'Desktop' | 'Mobile' | 'Tablet'
  visibility: 'visible' | 'hidden'
  flagged: boolean
  reported: boolean
  category: string
  ipMasked: string
}

export type VisitorRatingsStats = {
  totalRatings: number
  totalGrowth: string
  averageRating: number
  todayRatings: number
  todaySubtitle: string
  positiveRatings: number
  positivePercent: string
  positiveSubtitle: string
  negativeRatings: number
  negativePercent: string
  negativeSubtitle: string
  uniqueVisitorsRated: number
  uniquePercent: string
}

export type RatingDistributionItem = { stars: number; count: number; percentage: number }
export type RatingTrendPoint = { date: string; score: number }
export type SentimentBreakdown = {
  positiveCount: number
  positivePercent: number
  neutralCount: number
  neutralPercent: number
  negativeCount: number
  negativePercent: number
}
export type LatestFeedbackItem = {
  id: string
  avatar: string
  avatarBg: string
  avatarText: string
  feedback: string
  date: string
  rating: number
}
export type WidgetSettings = {
  collectionEnabled: boolean
  showOnHomepage: boolean
  showVisitorFaces: boolean
  showAverageRating: boolean
  showTotalRatingCount: boolean
  showStarDistribution: boolean
  showLatestRatings: boolean
  showFeedbackMessages: boolean
  displayStyle: string
  widgetPosition: string
  maxAvatars: number
}
export type SubmissionSettings = {
  onePerDay: boolean
  allowAnonymous: boolean
  allowFeedback: boolean
  characterLimit: number
  showConfirmation: boolean
  spamProtection: boolean
  enableCaptcha: boolean
}
export type ModerationSummary = { flaggedCount: number; hiddenCount: number; reportedCount: number }
export type ActivityLogItem = { id: string; type: 'submit' | 'hide' | 'restore' | 'settings'; title: string; timestamp: string }

/** Real PostgreSQL-backed Visitor Ratings from `site_ratings` (zero demo/seed rows). */
export async function getVisitorRatingsOverview() {
  const { query } = await db()
  const rows = await query<{ id: string; score: number; date: string; time: string; today: boolean }>(
    `SELECT id::text, score, to_char(created_at, 'DD Mon YYYY') AS date, to_char(created_at, 'HH12:MI AM') AS time, created_at::date = current_date AS today
     FROM site_ratings ORDER BY id DESC LIMIT 200`,
  )

  const ratings: VisitorRating[] = rows.map((r) => ({
    id: `VR-${r.id}`,
    visitorName: `Visitor #${r.id}`,
    visitorAvatar: 'V',
    avatarBg: 'bg-blue-100',
    avatarText: 'text-blue-700',
    rating: r.score,
    feedback: `${r.score}/5 site rating`,
    submissionDate: r.date,
    time: r.time,
    device: 'Desktop',
    visibility: 'visible',
    flagged: false,
    reported: false,
    category: 'Website Experience',
    ipMasked: '—',
  }))

  const total = ratings.length
  const avg = total ? Math.round((ratings.reduce((s, r) => s + r.rating, 0) / total) * 10) / 10 : 0
  const pos = ratings.filter((r) => r.rating >= 4).length
  const neu = ratings.filter((r) => r.rating === 3).length
  const neg = ratings.filter((r) => r.rating <= 2).length
  const todayCount = rows.filter((r) => r.today).length

  const stats: VisitorRatingsStats = {
    totalRatings: total,
    totalGrowth: 'DB live',
    averageRating: avg,
    todayRatings: todayCount,
    todaySubtitle: 'Submitted today',
    positiveRatings: pos,
    positivePercent: total ? `${Math.round((pos / total) * 1000) / 10}%` : '0%',
    positiveSubtitle: '4–5 star ratings',
    negativeRatings: neg,
    negativePercent: total ? `${Math.round((neg / total) * 1000) / 10}%` : '0%',
    negativeSubtitle: '1–2 star ratings',
    uniqueVisitorsRated: total,
    uniquePercent: total ? '100% of total ratings' : '0%',
  }

  const distribution: RatingDistributionItem[] = [5, 4, 3, 2, 1].map((stars) => {
    const count = ratings.filter((r) => r.rating === stars).length
    return { stars, count, percentage: total ? Math.round((count / total) * 1000) / 10 : 0 }
  })

  const sentiment: SentimentBreakdown = {
    positiveCount: pos,
    positivePercent: total ? Math.round((pos / total) * 1000) / 10 : 0,
    neutralCount: neu,
    neutralPercent: total ? Math.round((neu / total) * 1000) / 10 : 0,
    negativeCount: neg,
    negativePercent: total ? Math.round((neg / total) * 1000) / 10 : 0,
  }

  const widgetSettings: WidgetSettings = {
    collectionEnabled: true,
    showOnHomepage: true,
    showVisitorFaces: true,
    showAverageRating: true,
    showTotalRatingCount: true,
    showStarDistribution: false,
    showLatestRatings: true,
    showFeedbackMessages: true,
    displayStyle: 'Visitor Faces Display',
    widgetPosition: 'Homepage Section',
    maxAvatars: 8,
  }

  const submissionSettings: SubmissionSettings = {
    onePerDay: true,
    allowAnonymous: true,
    allowFeedback: true,
    characterLimit: 300,
    showConfirmation: true,
    spamProtection: true,
    enableCaptcha: false,
  }

  return {
    ratings,
    stats,
    distribution,
    trends: [{ date: 'Current', score: avg }] as RatingTrendPoint[],
    sentiment,
    feedback: [] as LatestFeedbackItem[],
    widgetSettings,
    submissionSettings,
    moderation: { flaggedCount: 0, hiddenCount: 0, reportedCount: 0 } as ModerationSummary,
    activities: [] as ActivityLogItem[],
  }
}
