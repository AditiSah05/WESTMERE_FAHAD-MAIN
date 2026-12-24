import { NextResponse } from 'next/server'
import { requireApiModule } from '@/lib/server/api-auth'
import { listPayments } from '@/lib/server/payments'

const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`

/** Export currently filtered payment records as CSV (admin only, excludes soft-deleted rows). */
export async function GET(req: Request) {
  const auth = await requireApiModule('payments', 'read')
  if (!auth.ok) return auth.response

  const url = new URL(req.url)
  const rows = await listPayments({
    status: url.searchParams.get('status') ?? undefined,
    method: url.searchParams.get('method') ?? undefined,
    q: url.searchParams.get('q') ?? undefined,
    from: url.searchParams.get('from') ?? undefined,
    to: url.searchParams.get('to') ?? undefined,
  })

  const header = ['Invoice', 'Order', 'Customer', 'Email', 'Amount (INR)', 'Method', 'Reference', 'Status', 'Paid At', 'Created At']
  const lines = [
    header.map(esc).join(','),
    ...rows.map((r) =>
      [r.invoiceNumber, r.orderId, r.customer, r.email, r.amount, r.method, r.reference, r.status, r.paidAt, r.createdAt]
        .map(esc)
        .join(','),
    ),
  ]

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="westmere-payments-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
