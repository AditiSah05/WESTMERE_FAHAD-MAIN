import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const FALLBACK_KEY = randomBytes(32).toString('hex')

function secret(): string {
  return process.env.AUTH_ENCRYPTION_KEY || FALLBACK_KEY
}

export type DownloadPayload = {
  userId: string
  packageId: string
  exp: number
}

/** Create a short-lived HMAC-SHA256 signed download token (default 60s TTL). */
export function signDownloadToken(userId: string, packageId: string, ttlSeconds = 60): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds
  const data = Buffer.from(JSON.stringify({ userId, packageId, exp })).toString('base64url')
  const sig = createHmac('sha256', secret()).update(data).digest('base64url')
  return `${data}.${sig}`
}

/** Verify signature and expiration of a download token. */
export function verifyDownloadToken(token: string): DownloadPayload | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [data, sig] = parts
  if (!data || !sig) return null

  const expected = createHmac('sha256', secret()).update(data).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as DownloadPayload
    if (!parsed.userId || !parsed.packageId || typeof parsed.exp !== 'number') return null
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null
    return parsed
  } catch {
    return null
  }
}
