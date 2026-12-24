export const LICENSE_TYPES = ['Single Device', 'Multi Device', 'Subscription'] as const
export const AVAILABILITY = ['After purchase', 'Licensed users', 'All customers'] as const
export const FORMATS = ['ZIP', 'EXE', 'PDF', 'DMG', 'Other'] as const
/** Shown status. Revoked beats Expired beats Pending (no activation yet). */
export type LicenseState = 'Active' | 'Pending' | 'Expired' | 'Revoked'

/** WM-XXXXX-XXXXX-XXXXX-XXXXX from a 32-letter alphabet without look-alike characters. */
export function makeKey(bytes: Uint8Array): string {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const c = Array.from(bytes, (b) => a[b % a.length]).join('')
  if (c.length >= 20) {
    return `WM-${c.slice(0, 5)}-${c.slice(5, 10)}-${c.slice(10, 15)}-${c.slice(15, 20)}`
  }
  return `WM-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`
}
