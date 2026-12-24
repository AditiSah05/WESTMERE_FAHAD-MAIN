import { NextResponse } from 'next/server'
import { requireApiModule } from '@/lib/server/api-auth'
import { deleteUploadedImageIfUnused, saveUploadedImage } from '@/lib/server/media'

/** Admin-only shared image upload endpoint (JPG/PNG/WebP up to 5 MB, magic-byte validated). */
export async function POST(req: Request) {
  const auth = await requireApiModule('products', 'write')
  if (!auth.ok) return auth.response

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Select an image file to upload.' }, { status: 400 })
  }

  const saved = await saveUploadedImage(file)
  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: 400 })
  }

  return NextResponse.json(saved, { status: 201, headers: { 'Cache-Control': 'no-store' } })
}

/** Admin-only cleanup: deletes an uploaded image only if nothing references it in the DB. */
export async function DELETE(req: Request) {
  const auth = await requireApiModule('products', 'write')
  if (!auth.ok) return auth.response

  const target = new URL(req.url).searchParams.get('target') ?? ''
  if (!target) return NextResponse.json({ error: 'Missing target.' }, { status: 400 })

  const deleted = await deleteUploadedImageIfUnused(target)
  return NextResponse.json({ ok: true, deleted }, { headers: { 'Cache-Control': 'no-store' } })
}
