import 'server-only'
import { db } from './schema'

export type CustomerStatus = 'Active' | 'Pending Verification' | 'Inactive' | 'Blocked'

export type Customer = {
  id: string
  custId: string
  name: string
  initials: string
  avatarColor: string
  email: string
  phone: string
  joined: string
  totalOrders: number
  totalSpent: number
  lastPurchase: string
  status: CustomerStatus
  subscription: string | null
  lastLogin: string
  emailVerified: boolean
  company: string
  country: string
  tags: string[]
  internalNotes: string
}

export type StatSpark = {
  values: number[]
  color: string
}

export type CustomerStatCard = {
  label: string
  value: string
  numericValue: number
  badge: string
  subtext: string
  spark: number[]
  sparkColor: string
  iconType: 'users' | 'userPlus' | 'checkCircle' | 'coins' | 'rupee' | 'repeat' | 'layers' | 'userMinus'
  accent: 'blue' | 'amber' | 'green' | 'gold' | 'rose' | 'purple' | 'cyan' | 'red'
  badgeType: 'green' | 'red'
}

export type GrowthPoint = {
  label: string
  value: number
  customersFormatted: string
}

export type CustomerSegment = {
  label: string
  value: number
  pct: string
  color: string
}

export type CustomerActivityItem = {
  id: string
  type: 'order' | 'register' | 'sub_new' | 'sub_renew' | 'download'
  text: string
  highlight?: string
  time: string
  icon: 'user' | 'userPlus' | 'cart' | 'repeat' | 'download'
  color: 'emerald' | 'purple' | 'cyan' | 'amber' | 'blue'
}

export type ShopCustomersOverview = {
  stats: {
    totalCustomers: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    newCustomers: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    activeCustomers: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    payingCustomers: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    totalRevenue: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    repeatCustomers: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    activeSubscribers: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    inactiveCustomers: { label: string; value: string; badge: string; subtext: string; spark: number[] }
  }
  growth: {
    period: string
    currentTotal: string
    growthBadge: string
    points: GrowthPoint[]
  }
  segments: CustomerSegment[]
  activities: CustomerActivityItem[]
  customers: Customer[]
  counts: {
    all: number
    newCount: number
    activeCount: number
    payingCount: number
    repeatCount: number
    subscribersCount: number
    inactiveCount: number
    blockedCount: number
  }
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

/** Real PostgreSQL-backed Shop Customers overview (zero demo/seed rows). */
export async function getShopCustomersOverview(): Promise<ShopCustomersOverview> {
  const { query } = await db()
  const rows = await query<{
    id: string
    cust_id: string
    name: string
    email: string
    phone: string
    joined: string
    status: string
    company: string
    country: string
    subscription_tier: string
    internal_notes: string
    tags: string
    email_verified: boolean
    last_login: string | null
    total_orders: number
    total_spent: number
    last_purchase: string | null
  }>(
    `SELECT u.id::text AS id,
            COALESCE(NULLIF(u.cust_id, ''), '#C-' || substr(u.id::text, 1, 6)) AS cust_id,
            COALESCE(NULLIF(u.name, ''), u.email) AS name,
            u.email,
            COALESCE(p.phone, '') AS phone,
            to_char(u.created_at, 'DD Mon YYYY') AS joined,
            u.status,
            COALESCE(p.company, '') AS company,
            COALESCE(p.country, 'India') AS country,
            u.subscription_tier,
            u.internal_notes,
            u.tags,
            u.email_verified,
            to_char(u.last_login_at, 'DD Mon YYYY, HH24:MI') AS last_login,
            count(o.id)::int AS total_orders,
            COALESCE(sum(o.amount) FILTER (WHERE o.payment_status = 'Paid'), 0)::int AS total_spent,
            to_char(max(o.created_at), 'DD Mon YYYY') AS last_purchase
     FROM shop_users u
     LEFT JOIN shop_profiles p ON p.user_id = u.id
     LEFT JOIN shop_orders o ON o.user_id = u.id
     GROUP BY u.id, p.phone, p.company, p.country
     ORDER BY u.created_at DESC
     LIMIT 300`,
  )

  const customers: Customer[] = rows.map((r) => {
    const words = r.name.trim().split(/\s+/).filter(Boolean)
    const initials = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase() : (words[0]?.[0] ?? 'U').toUpperCase()
    const status: CustomerStatus =
      r.status === 'suspended' || r.status === 'blocked'
        ? 'Blocked'
        : !r.email_verified
          ? 'Pending Verification'
          : r.total_orders > 0
            ? 'Active'
            : 'Inactive'
    return {
      id: r.id,
      custId: r.cust_id,
      name: r.name,
      initials,
      avatarColor: 'bg-blue-100 text-blue-700',
      email: r.email,
      phone: r.phone || '—',
      joined: r.joined,
      totalOrders: r.total_orders,
      totalSpent: r.total_spent,
      lastPurchase: r.last_purchase ?? '—',
      status,
      subscription: r.subscription_tier || null,
      lastLogin: r.last_login ?? '—',
      emailVerified: r.email_verified,
      company: r.company || '—',
      country: r.country || 'India',
      tags: r.tags ? r.tags.split(',').map((t) => t.trim()).filter(Boolean) : ['Customer'],
      internalNotes: r.internal_notes || '',
    }
  })

  const total = customers.length
  const activeCount = customers.filter((c) => c.status === 'Active').length
  const payingCount = customers.filter((c) => c.totalSpent > 0).length
  const repeatCount = customers.filter((c) => c.totalOrders >= 2).length
  const subscribersCount = customers.filter((c) => Boolean(c.subscription)).length
  const blockedCount = customers.filter((c) => c.status === 'Blocked').length
  const inactiveCount = customers.filter((c) => c.status === 'Inactive').length
  const totalRev = customers.reduce((s, c) => s + c.totalSpent, 0)

  return {
    stats: {
      totalCustomers: { label: 'Total Customers', value: String(total), badge: 'DB live', subtext: 'Registered accounts', spark: [0, total] },
      newCustomers: { label: 'New Customers', value: String(total), badge: 'Live', subtext: 'Recent sign-ups', spark: [0, total] },
      activeCustomers: { label: 'Active Customers', value: String(activeCount), badge: total ? `${Math.round((activeCount / total) * 100)}%` : '0%', subtext: 'Verified active accounts', spark: [0, activeCount] },
      payingCustomers: { label: 'Paying Customers', value: String(payingCount), badge: total ? `${Math.round((payingCount / total) * 100)}%` : '0%', subtext: 'With ≥1 paid order', spark: [0, payingCount] },
      totalRevenue: { label: 'Total Revenue', value: inr(totalRev), badge: 'DB live', subtext: 'Paid customer orders', spark: [0, totalRev] },
      repeatCustomers: { label: 'Repeat Customers', value: String(repeatCount), badge: total ? `${Math.round((repeatCount / total) * 100)}%` : '0%', subtext: '2+ orders', spark: [0, repeatCount] },
      activeSubscribers: { label: 'Active Subscriptions', value: String(subscribersCount), badge: 'Live', subtext: 'Subscribed accounts', spark: [0, subscribersCount] },
      inactiveCustomers: { label: 'Inactive Customers', value: String(inactiveCount), badge: 'Live', subtext: 'No orders yet', spark: [0, inactiveCount] },
    },
    growth: {
      period: 'Current',
      currentTotal: String(total),
      growthBadge: 'DB live',
      points: [{ label: 'Current', value: total, customersFormatted: String(total) }],
    },
    segments: [
      { label: 'Active', value: activeCount, pct: total ? `${Math.round((activeCount / total) * 100)}%` : '0%', color: '#10b981' },
      { label: 'Repeat', value: repeatCount, pct: total ? `${Math.round((repeatCount / total) * 100)}%` : '0%', color: '#3b82f6' },
      { label: 'Inactive', value: inactiveCount, pct: total ? `${Math.round((inactiveCount / total) * 100)}%` : '0%', color: '#94a3b8' },
    ],
    activities: [],
    customers,
    counts: {
      all: total,
      newCount: total,
      activeCount,
      payingCount,
      repeatCount,
      subscribersCount,
      inactiveCount,
      blockedCount,
    },
  }
}

export const getCustomersOverview = getShopCustomersOverview
