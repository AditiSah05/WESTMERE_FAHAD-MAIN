'use server'

import { revalidatePath } from 'next/cache'
import { LICENSE_TYPES } from '@/lib/license-shared'
import { validateProductPrices } from '@/lib/pricing'
import { assertModule } from '@/lib/server/auth'
import { categoryExists, categoryNames } from '@/lib/server/categories'
import { issueLicenseForOrder } from '@/lib/server/licenses'
import { deleteUploadedImageIfUnused } from '@/lib/server/media'
import { db } from '@/lib/server/schema'
import { audit } from '@/lib/server/session'

const PAYMENT = ['Pending', 'Paid', 'Failed', 'Partially Refunded', 'Refunded']
const FULFILMENT = ['Awaiting Payment', 'Processing', 'Ready for Delivery', 'Delivered', 'On Hold', 'Cancelled']
const TICKET = ['Open', 'In progress', 'Resolved', 'Closed']
const REVIEW = ['Pending', 'Published', 'Rejected']
const s = (f: FormData, k: string, max = 60) => { const v = f.get(k); return typeof v === 'string' ? v.slice(0, max) : '' }
const done = () => revalidatePath('/admin/shop', 'layout')

export async function setTicketStatus(form: FormData) {
  const me = await assertModule('support', 'write')
  const id = Number(s(form, 'id', 12)), status = s(form, 'status')
  if (!Number.isInteger(id) || !TICKET.includes(status)) throw new Error('Invalid')
  await (await db()).query(`UPDATE shop_tickets SET status = $1 WHERE id = $2`, [status, id])
  await audit(me.userId, 'ticket_status', `T-${id}: ${status}`)
  done()
}

export async function setReviewStatus(form: FormData) {
  const me = await assertModule('reviews', 'write')
  const [userId, productId] = s(form, 'id', 100).split(':'), status = s(form, 'status')
  if (!userId || !productId || !REVIEW.includes(status)) throw new Error('Invalid')
  await (await db()).query(`UPDATE shop_reviews SET status = $1 WHERE user_id = $2 AND product_id = $3`, [status, userId, productId])
  await audit(me.userId, 'review_status', `${productId}: ${status}`)
  done()
}

const KINDS = ['website', 'software', 'service']
const PRICING = ['One-time', 'Subscription', 'Custom pricing']

/** Create or update a catalogue product. Price changes apply to new orders only; old orders keep what was paid. */
export async function saveProduct(form: FormData) {
  const me = await assertModule('products', 'write')
  const name = s(form, 'name', 80).trim(), category = s(form, 'category'), kind = s(form, 'kind'), tag = s(form, 'tag', 20).trim()
  const rawSale = s(form, 'salePrice', 9) || s(form, 'price', 9)
  const rawOriginal = s(form, 'originalPrice', 9) || rawSale
  const salePrice = Number(rawSale)
  const originalPrice = Number(rawOriginal)
  const statusVal = s(form, 'status')
  const archived = statusVal === 'Archived'
  const active = statusVal === 'Published'
  const description = s(form, 'description', 300).trim(), tech = s(form, 'tech', 80).trim(), image = s(form, 'image', 400).trim(), listed = !archived && form.get('listed') === 'on', featured = form.get('featured') === 'on', pricing = s(form, 'pricing')
  const licenseOn = form.get('licenseOn') === 'on', licenseType = s(form, 'licenseType'), licenseMax = Number(s(form, 'licenseMax', 3)), licenseDays = Number(s(form, 'licenseDays', 4))
  if (licenseOn && (!(LICENSE_TYPES as readonly string[]).includes(licenseType) || !Number.isInteger(licenseMax) || licenseMax < 1 || licenseMax > 500 || !Number.isInteger(licenseDays) || licenseDays < 0 || licenseDays > 3650)) throw new Error('Invalid license settings')
  if (image && !/^https:\/\/\S+$/.test(image) && !/^\/media\/[a-z0-9-]+\/\d+$/i.test(image)) throw new Error('Image must be an uploaded file or https link')
  const priceErr = validateProductPrices(originalPrice, salePrice)
  if (priceErr) throw new Error(priceErr)
  if (!name || !(await categoryExists(category)) || !KINDS.includes(kind) || !PRICING.includes(pricing) || originalPrice > 1_000_000) throw new Error('Invalid')
  const { query } = await db()
  const id = s(form, 'id', 60)
  let previousImage = ''
  if (id) {
    const [existing] = await query<{ image: string }>(`SELECT image FROM shop_products WHERE id = $1`, [id])
    previousImage = existing?.image ?? ''
    await query(
      `UPDATE shop_products SET name = $1, category = $2, kind = $3, price = $4, original_price = $5, sale_price = $6, tag = $7, active = $8, archived = $9, description = $10, tech = $11, image = $12, listed = $13, pricing = $14, featured = $15, license_on_delivery = $16, license_type = $17, license_max = $18, license_days = $19, updated_at = now() WHERE id = $20`,
      [name, category, kind, salePrice, originalPrice, salePrice, tag, active, archived, description, tech, image, listed, pricing, featured, licenseOn, licenseOn ? licenseType : 'Single Device', licenseOn ? licenseMax : 1, licenseOn ? licenseDays : 365, id],
    )
    if (previousImage && previousImage !== image) {
      await deleteUploadedImageIfUnused(previousImage)
    }
  } else {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'product'
    await query(
      `INSERT INTO shop_products (id, name, category, kind, price, original_price, sale_price, tag, active, archived, description, tech, image, listed, pricing, featured, license_on_delivery, license_type, license_max, license_days) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) ON CONFLICT (id) DO NOTHING`,
      [`${slug}-${Date.now().toString(36)}`, name, category, kind, salePrice, originalPrice, salePrice, tag, active, archived, description, tech, image, listed, pricing, featured, licenseOn, licenseOn ? licenseType : 'Single Device', licenseOn ? licenseMax : 1, licenseOn ? licenseDays : 365],
    )
  }
  await audit(me.userId, id ? 'product_updated' : 'product_created', name)
  revalidatePath('/admin/shop', 'layout')
  revalidatePath('/account', 'layout')
  revalidatePath('/product', 'layout')
}

export type BulkResult = { done: number; skipped: string[] }
const BULK = { publish: 'active = true', unpublish: 'active = false', feature: 'featured = true', unfeature: 'featured = false', show: 'listed = true', hide: 'listed = false' } as const

/** Bulk change on selected products. Delete only removes products nobody has ordered; the rest are reported back. */
export async function bulkProducts(ids: string[], op: keyof typeof BULK | 'delete'): Promise<BulkResult> {
  const me = await assertModule('products', 'write')
  const list = Array.from(new Set(ids.filter((i) => typeof i === 'string' && i.length <= 60))).slice(0, 200)
  if (!list.length) return { done: 0, skipped: [] }
  const { query } = await db()
  let done = 0
  const skipped: string[] = []
  if (op === 'delete') {
    for (const id of list) {
      const [used] = await query<{ n: string }>(`SELECT (SELECT count(*) FROM shop_orders WHERE product_id = $1) + (SELECT count(*) FROM shop_licenses WHERE product_id = $1) AS n`, [id])
      if (Number(used.n) > 0) {
        // Products with orders or licences are archived instead of hard-deleted.
        await query(`UPDATE shop_products SET archived = true, active = false, listed = false, updated_at = now() WHERE id = $1`, [id])
        skipped.push(id)
        continue
      }
      const [existing] = await query<{ image: string }>(`SELECT image FROM shop_products WHERE id = $1`, [id])
      await query(`DELETE FROM shop_wishlist WHERE product_id = $1`, [id])
      await query(`DELETE FROM shop_reviews WHERE product_id = $1`, [id])
      done += (await query(`DELETE FROM shop_products WHERE id = $1 RETURNING id`, [id])).length
      if (existing?.image) await deleteUploadedImageIfUnused(existing.image)
    }
  } else {
    if (!(op in BULK)) throw new Error('Invalid')
    done = (await query(`UPDATE shop_products SET ${BULK[op]} WHERE id = ANY($1::text[]) RETURNING id`, [list])).length
  }
  await audit(me.userId, `product_bulk_${op}`, `${done} product(s)`)
  revalidatePath('/admin/shop', 'layout'); revalidatePath('/account', 'layout'); revalidatePath('/product', 'layout')
  return { done, skipped }
}

export type ImportRow = { name: string; category: string; type: string; price: string; pricing: string; description: string; tech: string; status: string }
const TYPE_TO_KIND: Record<string, string> = { 'ready-made website': 'website', website: 'website', 'software / app': 'software', software: 'software', app: 'software', 'custom project': 'service', service: 'service' }

/** Add products from a CSV the admin uploaded. Rows are validated like the form; bad rows are reported, not silently dropped. */
export async function importProducts(rows: ImportRow[]): Promise<{ added: number; errors: string[] }> {
  const me = await assertModule('products', 'write')
  const { query } = await db()
  const errors: string[] = []
  let added = 0
  const names = await categoryNames()
  for (const [i, r] of rows.slice(0, 200).entries()) {
    const name = String(r.name ?? '').trim().slice(0, 80), price = Number(String(r.price ?? '').replace(/[₹,\s]/g, ''))
    const category = names.find((c) => c.toLowerCase() === String(r.category ?? '').trim().toLowerCase())
    const kind = TYPE_TO_KIND[String(r.type ?? '').trim().toLowerCase()] ?? 'website'
    const pricing = PRICING.find((p) => p.toLowerCase() === String(r.pricing ?? '').trim().toLowerCase()) ?? 'One-time'
    if (!name || !category || !Number.isInteger(price) || price < 0 || price > 1_000_000) { errors.push(`Row ${i + 2}: needs a name, one of ${names.join(' / ')} and a whole-number price`); continue }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'product'
    const hidden = String(r.status ?? '').trim().toLowerCase() === 'hidden'
    await query(`INSERT INTO shop_products (id, name, category, kind, price, active, description, tech, listed, pricing) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,$9)`, [`${slug}-${Date.now().toString(36)}${i}`, name, category, kind, price, !hidden, String(r.description ?? '').slice(0, 300), String(r.tech ?? '').slice(0, 80), pricing])
    added++
  }
  await audit(me.userId, 'product_import', `${added} product(s)`)
  revalidatePath('/admin/shop', 'layout'); revalidatePath('/account', 'layout'); revalidatePath('/product', 'layout')
  return { added, errors }
}
