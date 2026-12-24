'use client'

import { useState, useTransition } from 'react'
import { saveProduct } from '@/app/admin/shop-actions'
import { LICENSE_TYPES } from '@/lib/license-shared'
import { calcDiscountPercent, validateProductPrices } from '@/lib/pricing'
import ImageUploadField from '../ui/ImageUploadField'
import { btn } from '../ui/PageHeader'

export type Product = {
  id: string
  name: string
  category: string
  kind: string
  price: number
  originalPrice?: number
  salePrice?: number
  tag: string
  description: string
  tech: string
  image: string
  pricing: string
  featured: boolean
  licenseOn: boolean
  licenseType: string
  licenseMax: number
  licenseDays: number
  added: string
  on_page: string
  status: string
  sold: number
  revenue: number
}

export const PRICING = ['One-time', 'Subscription', 'Custom pricing']
const KINDS = [['website', 'Ready-made website'], ['software', 'Software / app'], ['service', 'Custom project']]
const input = 'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-navy-deep outline-none focus:border-gold'
const lab = 'flex flex-col gap-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[#718096]'

/** Add or edit one product. Price changes apply to new orders only; old orders keep what was paid. */
export default function ProductForm({ p, categories, onDone }: { p?: Product; categories: string[]; onDone: () => void }) {
  const [pending, start] = useTransition()
  const [originalPrice, setOriginalPrice] = useState<number>(p?.originalPrice ?? p?.price ?? 999)
  const [salePrice, setSalePrice] = useState<number>(p?.salePrice ?? p?.price ?? 999)
  const [error, setError] = useState<string | null>(null)
  const discount = calcDiscountPercent(originalPrice, salePrice)

  return (
    <form
      action={(fd) => {
        const msg = validateProductPrices(originalPrice, salePrice)
        if (msg) {
          setError(msg)
          return
        }
        setError(null)
        start(async () => {
          try {
            await saveProduct(fd)
            onDone()
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not save product.')
          }
        })
      }}
      className="flex flex-col gap-4"
    >
      {p && <input type="hidden" name="id" value={p.id} />}
      <label className={lab}>Name<input name="name" required maxLength={80} defaultValue={p?.name} className={input} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className={lab}>Category<select name="category" defaultValue={p?.category ?? categories[0]} className={input}>{(p && !categories.includes(p.category) ? [p.category, ...categories] : categories).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className={lab}>Type<select name="kind" defaultValue={p?.kind ?? 'website'} className={input}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className={lab}>
          Original price (₹)
          <input
            name="originalPrice"
            type="number"
            min={1}
            max={1000000}
            step={1}
            required
            value={originalPrice}
            onChange={(e) => setOriginalPrice(Number(e.target.value) || 0)}
            className={input}
          />
        </label>
        <label className={lab}>
          Sale price (₹) {discount > 0 && <span className="text-emerald-600">· {discount}% OFF</span>}
          <input
            name="salePrice"
            type="number"
            min={1}
            max={1000000}
            step={1}
            required
            value={salePrice}
            onChange={(e) => setSalePrice(Number(e.target.value) || 0)}
            className={input}
          />
        </label>
        <label className={lab}>Pricing model<select name="pricing" defaultValue={p?.pricing ?? 'One-time'} className={input}>{PRICING.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className={lab}>Tag<input name="tag" maxLength={20} defaultValue={p?.tag} placeholder="Featured, New…" className={input} /></label>
      </div>
      <label className={lab}>
        Status
        <select name="status" defaultValue={p?.status ?? 'Published'} className={input}>
          <option>Published</option>
          <option>Hidden</option>
          <option>Archived</option>
        </select>
      </label>
      <label className={lab}>Description<textarea name="description" maxLength={300} rows={3} defaultValue={p?.description} placeholder="Short description shown on the Products page" className={input} /></label>
      <label className={lab}>Tech<input name="tech" maxLength={80} defaultValue={p?.tech} placeholder="React, Node" className={input} /></label>
      <ImageUploadField name="image" defaultValue={p?.image ?? ''} label="Cover image (JPG, PNG, WebP · max 5 MB)" />
      <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
        <legend className="px-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[#718096]">License</legend>
        <label className="flex items-center gap-2 text-sm font-semibold text-navy-deep"><input type="checkbox" name="licenseOn" defaultChecked={p?.licenseOn} className="size-4" />Issue a license automatically when an order is delivered</label>
        <div className="grid grid-cols-3 gap-3">
          <label className={lab}>Type<select name="licenseType" defaultValue={p?.licenseType ?? 'Single Device'} className={input}>{LICENSE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className={lab}>Activations<input name="licenseMax" type="number" min={1} max={500} defaultValue={p?.licenseMax ?? 1} className={input} /></label>
          <label className={lab}>Term (days)<input name="licenseDays" type="number" min={0} max={3650} defaultValue={p?.licenseDays ?? 365} className={input} /></label>
        </div>
        <p className="text-xs font-medium text-muted">Term 0 means lifetime. Only applies to paid, delivered orders and only once per order.</p>
      </fieldset>
      <label className="flex items-center gap-2 text-sm font-semibold text-navy-deep"><input type="checkbox" name="featured" defaultChecked={p?.featured} className="size-4" />Featured (shown first, with a Featured badge)</label>
      <label className="flex items-center gap-2 text-sm font-semibold text-navy-deep"><input type="checkbox" name="listed" defaultChecked={p ? p.on_page === 'Shown' : true} className="size-4" />Show on the public Products page</label>
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
      <button type="submit" disabled={pending} className={`${btn.gold} justify-center disabled:opacity-70`}>{pending ? 'Saving…' : p ? 'Save changes' : 'Add product'}</button>
    </form>
  )
}
