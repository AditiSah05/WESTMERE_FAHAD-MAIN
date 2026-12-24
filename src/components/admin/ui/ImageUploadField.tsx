'use client'

import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_BYTES = 5 * 1024 * 1024

/**
 * Shared image upload component for products, banners, sections and blog images.
 * Validates JPG/PNG/WebP up to 5 MB, previews before saving, and supports replace & delete.
 */
export default function ImageUploadField({
  name = 'image',
  defaultValue = '',
  label = 'Cover image',
}: {
  name?: string
  defaultValue?: string
  label?: string
}) {
  const [url, setUrl] = useState(defaultValue)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    if (!ALLOWED_TYPES.has(file.type)) {
      setError('Please choose a JPG, PNG, or WebP image.')
      return
    }
    if (file.size > MAX_BYTES) {
      setError('Image must be 5 MB or smaller.')
      return
    }

    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/admin/upload', { method: 'POST', body: fd })
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: string }
      if (!res.ok || !data.url) {
        setError(data.error ?? 'Upload failed.')
        return
      }
      setUrl(data.url)
    } catch {
      setError('Upload failed. Please try again.')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#718096]">{label}</span>
      <input type="hidden" name={name} value={url} />
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => handleFile(e.target.files?.[0])}
        className="hidden"
      />

      {url ? (
        <div className="overflow-hidden rounded-xl border border-line bg-slate-50">
          <div className="relative aspect-[16/9] max-h-44 w-full bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="Uploaded preview" className="h-full w-full object-cover" />
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line bg-white px-3 py-2 text-xs">
            <span className="truncate font-mono text-[11px] text-slate">{url}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 font-semibold text-navy-deep hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw size={12} className={busy ? 'animate-spin' : ''} />
                <span>Replace</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setUrl('')}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                <Trash2 size={12} />
                <span>Remove</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line bg-slate-50/70 px-4 py-6 text-xs text-slate transition hover:border-gold hover:bg-white disabled:opacity-50"
        >
          <ImagePlus size={20} className="text-gold" />
          <span className="font-semibold text-navy-deep">{busy ? 'Uploading…' : 'Click to upload image'}</span>
          <span className="text-[11px] text-muted">JPG, PNG or WebP · max 5 MB</span>
        </button>
      )}

      {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
    </div>
  )
}
