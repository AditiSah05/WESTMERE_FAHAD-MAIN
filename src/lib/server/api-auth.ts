import 'server-only'
import { NextResponse } from 'next/server'
import { can, type Access, type ModuleKey } from '@/lib/admin/permissions'
import { getAdmin, type Admin } from './session'
import { getCustomer, type Customer } from './customer'

export type ApiAuthResult<T> =
  | { ok: true; actor: T }
  | { ok: false; response: NextResponse }

/** Standardised API route guard for admin endpoints: 401 when unauthenticated, 403 when lacking role permission. */
export async function requireApiModule(module: ModuleKey, access: Access = 'read'): Promise<ApiAuthResult<Admin>> {
  const admin = await getAdmin()
  if (!admin) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } }),
    }
  }
  if (!can(admin.role, module, access)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } }),
    }
  }
  return { ok: true, actor: admin }
}

/** Standardised API route guard for customer endpoints: 401 when unauthenticated. */
export async function requireApiCustomer(): Promise<ApiAuthResult<Customer>> {
  const customer = await getCustomer()
  if (!customer) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } }),
    }
  }
  return { ok: true, actor: customer }
}
