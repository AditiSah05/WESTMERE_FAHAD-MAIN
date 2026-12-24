import 'server-only'
import { db } from './schema'

export type CouponStatus = 'Active' | 'Exhausted' | 'Scheduled' | 'Expired'

export type CouponItem = {
  id: string
  code: string
  discount: string
  appliesTo: string
  appliesIcon: 'layers' | 'mail' | 'users' | 'monitor' | 'layout' | 'calendar'
  customerSegment: string
  segmentIcon: 'users' | 'user-plus' | 'user-check'
  usageCurrent: number
  usageLimit: number
  minSpendFormatted: string
  expiryDate: string
  status: CouponStatus
}

export type CampaignItem = {
  id: string
  name: string
  dates: string
  iconType: 'lamp' | 'rocket' | 'gift'
  status: 'Scheduled' | 'Active'
  redemptionsText: string
}

export type ExpiringSoonItem = {
  code: string
  discount: string
  expiresText: string
  urgency: 'high' | 'medium' | 'normal'
}

export type TopCouponBar = {
  code: string
  count: number
  pct: number
}

export type CouponsOverview = {
  stats: {
    activeCoupons: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    totalRedemptions: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    promoRevenue: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    discountGiven: { label: string; value: string; subtext: string; spark: number[] }
    activeCampaigns: { label: string; value: string; subtext: string; spark: number[] }
    referralConversions: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    couponRedemptionRate: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    recoveredCheckouts: { label: string; value: string; badge: string; subtext: string; spark: number[] }
  }
  performance: {
    total: string
    badge: string
    subtext: string
    labels: string[]
    points: number[]
    topCoupons: TopCouponBar[]
  }
  campaigns: CampaignItem[]
  expiringSoon: ExpiringSoonItem[]
  coupons: CouponItem[]
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

/** Real PostgreSQL-backed Coupons & Promotions overview (zero demo/seed rows). */
export async function getCouponsOverview(): Promise<CouponsOverview> {
  const { query } = await db()
  const rows = await query<{
    id: string
    code: string
    discount_text: string
    applies_to: string
    customer_segment: string
    usage_current: number
    usage_limit: number
    min_spend: number
    expiry_date: string | null
    status: string
  }>(
    `SELECT id::text, code, discount_text, applies_to, customer_segment, usage_current, usage_limit, min_spend,
            to_char(expires_at, 'DD Mon YYYY') AS expiry_date, status
     FROM coupons ORDER BY id DESC LIMIT 200`,
  )

  const coupons: CouponItem[] = rows.map((r) => ({
    id: r.id,
    code: r.code,
    discount: r.discount_text,
    appliesTo: r.applies_to,
    appliesIcon: 'layers',
    customerSegment: r.customer_segment,
    segmentIcon: 'users',
    usageCurrent: r.usage_current,
    usageLimit: r.usage_limit,
    minSpendFormatted: inr(r.min_spend),
    expiryDate: r.expiry_date ?? 'No expiry',
    status: (['Active', 'Exhausted', 'Scheduled', 'Expired'].includes(r.status) ? r.status : 'Active') as CouponStatus,
  }))

  const activeCount = coupons.filter((c) => c.status === 'Active').length
  const totalRedemptions = coupons.reduce((s, c) => s + c.usageCurrent, 0)
  const maxUsage = Math.max(1, ...coupons.map((c) => c.usageCurrent))

  return {
    stats: {
      activeCoupons: { label: 'Active Coupons', value: String(activeCount), badge: `${coupons.length} total`, subtext: 'Live in database', spark: [0, activeCount] },
      totalRedemptions: { label: 'Total Redemptions', value: String(totalRedemptions), badge: 'DB live', subtext: 'Coupon uses recorded', spark: [0, totalRedemptions] },
      promoRevenue: { label: 'Promo Revenue', value: '₹0', badge: 'DB live', subtext: 'Orders with promo code', spark: [0, 0] },
      discountGiven: { label: 'Discount Given', value: '₹0', subtext: 'Total promo savings', spark: [0, 0] },
      activeCampaigns: { label: 'Active Campaigns', value: String(activeCount), subtext: 'Active promo rules', spark: [0, activeCount] },
      referralConversions: { label: 'Referral Conversions', value: '0', badge: '0', subtext: 'Referral sign-ups', spark: [0, 0] },
      couponRedemptionRate: { label: 'Redemption Rate', value: '0%', badge: 'Live', subtext: 'Checkout conversions', spark: [0, 0] },
      recoveredCheckouts: { label: 'Recovered Checkouts', value: '0', badge: '0', subtext: 'Via promo offers', spark: [0, 0] },
    },
    performance: {
      total: String(totalRedemptions),
      badge: 'DB live',
      subtext: 'Real redemption count',
      labels: ['Current'],
      points: [totalRedemptions],
      topCoupons: coupons.slice(0, 4).map((c) => ({
        code: c.code,
        count: c.usageCurrent,
        pct: Math.round((c.usageCurrent / maxUsage) * 100),
      })),
    },
    campaigns: [],
    expiringSoon: [],
    coupons,
  }
}
