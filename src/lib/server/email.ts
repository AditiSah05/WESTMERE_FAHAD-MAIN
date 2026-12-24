import 'server-only'
import { db } from './schema'

export type EmailInput = {
  template: string
  recipient: string
  subject: string
  html: string
  text: string
}

export type EmailResult = {
  ok: boolean
  status: 'sent' | 'queued' | 'failed'
  providerId: string
  error: string
}

/**
 * Send business email from server functions only and record every attempt in `email_log`.
 * Never throws; callers decide how to handle delivery failure without rolling back DB records.
 */
export async function sendBusinessEmail(input: EmailInput): Promise<EmailResult> {
  const { query } = await db()
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM || 'Westmere <noreply@westmere.io>'

  let status: EmailResult['status'] = 'queued'
  let providerId = ''
  let error = ''

  if (apiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [input.recipient],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string }
      if (res.ok && data.id) {
        status = 'sent'
        providerId = data.id
      } else {
        status = 'failed'
        error = data.message || `Provider returned HTTP ${res.status}`
      }
    } catch (err) {
      status = 'failed'
      error = err instanceof Error ? err.message : 'Network error sending email'
    }
  } else {
    status = 'failed'
    error = 'Email provider not configured (RESEND_API_KEY missing)'
  }

  try {
    await query(
      `INSERT INTO email_log (template, recipient, subject, status, provider_id, error) VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.template, input.recipient, input.subject, status, providerId, error.slice(0, 500)],
    )
  } catch {
    // Do not mask caller flow if logging fails
  }

  return { ok: status === 'sent', status, providerId, error }
}
