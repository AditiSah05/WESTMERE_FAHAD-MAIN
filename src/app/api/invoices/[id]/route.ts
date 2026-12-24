import { NextResponse } from 'next/server'
import { getCustomer } from '@/lib/server/customer'
import { db } from '@/lib/server/schema'
import { getAdmin } from '@/lib/server/session'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Private invoice download: owner customer or admin only. Generated from stored DB records. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [admin, customer] = await Promise.all([getAdmin(), getCustomer()])
  if (!admin && !customer) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }

  const rawId = (await params).id
  if (!/^\d{1,12}$/.test(rawId)) {
    return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })
  }

  const { query } = await db()
  const [row] = await query<{
    payment_id: string
    customer_id: string | null
    invoice_number: string
    client_name: string
    email: string
    amount: number
    method: string
    reference: string
    status: string
    paid_at: string
    created_at: string
  }>(
    `SELECT p.id::text AS payment_id,
            p.customer_id::text AS customer_id,
            COALESCE(i.number, 'INV-' || p.id) AS invoice_number,
            COALESCE(NULLIF(p.client_name, ''), NULLIF(u.name, ''), u.email, 'Customer') AS client_name,
            COALESCE(u.email, '') AS email,
            p.amount,
            p.method,
            p.reference,
            p.status,
            COALESCE(to_char(p.paid_at, 'YYYY-MM-DD'), '') AS paid_at,
            to_char(p.created_at, 'YYYY-MM-DD') AS created_at
     FROM payments p
     LEFT JOIN invoices i ON i.payment_id = p.id
     LEFT JOIN shop_users u ON u.id = p.customer_id
     WHERE (i.id::text = $1 OR p.id::text = $1) AND p.deleted_at IS NULL
     LIMIT 1`,
    [rawId],
  )

  if (!row) {
    return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })
  }

  if (!admin && (!customer || row.customer_id !== customer.userId)) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Invoice ${esc(row.invoice_number)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 40px; }
    .box { max-width: 720px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; }
    h1 { margin: 0 0 4px; font-size: 22px; }
    .muted { color: #64748b; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
    .total { font-weight: 700; font-size: 16px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Westmere — Tax Invoice / Receipt</h1>
    <p class="muted">Invoice: ${esc(row.invoice_number)} · Date: ${esc(row.paid_at || row.created_at)}</p>
    <p style="margin-top:16px"><strong>Billed to:</strong> ${esc(row.client_name)} ${row.email ? `(${esc(row.email)})` : ''}</p>
    <table>
      <thead><tr><th>Description</th><th>Method</th><th>Reference</th><th>Status</th><th>Amount</th></tr></thead>
      <tbody>
        <tr>
          <td>Westmere Digital Services / Licence</td>
          <td>${esc(row.method)}</td>
          <td>${esc(row.reference || '—')}</td>
          <td>${esc(row.status)}</td>
          <td>₹${row.amount.toLocaleString('en-IN')}</td>
        </tr>
        <tr class="total"><td colspan="4">Total</td><td>₹${row.amount.toLocaleString('en-IN')}</td></tr>
      </tbody>
    </table>
  </div>
</body>
</html>`

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="${row.invoice_number}.html"`,
      'Cache-Control': 'no-store',
    },
  })
}
