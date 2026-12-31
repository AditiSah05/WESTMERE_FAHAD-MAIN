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

export type EmailConfig = {
  apiKey: string
  fromEmail: string
  businessInbox: string
  sendWelcomeEmail: boolean
  sendOrderEmail: boolean
  sendSecurityEmail: boolean
}

export async function getEmailConfig(): Promise<EmailConfig> {
  let row: Record<string, unknown> | null = null
  try {
    const { query } = await db()
    const rows = await query<Record<string, unknown>>(`SELECT * FROM "rec_settings_email" LIMIT 1`)
    row = rows[0] ?? null
  } catch {
    // Table may not exist until admin saves Email settings
  }

  return {
    apiKey: String(row?.resendApiKey || process.env.RESEND_API_KEY || '').trim(),
    fromEmail: String(row?.fromEmail || process.env.EMAIL_FROM || 'Westmere <noreply@westmere.io>').trim(),
    businessInbox: String(row?.businessInbox || process.env.BUSINESS_INBOX || 'hello@westmere.io').trim(),
    sendWelcomeEmail: row?.sendWelcomeEmail !== undefined ? Boolean(row.sendWelcomeEmail) : true,
    sendOrderEmail: row?.sendOrderEmail !== undefined ? Boolean(row.sendOrderEmail) : true,
    sendSecurityEmail: row?.sendSecurityEmail !== undefined ? Boolean(row.sendSecurityEmail) : true,
  }
}

/**
 * Send business email from server functions only and record every attempt in `email_log`.
 * Reads admin-configured settings from `rec_settings_email` with env-var fallback.
 * Never throws; callers decide how to handle delivery failure without rolling back DB records.
 */
export async function sendBusinessEmail(input: EmailInput): Promise<EmailResult> {
  const { query } = await db()
  const cfg = await getEmailConfig()

  let status: EmailResult['status'] = 'queued'
  let providerId = ''
  let error = ''

  if (cfg.apiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.fromEmail,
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
    error = 'Email provider not configured (set Resend API key in Admin Settings or RESEND_API_KEY env)'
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
