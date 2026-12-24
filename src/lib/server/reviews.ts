import 'server-only'
import { db } from './schema'

export type ReviewStatus = 'Published' | 'Pending' | 'Reported' | 'Hidden'

export type ReviewItem = {
  id: string
  customerName: string
  customerEmail: string
  avatarInitial?: string
  avatarBg?: string
  avatarUrl?: string
  productName: string
  productCategory: string
  rating: number
  title: string
  contentSnippet: string
  isVerified: boolean
  submittedDate: string
  status: ReviewStatus
}

export type RatingDistributionItem = {
  stars: number
  count: number
  pct: number
}

export type TopRatedProduct = {
  id: string
  name: string
  iconType: 'plane' | 'grid' | 'chart' | 'layers' | 'lightning'
  rating: number
  reviewsCount: number
}

export type AttentionItem = {
  id: string
  title: string
  description: string
  count: number
  type: 'reported' | 'pending' | 'hidden'
}

export type ReviewsOverview = {
  stats: {
    totalReviews: { label: string; value: number; subtext: string }
    avgRating: { label: string; value: string; stars: number }
    pendingApproval: { label: string; value: number; subtext: string }
    publishedReviews: { label: string; value: number; subtext: string }
    reportedReviews: { label: string; value: number; subtext: string }
    verifiedPurchases: { label: string; value: number; badge: string; subtext: string }
  }
  reviews: ReviewItem[]
  distribution: RatingDistributionItem[]
  ratingTrend: {
    months: string[]
    points: number[]
  }
  topRatedProducts: TopRatedProduct[]
  needsAttention: AttentionItem[]
}

/** Real PostgreSQL-backed Reviews overview from `shop_reviews` (zero demo/seed rows). */
export async function getReviewsOverview(): Promise<ReviewsOverview> {
  const { query } = await db()
  const rows = await query<{
    id: string
    customer_name: string
    customer_email: string
    product_id: string
    product_name: string
    product_category: string
    rating: number
    feedback: string
    status: string
    verified: boolean
  }>(
    `SELECT r.user_id || ':' || r.product_id AS id,
            COALESCE(NULLIF(u.name, ''), u.email) AS customer_name,
            u.email AS customer_email,
            p.id AS product_id,
            p.name AS product_name,
            p.category AS product_category,
            r.rating,
            r.feedback,
            r.status,
            EXISTS(SELECT 1 FROM shop_orders o WHERE o.user_id = r.user_id AND o.product_id = r.product_id AND o.payment_status = 'Paid') AS verified
     FROM shop_reviews r
     JOIN shop_users u ON u.id = r.user_id
     JOIN shop_products p ON p.id = r.product_id
     ORDER BY (r.status = 'Pending') DESC`,
  )

  const reviews: ReviewItem[] = rows.map((r) => {
    const words = r.customer_name.trim().split(/\s+/).filter(Boolean)
    const initial = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase() : (words[0]?.[0] ?? 'U').toUpperCase()
    const status: ReviewStatus = r.status === 'Published' ? 'Published' : r.status === 'Rejected' || r.status === 'Hidden' ? 'Hidden' : 'Pending'
    return {
      id: r.id,
      customerName: r.customer_name,
      customerEmail: r.customer_email,
      avatarInitial: initial,
      avatarBg: 'bg-blue-100 text-blue-700',
      productName: r.product_name,
      productCategory: r.product_category,
      rating: r.rating,
      title: `${r.rating}★ review for ${r.product_name}`,
      contentSnippet: r.feedback || 'No written comment.',
      isVerified: r.verified,
      submittedDate: 'Recorded',
      status,
    }
  })

  const total = reviews.length
  const avg = total ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / total) * 10) / 10 : 0
  const pending = reviews.filter((r) => r.status === 'Pending').length
  const published = reviews.filter((r) => r.status === 'Published').length
  const hidden = reviews.filter((r) => r.status === 'Hidden').length
  const verified = reviews.filter((r) => r.isVerified).length

  const distribution: RatingDistributionItem[] = [5, 4, 3, 2, 1].map((stars) => {
    const count = reviews.filter((r) => r.rating === stars).length
    return { stars, count, pct: total ? Math.round((count / total) * 1000) / 10 : 0 }
  })

  return {
    stats: {
      totalReviews: { label: 'Total Reviews', value: total, subtext: 'All customer reviews' },
      avgRating: { label: 'Average Rating', value: `${avg} / 5`, stars: Math.round(avg) },
      pendingApproval: { label: 'Pending Approval', value: pending, subtext: 'Awaiting moderation' },
      publishedReviews: { label: 'Published Reviews', value: published, subtext: 'Visible on public site' },
      reportedReviews: { label: 'Reported Reviews', value: 0, subtext: 'Customer-reported reviews' },
      verifiedPurchases: { label: 'Verified Purchases', value: verified, badge: total ? `${Math.round((verified / total) * 100)}%` : '0%', subtext: 'From paid orders' },
    },
    reviews,
    distribution,
    ratingTrend: { months: ['Current'], points: [avg] },
    topRatedProducts: [],
    needsAttention: [
      { id: 'att_pending', title: `${pending} Pending approvals`, description: 'Reviews waiting for your review', count: pending, type: 'pending' },
      { id: 'att_hidden', title: `${hidden} Hidden reviews`, description: 'Not visible on public site', count: hidden, type: 'hidden' },
    ],
  }
}
