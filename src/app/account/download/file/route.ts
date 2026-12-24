import { NextResponse } from 'next/server'
import { getCustomer } from '@/lib/server/customer'
import { verifyDownloadToken } from '@/lib/server/download-token'
import { canDownload, packagesData } from '@/lib/server/licenses'
import { trustedIp } from '@/lib/server/ip'
import { db } from '@/lib/server/schema'

/** Verify short-lived signed download token + active session + ownership, log download, and redirect. */
export async function GET(req: Request) {
  const me = await getCustomer()
  if (!me) return new NextResponse('Authentication required.', { status: 401, headers: { 'Cache-Control': 'no-store' } })

  const token = new URL(req.url).searchParams.get('token') ?? ''
  const payload = verifyDownloadToken(token)
  if (!payload || payload.userId !== me.userId) {
    return new NextResponse('Download link expired or invalid.', { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }

  const pkg = (await packagesData()).packages.find((p) => p.id === payload.packageId)
  if (!pkg) return new NextResponse('Not found', { status: 404 })

  const ok = await canDownload(me.userId, payload.packageId)
  await (await db()).query(
    `INSERT INTO shop_downloads (user_id, package_id, version, status, ip) VALUES ($1,$2,$3,$4,$5)`,
    [me.userId, payload.packageId, pkg.version === '—' ? '' : pkg.version, ok ? 'Success' : 'Denied', trustedIp(req.headers) ?? ''],
  )

  if (!ok) {
    return new NextResponse('You do not have access to this file.', { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }

  return NextResponse.redirect(pkg.url, { headers: { 'Cache-Control': 'no-store' } })
}
