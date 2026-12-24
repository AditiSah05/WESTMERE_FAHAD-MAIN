'use server'

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { AVAILABILITY, FORMATS, LICENSE_TYPES, makeKey } from '@/lib/license-shared'
import { assertModule } from '@/lib/server/auth'
import { sendBusinessEmail } from '@/lib/server/email'
import { db } from '@/lib/server/schema'
import { audit } from '@/lib/server/session'

const s = (f: FormData, k: string, max = 80) => { const v = f.get(k); return typeof v === 'string' ? v.trim().slice(0, max) : '' }
const refresh = () => { revalidatePath('/admin/licenses'); revalidatePath('/account', 'layout') }
export type LState = { error?: string } | undefined
const event = (q: Awaited<ReturnType<typeof db>>['query'], id: string | number, e: string, note = '') => q(`INSERT INTO shop_license_events (license_id, event, note) VALUES ($1,$2,$3)`, [id, e, note])

export async function generateLicense(_p: LState, form: FormData): Promise<LState> {
  const me = await assertModule('licenses', 'write')
  const userId = s(form, 'customer'), productId = s(form, 'product'), type = s(form, 'type'), max = Number(s(form, 'max', 3)), expires = s(form, 'expires', 10)
  const deviceKey = s(form, 'deviceKey', 120)
  const rawCustom = form.get('customKey')
  const customKey = typeof rawCustom === 'string' ? rawCustom.trim().slice(0, 120) : ''

  if (!(LICENSE_TYPES as readonly string[]).includes(type) || !Number.isInteger(max) || max < 1 || max > 500) return { error: 'Choose a type and 1 to 500 activations.' }
  if (expires && (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || Number.isNaN(Date.parse(expires)))) return { error: 'Enter a valid expiry date or leave it empty for a lifetime licence.' }

  const { query } = await db()
  const [target] = await query<{ id: string; email: string; name: string; product_name: string }>(
    `SELECT u.id, u.email, u.name, p.name AS product_name FROM shop_users u, shop_products p WHERE u.id::text = $1 AND p.id = $2`,
    [userId, productId],
  )
  if (!target) return { error: 'Choose a customer and a product.' }

  // Move any past-due licences out of active status before checking conflicts.
  await query(`UPDATE shop_licenses SET status = 'expired', updated_at = now() WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at < now()`)

  if (deviceKey) {
    const [existing] = await query<{ id: string }>(
      `SELECT id::text FROM shop_licenses WHERE product_id = $1 AND device_key = $2 AND status = 'active' AND NOT revoked AND (expires_at IS NULL OR expires_at >= now()) LIMIT 1`,
      [productId, deviceKey],
    )
    if (existing) {
      return { error: 'An active licence already exists for this product and device. Renew or revoke it first.' }
    }
  }

  const [order] = await query<{ id: string }>(
    `SELECT id::text FROM shop_orders WHERE user_id::text = $1 AND product_id = $2 AND payment_status = 'Paid' ORDER BY id DESC LIMIT 1`,
    [userId, productId],
  )

  const source = customKey ? 'custom' : 'auto'
  let row: { id: string } | undefined
  let finalKey = customKey

  for (let attempt = 0; attempt < (source === 'auto' ? 5 : 1); attempt++) {
    if (source === 'auto') finalKey = makeKey(randomBytes(20))
    try {
      const inserted = await query<{ id: string }>(
        `INSERT INTO shop_licenses (license_key, product_id, user_id, order_id, license_type, max_activations, expires_at, source, device_key, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active') RETURNING id::text`,
        [finalKey, productId, userId, order?.id ?? null, type, max, expires || null, source, deviceKey],
      )
      row = inserted[0]
      break
    } catch (err: unknown) {
      const pgErr = err as { code?: string; constraint?: string }
      if (pgErr?.code === '23505') {
        if (pgErr.constraint === 'shop_licenses_active_product_device_uq') {
          return { error: 'An active licence already exists for this product and device. Renew or revoke it first.' }
        }
        if (source === 'custom') {
          return { error: 'This custom licence key already exists. Enter a different key.' }
        }
        continue
      }
      throw err
    }
  }

  if (!row) return { error: 'Could not generate a unique licence key. Please try again.' }

  await event(query, row.id, 'Created', `${source}, ${type}, ${max} activation(s)${deviceKey ? `, device ${deviceKey}` : ''}${order ? `, order #WM-${order.id}` : ''}`)
  await audit(me.userId, 'license_created', `${finalKey} (${source})`)

  // Notification failure must not roll back the created licence.
  await sendBusinessEmail({
    template: 'licence_generated',
    recipient: target.email,
    subject: `Your Westmere licence key for ${target.product_name}`,
    text: `Hello ${target.name || 'Customer'},\n\nYour licence key for ${target.product_name} is: ${finalKey}\nType: ${type}\nMax activations: ${max}\nExpires: ${expires || 'Lifetime'}\n`,
    html: `<p>Hello ${target.name || 'Customer'},</p><p>Your licence key for <strong>${target.product_name}</strong> is: <code>${finalKey}</code></p><p>Type: ${type} · Max activations: ${max} · Expires: ${expires || 'Lifetime'}</p>`,
  })

  refresh()
  return undefined
}

export async function setLicenseRevoked(id: string, revoked: boolean) {
  const me = await assertModule('licenses', 'write')
  const { query } = await db()
  const [l] = await query<{ key: string }>(
    `UPDATE shop_licenses SET revoked = $1, status = CASE WHEN $1 THEN 'revoked' WHEN expires_at IS NOT NULL AND expires_at < now() THEN 'expired' ELSE 'active' END, updated_at = now() WHERE id::text = $2 RETURNING license_key AS key`,
    [revoked === true, String(id).slice(0, 20)],
  )
  if (!l) return
  await event(query, id, revoked ? 'Revoked' : 'Restored')
  await audit(me.userId, revoked ? 'license_revoked' : 'license_restored', l.key)
  refresh()
}

export async function extendLicense(id: string, days: number) {
  const me = await assertModule('licenses', 'write')
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Error('Invalid')
  const { query } = await db()
  const [l] = await query<{ key: string }>(
    `UPDATE shop_licenses SET expires_at = GREATEST(COALESCE(expires_at, now()), now()) + $1 * interval '1 day', status = CASE WHEN revoked THEN 'revoked' ELSE 'active' END, updated_at = now() WHERE id::text = $2 AND expires_at IS NOT NULL RETURNING license_key AS key`,
    [days, String(id).slice(0, 20)],
  )
  if (!l) return
  await event(query, id, 'Expiry extended', `+${days} days`)
  await audit(me.userId, 'license_extended', `${l.key} +${days}d`)
  refresh()
}

export async function savePackage(_p: LState, form: FormData): Promise<LState> {
  const me = await assertModule('licenses', 'write')
  const id = s(form, 'id', 20), productId = s(form, 'product'), name = s(form, 'name', 80), format = s(form, 'format'), url = s(form, 'url', 500), size = s(form, 'size', 20), availability = s(form, 'availability')
  if (name.length < 2 || !productId) return { error: 'Enter a name and choose a product.' }
  if (!(FORMATS as readonly string[]).includes(format) || !(AVAILABILITY as readonly string[]).includes(availability)) return { error: 'Choose a format and who can download it.' }
  if (!/^https:\/\/\S+$/.test(url)) return { error: 'The download link must start with https://' }
  const { query } = await db()
  if (!(await query(`SELECT 1 FROM shop_products WHERE id = $1`, [productId])).length) return { error: 'Product not found.' }
  const published = form.get('published') === 'on'
  if (id) await query(`UPDATE shop_packages SET product_id = $1, name = $2, format = $3, file_url = $4, size = $5, availability = $6, published = $7 WHERE id::text = $8`, [productId, name, format, url, size, availability, published, id])
  else await query(`INSERT INTO shop_packages (product_id, name, format, file_url, size, availability, published) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [productId, name, format, url, size, availability, published])
  await audit(me.userId, id ? 'package_updated' : 'package_created', name)
  refresh()
  return undefined
}

export async function deletePackage(id: string) {
  const me = await assertModule('licenses', 'write')
  const [k] = await (await db()).query<{ name: string }>(`DELETE FROM shop_packages WHERE id::text = $1 RETURNING name`, [String(id).slice(0, 20)])
  if (k) await audit(me.userId, 'package_deleted', k.name)
  refresh()
}

export async function addVersion(_p: LState, form: FormData): Promise<LState> {
  const me = await assertModule('licenses', 'write')
  const pkg = s(form, 'package', 20), version = s(form, 'version', 20), notes = s(form, 'notes', 300), date = s(form, 'date', 10)
  if (!version || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return { error: 'Enter a version and a release date.' }
  const { query } = await db()
  const [k] = await query<{ name: string }>(`SELECT name FROM shop_packages WHERE id::text = $1`, [pkg])
  if (!k) return { error: 'Choose a package.' }
  await query(`INSERT INTO shop_package_versions (package_id, version, notes, release_date) VALUES ($1,$2,$3,$4)`, [pkg, version, notes, date])
  await audit(me.userId, 'version_added', `${k.name} ${version}`)
  refresh()
  return undefined
}

export async function deleteVersion(id: string) {
  const me = await assertModule('licenses', 'write')
  const [v] = await (await db()).query<{ version: string }>(`DELETE FROM shop_package_versions WHERE id::text = $1 RETURNING version`, [String(id).slice(0, 20)])
  if (v) await audit(me.userId, 'version_deleted', v.version)
  refresh()
}

export async function getLicenseDetail(id: string) {
  await assertModule('licenses', 'read')
  const { licenseDetail } = await import('@/lib/server/licenses')
  return licenseDetail(String(id).slice(0, 20))
}

type Q = Awaited<ReturnType<typeof db>>['query']
const OPS = ['revoke', 'restore', 'renew', 'extend30'] as const
export type BulkOp = (typeof OPS)[number]

async function extendBy(query: Q, id: string, days: number, label: 'Renewed' | 'Expiry extended') {
  const [l] = await query<{ key: string }>(`UPDATE shop_licenses SET expires_at = GREATEST(expires_at, now()) + $1 * interval '1 day' WHERE id::text = $2 AND expires_at IS NOT NULL RETURNING license_key AS key`, [days, id])
  if (l) await event(query, id, label, `+${days} days`)
  return !!l
}

/** One term more (default one year) from the later of today and the current expiry. Lifetime licenses have nothing to renew. */
export async function renewLicense(id: string, days = 365) {
  const me = await assertModule('licenses', 'write')
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Error('Invalid')
  const { query } = await db()
  if (await extendBy(query, String(id).slice(0, 20), days, 'Renewed')) await audit(me.userId, 'license_renewed', `#${id} +${days}d`)
  refresh()
}

/** Same action on many licenses. Returns how many changed so the page can say what happened. */
export async function bulkLicenses(ids: string[], op: BulkOp): Promise<{ done: number; skipped: number }> {
  const me = await assertModule('licenses', 'write')
  if (!(OPS as readonly string[]).includes(op)) throw new Error('Invalid')
  const list = Array.from(new Set(ids.filter((i) => typeof i === 'string' && /^\d{1,12}$/.test(i)))).slice(0, 200)
  const { query } = await db()
  let done = 0
  for (const id of list) {
    if (op === 'revoke' || op === 'restore') {
      const r = await query(`UPDATE shop_licenses SET revoked = $1 WHERE id::text = $2 AND revoked <> $1 RETURNING id`, [op === 'revoke', id])
      if (r.length) { await event(query, id, op === 'revoke' ? 'Revoked' : 'Restored', 'Bulk action'); done++ }
    } else if (await extendBy(query, id, op === 'renew' ? 365 : 30, op === 'renew' ? 'Renewed' : 'Expiry extended')) done++
  }
  await audit(me.userId, `license_bulk_${op}`, `${done} of ${list.length}`)
  refresh()
  return { done, skipped: list.length - done }
}

/** The team records that they contacted the customer. Nothing is sent from here. */
export async function markReminderSent(id: string, stage: string) {
  const me = await assertModule('licenses', 'write')
  if (!['30-day', '7-day', '1-day'].includes(stage)) throw new Error('Invalid')
  const { query } = await db()
  if (!(await query(`SELECT 1 FROM shop_licenses WHERE id::text = $1`, [String(id).slice(0, 20)])).length) return
  await event(query, id, `Reminder ${stage}`, 'Marked as sent by the team')
  await audit(me.userId, 'license_reminder', `#${id} ${stage}`)
  refresh()
}
