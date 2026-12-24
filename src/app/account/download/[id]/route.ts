import { NextResponse } from 'next/server'
import { getCustomer } from '@/lib/server/customer'
import { signDownloadToken } from '@/lib/server/download-token'
import { canDownload, packagesData } from '@/lib/server/licenses'
import { trustedIp } from '@/lib/server/ip'
import { db } from '@/lib/server/schema'

/** Ownership check -> mint short-lived signed URL (/account/download/file?token=...) -> redirect. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCustomer()
  if (!me) return NextResponse.redirect(new URL('/account/login?next=/account/downloads', req.url))

  const id = (await params).id
  if (!/^\d{1,12}$/.test(id)) return new NextResponse('Not found', { status: 404 })

  const pkg = (await packagesData()).packages.find((p) => p.id === id)
  if (!pkg) return new NextResponse('Not found', { status: 404 })

  const ok = await canDownload(me.userId, id)
  if (!ok) {
    await (await db()).query(
      `INSERT INTO shop_downloads (user_id, package_id, version, status, ip) VALUES ($1,$2,$3,$4,$5)`,
      [me.userId, id, pkg.version === '—' ? '' : pkg.version, 'Denied', trustedIp(req.headers) ?? ''],
    )
    return new NextResponse('You do not have access to this file.', { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }

  const token = signDownloadToken(me.userId, id, 60)
  const signedUrl = new URL('/account/download/file', req.url)
  signedUrl.searchParams.set('token', token)
  return NextResponse.redirect(signedUrl, { headers: { 'Cache-Control': 'no-store' } })
}
