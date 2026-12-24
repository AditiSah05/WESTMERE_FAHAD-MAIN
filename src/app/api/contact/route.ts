import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { sendBusinessEmail } from '@/lib/server/email'
import { trustedIp } from '@/lib/server/ip'
import { db } from '@/lib/server/schema'
import { isLocked, recordAttempt } from '@/lib/server/throttle'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Public contact enquiry endpoint:
 * - Honeypot field (`website`) silently drops bots
 * - IP rate limiting
 * - `request_id` deduplication in `enquiries`
 * - Server-side email dispatch logged in `email_log`
 * - If email fails, keeps the enquiry and tells the visitor honestly
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 })
  }

  // Honeypot check: bots fill hidden `website` field
  if (clean(body.website, 100)) {
    return NextResponse.json({ ok: true, received: true }, { status: 200 })
  }

  const ip = trustedIp(req.headers) ?? 'unknown'
  const throttleKey = `contact:${ip}`
  if (await isLocked(throttleKey, ip)) {
    return NextResponse.json({ error: 'Too many enquiries. Please try again in 15 minutes.' }, { status: 429 })
  }

  const name = clean(body.name, 80)
  const email = clean(body.email, 120).toLowerCase()
  const phone = clean(body.phone, 40)
  const company = clean(body.company, 80)
  const message = clean(body.message, 2000)
  const requestId = clean(body.requestId, 80) || randomUUID()

  if (!name || !EMAIL_RE.test(email) || !phone || !message) {
    await recordAttempt(throttleKey, ip, false)
    return NextResponse.json({ error: 'Please fill in your name, valid email, phone number, and message.' }, { status: 400 })
  }

  const { query } = await db()
  const inserted = await query<{ id: string }>(
    `INSERT INTO enquiries (name, email, phone, company, message, request_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (request_id) DO NOTHING
     RETURNING id::text`,
    [name, email, phone, company, message, requestId],
  )

  if (!inserted.length) {
    return NextResponse.json({ error: 'This enquiry has already been received.' }, { status: 409 })
  }

  await recordAttempt(throttleKey, ip, true)

  const inbox = process.env.BUSINESS_INBOX || 'admin@westmere.io'
  const emailRes = await sendBusinessEmail({
    template: 'contact_enquiry',
    recipient: inbox,
    subject: `New Westmere enquiry from ${name}`,
    text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone}\nCompany: ${company || '—'}\n\nMessage:\n${message}`,
    html: `<p><strong>Name:</strong> ${esc(name)}</p><p><strong>Email:</strong> ${esc(email)}</p><p><strong>Phone:</strong> ${esc(phone)}</p><p><strong>Company:</strong> ${esc(company || '—')}</p><p><strong>Message:</strong><br/>${esc(message).replace(/\n/g, '<br/>')}</p>`,
  })

  return NextResponse.json(
    {
      ok: true,
      id: inserted[0].id,
      emailSent: emailRes.ok,
      message: emailRes.ok
        ? 'Your enquiry has been received and our team has been notified.'
        : 'Your enquiry has been saved. Email notification is queued for retry.',
    },
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  )
}
