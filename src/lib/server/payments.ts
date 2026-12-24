import 'server-only'
import { db } from './schema'

export type TransactionStatus = 'Successful' | 'Pending' | 'Refunded' | 'Failed'
export type PaymentGatewayType = 'Razorpay' | 'Stripe'
export type PaymentMethodType = 'UPI' | 'Card' | 'Net Banking'

export type Transaction = {
  id: string
  orderId: string
  customer: string
  product: string
  gateway: PaymentGatewayType
  method: PaymentMethodType
  grossAmount: number
  grossFormatted: string
  fee: number
  feeFormatted: string
  netAmount: number
  netFormatted: string
  status: TransactionStatus
  date: string
}

export type GatewayStat = {
  name: PaymentGatewayType
  status: 'Connected' | 'Disconnected'
  processed: number
  processedFormatted: string
  successCount: number
  failedCount: number
}

export type PendingSettlement = {
  gateway: PaymentGatewayType
  amountFormatted: string
  expectedDate: string
}

export type RecentRefund = {
  orderId: string
  customer: string
  amountFormatted: string
  date: string
}

export type ExpenseCategoryItem = {
  category: string
  pct: number
  color: string
}

export type PaymentsOverview = {
  stats: {
    totalRevenue: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    netRevenue: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    pendingPayments: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    failedTransactions: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    totalRefunds: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    totalBusinessExpenses: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    gatewayFees: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    pendingSettlements: { label: string; value: string; badge: string; subtext: string; spark: number[] }
  }
  revenueOverview: {
    revenue: string
    revBadge: string
    expenses: string
    expBadge: string
    netProfit: string
    profitBadge: string
    labels: string[]
    revPoints: number[]
    expPoints: number[]
  }
  serviceBreakdown: {
    totalRevenueFormatted: string
    items: { name: string; pct: number; color: string }[]
  }
  gateways: GatewayStat[]
  transactions: Transaction[]
  pendingSettlements: {
    totalFormatted: string
    countText: string
    items: PendingSettlement[]
  }
  recentRefunds: {
    totalFormatted: string
    countText: string
    items: RecentRefund[]
  }
  expenseOverview: {
    totalFormatted: string
    totalShort: string
    items: ExpenseCategoryItem[]
  }
  taxGstSummary: {
    gstCollected: string
    gstInputCredit: string
    taxableRevenue: string
    gstPayable: string
  }
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export type PaymentFilter = {
  status?: string
  method?: string
  q?: string
  from?: string
  to?: string
}

export type PaymentRecord = {
  id: string
  invoiceNumber: string
  customer: string
  email: string
  orderId: string
  amount: number
  method: string
  reference: string
  status: 'pending' | 'received' | 'failed'
  paidAt: string
  createdAt: string
}

/** Server-side filtered payment records from PostgreSQL (excluding soft-deleted rows). */
export async function listPayments(filter: PaymentFilter = {}): Promise<PaymentRecord[]> {
  const { query } = await db()
  const where: string[] = ['p.deleted_at IS NULL']
  const params: unknown[] = []

  if (filter.status && ['pending', 'received', 'failed'].includes(filter.status)) {
    params.push(filter.status)
    where.push(`p.status = $${params.length}`)
  }
  if (filter.method && filter.method !== 'All') {
    params.push(filter.method)
    where.push(`p.method = $${params.length}`)
  }
  if (filter.from && /^\d{4}-\d{2}-\d{2}$/.test(filter.from)) {
    params.push(filter.from)
    where.push(`p.created_at >= $${params.length}::date`)
  }
  if (filter.to && /^\d{4}-\d{2}-\d{2}$/.test(filter.to)) {
    params.push(filter.to)
    where.push(`p.created_at < ($${params.length}::date + interval '1 day')`)
  }
  if (filter.q && filter.q.trim()) {
    params.push(`%${filter.q.trim()}%`)
    const idx = params.length
    where.push(`(p.client_name ILIKE $${idx} OR p.reference ILIKE $${idx} OR COALESCE(u.email, '') ILIKE $${idx} OR COALESCE(i.number, '') ILIKE $${idx})`)
  }

  return query<PaymentRecord>(
    `SELECT p.id::text AS id,
            COALESCE(i.number, 'INV-' || p.id) AS "invoiceNumber",
            COALESCE(NULLIF(p.client_name, ''), NULLIF(u.name, ''), u.email, 'Direct Client') AS customer,
            COALESCE(u.email, '') AS email,
            CASE WHEN p.order_id IS NOT NULL THEN '#WM-' || p.order_id ELSE 'Manual' END AS "orderId",
            p.amount::int AS amount,
            p.method,
            p.reference,
            p.status,
            COALESCE(to_char(p.paid_at, 'YYYY-MM-DD'), '') AS "paidAt",
            to_char(p.created_at, 'YYYY-MM-DD') AS "createdAt"
     FROM payments p
     LEFT JOIN shop_users u ON u.id = p.customer_id
     LEFT JOIN invoices i ON i.payment_id = p.id
     WHERE ${where.join(' AND ')}
     ORDER BY p.id DESC
     LIMIT 500`,
    params,
  )
}

function mapMethod(m: string): PaymentMethodType {
  if (m === 'Card') return 'Card'
  if (m === 'Net Banking' || m === 'Bank Transfer') return 'Net Banking'
  return 'UPI'
}

function mapStatus(s: string): TransactionStatus {
  if (s === 'received' || s === 'Paid') return 'Successful'
  if (s === 'failed' || s === 'Failed') return 'Failed'
  if (s === 'Refunded' || s === 'Partially Refunded') return 'Refunded'
  return 'Pending'
}

/** Real PostgreSQL-backed Payments & Finance overview (zero demo/seed rows). */
export async function getPaymentsOverview(): Promise<PaymentsOverview> {
  const { query } = await db()

  const [payAgg] = await query<{
    received_sum: string
    received_count: string
    pending_sum: string
    pending_count: string
    failed_sum: string
    failed_count: string
    total_count: string
  }>(
    `SELECT
       COALESCE(SUM(amount) FILTER (WHERE status = 'received'), 0)::text AS received_sum,
       count(*) FILTER (WHERE status = 'received')::text AS received_count,
       COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0)::text AS pending_sum,
       count(*) FILTER (WHERE status = 'pending')::text AS pending_count,
       COALESCE(SUM(amount) FILTER (WHERE status = 'failed'), 0)::text AS failed_sum,
       count(*) FILTER (WHERE status = 'failed')::text AS failed_count,
       count(*)::text AS total_count
     FROM payments
     WHERE deleted_at IS NULL`,
  )

  const [orderAgg] = await query<{
    paid_sum: string
    paid_count: string
    pending_sum: string
    pending_count: string
    failed_sum: string
    failed_count: string
    refund_sum: string
    refund_count: string
  }>(
    `SELECT
       COALESCE(SUM(amount) FILTER (WHERE payment_status = 'Paid'), 0)::text AS paid_sum,
       count(*) FILTER (WHERE payment_status = 'Paid')::text AS paid_count,
       COALESCE(SUM(amount) FILTER (WHERE payment_status = 'Pending'), 0)::text AS pending_sum,
       count(*) FILTER (WHERE payment_status = 'Pending')::text AS pending_count,
       COALESCE(SUM(amount) FILTER (WHERE payment_status = 'Failed'), 0)::text AS failed_sum,
       count(*) FILTER (WHERE payment_status = 'Failed')::text AS failed_count,
       COALESCE(SUM(amount) FILTER (WHERE payment_status IN ('Refunded', 'Partially Refunded')), 0)::text AS refund_sum,
       count(*) FILTER (WHERE payment_status IN ('Refunded', 'Partially Refunded'))::text AS refund_count
     FROM shop_orders`,
  )

  const [expAgg] = await query<{ total: string }>(
    `SELECT COALESCE(SUM(amount), 0)::text AS total FROM expenses WHERE deleted_at IS NULL`,
  )

  const expCats = await query<{ category: string; total: string }>(
    `SELECT category, COALESCE(SUM(amount), 0)::text AS total FROM expenses WHERE deleted_at IS NULL GROUP BY category ORDER BY SUM(amount) DESC`,
  )

  const dbPayments = await listPayments()
  const dbOrders = await query<{
    id: string
    customer: string
    product: string
    method: string
    amount: number
    status: string
    date: string
  }>(
    `SELECT o.id::text AS id,
            COALESCE(NULLIF(u.name, ''), u.email) AS customer,
            p.name AS product,
            o.method,
            o.amount,
            o.payment_status AS status,
            to_char(o.created_at, 'YYYY-MM-DD') AS date
     FROM shop_orders o
     JOIN shop_users u ON u.id = o.user_id
     JOIN shop_products p ON p.id = o.product_id
     ORDER BY o.id DESC
     LIMIT 100`,
  )

  const transactions: Transaction[] = [
    ...dbPayments.map((p) => ({
      id: p.invoiceNumber,
      orderId: p.orderId,
      customer: p.customer,
      product: p.reference || 'Invoice Payment',
      gateway: (p.method === 'Card' ? 'Stripe' : 'Razorpay') as PaymentGatewayType,
      method: mapMethod(p.method),
      grossAmount: p.amount,
      grossFormatted: inr(p.amount),
      fee: 0,
      feeFormatted: '₹0',
      netAmount: p.amount,
      netFormatted: inr(p.amount),
      status: mapStatus(p.status),
      date: p.paidAt || p.createdAt,
    })),
    ...dbOrders.map((o) => ({
      id: `ORD-${o.id}`,
      orderId: `#WM-${o.id}`,
      customer: o.customer,
      product: o.product,
      gateway: (o.method === 'Card' ? 'Stripe' : 'Razorpay') as PaymentGatewayType,
      method: mapMethod(o.method),
      grossAmount: o.amount,
      grossFormatted: inr(o.amount),
      fee: 0,
      feeFormatted: '₹0',
      netAmount: o.amount,
      netFormatted: inr(o.amount),
      status: mapStatus(o.status),
      date: o.date,
    })),
  ]

  const totalReceived = Number(payAgg?.received_sum ?? 0) + Number(orderAgg?.paid_sum ?? 0)
  const pendingSum = Number(payAgg?.pending_sum ?? 0) + Number(orderAgg?.pending_sum ?? 0)
  const pendingCount = Number(payAgg?.pending_count ?? 0) + Number(orderAgg?.pending_count ?? 0)
  const failedSum = Number(payAgg?.failed_sum ?? 0) + Number(orderAgg?.failed_sum ?? 0)
  const failedCount = Number(payAgg?.failed_count ?? 0) + Number(orderAgg?.failed_count ?? 0)
  const refundSum = Number(orderAgg?.refund_sum ?? 0)
  const refundCount = Number(orderAgg?.refund_count ?? 0)
  const totalExpenses = Number(expAgg?.total ?? 0)
  const netRevenue = Math.max(0, totalReceived - refundSum)
  const totalTx = Number(payAgg?.total_count ?? 0) + dbOrders.length

  const palette = ['#1e293b', '#f59e0b', '#3b82f6', '#10b981', '#06b6d4', '#94a3b8']
  const expenseItems: ExpenseCategoryItem[] = expCats.map((c, idx) => ({
    category: c.category,
    pct: totalExpenses > 0 ? Math.round((Number(c.total) / totalExpenses) * 1000) / 10 : 0,
    color: palette[idx % palette.length],
  }))

  const recentRefundRows = await query<{ id: string; customer: string; amount: number; date: string }>(
    `SELECT o.id::text AS id, COALESCE(NULLIF(u.name, ''), u.email) AS customer, o.amount, to_char(o.created_at, 'YYYY-MM-DD') AS date
     FROM shop_orders o JOIN shop_users u ON u.id = o.user_id
     WHERE o.payment_status IN ('Refunded', 'Partially Refunded')
     ORDER BY o.id DESC LIMIT 5`,
  )

  return {
    stats: {
      totalRevenue: {
        label: 'Total Payments Received',
        value: inr(totalReceived),
        badge: `${totalTx} txns`,
        subtext: `${Number(payAgg?.received_count ?? 0) + Number(orderAgg?.paid_count ?? 0)} received payments`,
        spark: [0, 0, 0, 0, 0, totalReceived || 1],
      },
      netRevenue: {
        label: 'Net Revenue',
        value: inr(netRevenue),
        badge: 'DB live',
        subtext: 'Received payments minus refunds',
        spark: [0, 0, 0, 0, 0, netRevenue || 1],
      },
      pendingPayments: {
        label: 'Pending Payments',
        value: inr(pendingSum),
        badge: `${pendingCount}`,
        subtext: `${pendingCount} payments awaiting confirmation`,
        spark: [0, 0, 0, 0, 0, pendingSum || 1],
      },
      failedTransactions: {
        label: 'Failed Transactions',
        value: inr(failedSum),
        badge: `${failedCount}`,
        subtext: `${failedCount} failed attempts`,
        spark: [0, 0, 0, 0, 0, failedSum || 1],
      },
      totalRefunds: {
        label: 'Total Refunds',
        value: inr(refundSum),
        badge: `${refundCount}`,
        subtext: `${refundCount} refunds processed`,
        spark: [0, 0, 0, 0, 0, refundSum || 1],
      },
      totalBusinessExpenses: {
        label: 'Total Business Expenses',
        value: inr(totalExpenses),
        badge: `${expCats.length} categories`,
        subtext: 'Operational & business expenditures',
        spark: [0, 0, 0, 0, 0, totalExpenses || 1],
      },
      gatewayFees: {
        label: 'Total Transactions',
        value: String(totalTx),
        badge: 'All active',
        subtext: 'Excludes soft-deleted records',
        spark: [0, 0, 0, 0, 0, totalTx || 1],
      },
      pendingSettlements: {
        label: 'Pending Settlements',
        value: inr(pendingSum),
        badge: `${pendingCount}`,
        subtext: 'Awaiting settlement',
        spark: [0, 0, 0, 0, 0, pendingSum || 1],
      },
    },
    revenueOverview: {
      revenue: inr(totalReceived),
      revBadge: 'Live',
      expenses: inr(totalExpenses),
      expBadge: 'Live',
      netProfit: inr(netRevenue - totalExpenses),
      profitBadge: 'Live',
      labels: ['Current'],
      revPoints: [totalReceived],
      expPoints: [totalExpenses],
    },
    serviceBreakdown: {
      totalRevenueFormatted: inr(totalReceived),
      items: [],
    },
    gateways: [
      {
        name: 'Razorpay',
        status: 'Connected',
        processed: totalReceived,
        processedFormatted: inr(totalReceived),
        successCount: Number(payAgg?.received_count ?? 0) + Number(orderAgg?.paid_count ?? 0),
        failedCount,
      },
      {
        name: 'Stripe',
        status: 'Disconnected',
        processed: 0,
        processedFormatted: '₹0',
        successCount: 0,
        failedCount: 0,
      },
    ],
    transactions,
    pendingSettlements: {
      totalFormatted: inr(pendingSum),
      countText: `${pendingCount} pending`,
      items: [],
    },
    recentRefunds: {
      totalFormatted: inr(refundSum),
      countText: `${refundCount} refunds`,
      items: recentRefundRows.map((r) => ({
        orderId: `#WM-${r.id}`,
        customer: r.customer,
        amountFormatted: inr(r.amount),
        date: r.date,
      })),
    },
    expenseOverview: {
      totalFormatted: inr(totalExpenses),
      totalShort: inr(totalExpenses),
      items: expenseItems,
    },
    taxGstSummary: {
      gstCollected: '₹0',
      gstInputCredit: '₹0',
      taxableRevenue: inr(netRevenue),
      gstPayable: '₹0',
    },
  }
}
