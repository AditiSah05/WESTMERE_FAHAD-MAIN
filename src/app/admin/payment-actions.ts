'use server'

import { revalidatePath } from 'next/cache'
import { assertModule } from '@/lib/server/auth'
import { nextInvoiceNumber } from '@/lib/server/invoice-settings'
import { db } from '@/lib/server/schema'
import { audit } from '@/lib/server/session'

const s = (f: FormData, k: string, max = 120) => {
  const v = f.get(k)
  return typeof v === 'string' ? v.slice(0, max).trim() : ''
}

const VALID_STATUS = new Set(['pending', 'received', 'failed'])
const VALID_METHODS = new Set(['UPI', 'Card', 'Net Banking', 'Bank Transfer', 'Cash'])

export async function createInvoiceAction(form: FormData) {
  const admin = await assertModule('payments', 'write')
  const client = s(form, 'client', 80)
  const amount = Math.round(Number(s(form, 'amount', 12)) || 0)
  const method = VALID_METHODS.has(s(form, 'method', 30)) ? s(form, 'method', 30) : 'UPI'
  const status = VALID_STATUS.has(s(form, 'status', 20)) ? s(form, 'status', 20) : 'pending'
  const reference = s(form, 'reference', 120)
  const note = s(form, 'note', 300)

  if (!client || amount <= 0) return { error: 'Client name and positive amount are required.' }

  const { tx } = await db()
  const invoiceNum = await tx(async (query) => {
    const [payment] = await query<{ id: string }>(
      `INSERT INTO payments (client_name, amount, method, reference, status, paid_at, note)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'received' THEN now() ELSE NULL END, $6)
       RETURNING id::text`,
      [client, amount, method, reference, status, note],
    )
    const num = await nextInvoiceNumber(payment.id)
    await query(
      `INSERT INTO invoices (number, payment_id, storage_path) VALUES ($1, $2, $3)`,
      [num, payment.id, `/api/invoices/${payment.id}`],
    )
    return num
  })

  await audit(admin.userId, 'invoice_created', `${invoiceNum} · ${client}: ₹${amount}`)
  revalidatePath('/admin/payments')
  return { success: true, invoiceNumber: invoiceNum }
}

export async function updatePaymentAction(form: FormData) {
  const admin = await assertModule('payments', 'write')
  const id = s(form, 'id', 20)
  const status = s(form, 'status', 20)
  const reference = s(form, 'reference', 120)
  const amount = Math.round(Number(s(form, 'amount', 12)) || 0)

  if (!/^\d{1,12}$/.test(id) || !VALID_STATUS.has(status) || amount <= 0) {
    return { error: 'Invalid payment update.' }
  }

  const { query } = await db()
  const [updated] = await query<{ id: string }>(
    `UPDATE payments
     SET status = $1,
         reference = $2,
         amount = $3,
         paid_at = CASE WHEN $1 = 'received' AND paid_at IS NULL THEN now() ELSE paid_at END,
         updated_at = now()
     WHERE id = $4 AND deleted_at IS NULL
     RETURNING id::text`,
    [status, reference, amount, id],
  )
  if (!updated) return { error: 'Payment not found.' }

  await audit(admin.userId, 'payment_updated', `Payment #${id} -> ${status} (₹${amount})`)
  revalidatePath('/admin/payments')
  return { success: true }
}

export async function deletePaymentAction(id: string) {
  const admin = await assertModule('payments', 'write')
  if (!/^\d{1,12}$/.test(id)) return { error: 'Invalid payment ID.' }

  const { query } = await db()
  const [deleted] = await query<{ id: string }>(
    `UPDATE payments SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id::text`,
    [id],
  )
  if (!deleted) return { error: 'Payment not found.' }

  await audit(admin.userId, 'payment_soft_deleted', `Payment #${id}`)
  revalidatePath('/admin/payments')
  return { success: true }
}

export async function addExpenseAction(form: FormData) {
  const admin = await assertModule('payments', 'write')
  const title = s(form, 'title', 80)
  const category = s(form, 'category', 40) || 'Operations'
  const amount = Math.round(Number(s(form, 'amount', 12)) || 0)

  if (!title || amount <= 0) return { error: 'Title and positive amount are required.' }

  const { query } = await db()
  await query(
    `INSERT INTO expenses (title, category, amount) VALUES ($1, $2, $3)`,
    [title, category, amount],
  )

  await audit(admin.userId, 'expense_logged', `${title} (${category}): ₹${amount}`)
  revalidatePath('/admin/payments')
  return { success: true }
}
