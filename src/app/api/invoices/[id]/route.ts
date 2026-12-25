import { NextResponse } from 'next/server'
import { getCustomer } from '@/lib/server/customer'
import { getInvoiceConfig } from '@/lib/server/invoice-settings'
import { db } from '@/lib/server/schema'
import { getAdmin } from '@/lib/server/session'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Private invoice download: owner customer or admin only. Uses admin-configured Company/GST/Invoice settings. */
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

  const cfg = await getInvoiceConfig()
  const title = cfg.gstRequired ? 'Tax Invoice' : 'Payment Invoice / Receipt'

  let subtotal = row.amount
  let gstAmount = 0
  let grandTotal = row.amount

  if (cfg.gstRequired && cfg.gstRate > 0) {
    if (cfg.gstInclusive) {
      subtotal = Math.round(row.amount / (1 + cfg.gstRate / 100))
      gstAmount = row.amount - subtotal
    } else {
      gstAmount = Math.round((row.amount * cfg.gstRate) / 100)
      grandTotal = row.amount + gstAmount
    }
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(title)} · ${esc(row.invoice_number)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 40px; }
    .box { max-width: 720px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; }
    .top { display: flex; justify-content: space-between; gap: 24px; border-bottom: 1px solid #e2e8f0; padding-bottom: 20px; }
    h1 { margin: 0 0 4px; font-size: 22px; }
    .muted { color: #64748b; font-size: 13px; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
    .total { font-weight: 700; font-size: 16px; }
    .footer { margin-top: 24px; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <div class="box">
    <div class="top">
      <div>
        <h1>${esc(cfg.companyName)}</h1>
        <div class="muted">${esc(cfg.address).replace(/\n/g, '<br/>')}<br/>${esc(cfg.email)} · ${esc(cfg.phone)}${cfg.gstin ? `<br/><strong>GSTIN:</strong> ${esc(cfg.gstin)}` : ''}</div>
      </div>
      <div style="text-align:right">
        <div style="font-weight:700;font-size:16px">${esc(title)}</div>
        <div class="muted">No: ${esc(row.invoice_number)}<br/>Date: ${esc(row.paid_at || row.created_at)}</div>
      </div>
    </div>
    <p style="margin-top:20px;font-size:14px"><strong>Billed to:</strong> ${esc(row.client_name)} ${row.email ? `(${esc(row.email)})` : ''}</p>
    <table>
      <thead><tr><th>Description</th><th>Method</th><th>Reference</th><th>Status</th><th>Amount</th></tr></thead>
      <tbody>
        <tr>
          <td>Westmere Digital Services / Licence</td>
          <td>${esc(row.method)}</td>
          <td>${esc(row.reference || '—')}</td>
          <td>${esc(row.status)}</td>
          <td>₹${subtotal.toLocaleString('en-IN')}</td>
        </tr>
        ${cfg.gstRequired ? `<tr><td colspan="4">GST (${cfg.gstRate}%)</td><td>₹${gstAmount.toLocaleString('en-IN')}</td></tr>` : ''}
        <tr class="total"><td colspan="4">Total</td><td>₹${grandTotal.toLocaleString('en-IN')}</td></tr>
      </tbody>
    </table>
    ${cfg.footer ? `<p class="footer">${esc(cfg.footer)}</p>` : ''}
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
