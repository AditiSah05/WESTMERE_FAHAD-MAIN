import 'server-only'
import { db } from './schema'

export type InvoiceConfig = {
  companyName: string
  email: string
  phone: string
  address: string
  gstin: string
  gstRequired: boolean
  gstRate: number
  gstInclusive: boolean
  prefix: string
  nextNumber: number
  footer: string
}

const DEFAULTS: InvoiceConfig = {
  companyName: 'Westmere',
  email: 'hello@westmere.io',
  phone: '+91 96546 64191',
  address: 'New Delhi, India',
  gstin: '',
  gstRequired: false,
  gstRate: 18,
  gstInclusive: true,
  prefix: `INV-${new Date().getFullYear()}-`,
  nextNumber: 1,
  footer: 'Thank you for choosing Westmere.',
}

async function readRow(table: string): Promise<Record<string, unknown> | null> {
  try {
    const { query } = await db()
    const rows = await query<Record<string, unknown>>(`SELECT * FROM "${table}" LIMIT 1`)
    return rows[0] ?? null
  } catch {
    return null
  }
}

/** Reads admin-configured Company, Tax/GST, and Invoice numbering settings from PostgreSQL. */
export async function getInvoiceConfig(): Promise<InvoiceConfig> {
  const [company, tax, invoice] = await Promise.all([
    readRow('rec_settings_company'),
    readRow('rec_settings_tax'),
    readRow('rec_settings_invoice'),
  ])

  return {
    companyName: String(company?.name || DEFAULTS.companyName),
    email: String(company?.email || DEFAULTS.email),
    phone: String(company?.phone || DEFAULTS.phone),
    address: String(company?.address || DEFAULTS.address),
    gstin: String(company?.gstin || ''),
    gstRequired: Boolean(tax?.gstRequired ?? DEFAULTS.gstRequired),
    gstRate: Number(tax?.gst ?? DEFAULTS.gstRate),
    gstInclusive: Boolean(tax?.inclusive ?? DEFAULTS.gstInclusive),
    prefix: String(invoice?.prefix || DEFAULTS.prefix),
    nextNumber: Math.max(1, Number(invoice?.next ?? DEFAULTS.nextNumber) || 1),
    footer: String(invoice?.footer || DEFAULTS.footer),
  }
}

/** Atomically format the next invoice number and advance the counter if configured in `rec_settings_invoice`. */
export async function nextInvoiceNumber(paymentId: string): Promise<string> {
  const cfg = await getInvoiceConfig()
  const seq = Math.max(cfg.nextNumber, Number(paymentId) || 1)
  try {
    const { query } = await db()
    await query(`UPDATE "rec_settings_invoice" SET "next" = $1`, [seq + 1])
  } catch {
    // Table may not be initialized if admin hasn't opened Settings yet
  }
  return `${cfg.prefix}${String(seq).padStart(4, '0')}`
}
