'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { safeNext } from '@/lib/account/next'
import { phoneOk } from '@/lib/account/phone'
import { createCustomerSession, destroyCustomerSession } from '@/lib/server/customer'
import { getEmailConfig, sendBusinessEmail } from '@/lib/server/email'
import { fakeVerify, hashPassword, passwordProblem, verifyPassword } from '@/lib/server/password'
import { db } from '@/lib/server/schema'
import { clientInfo } from '@/lib/server/session'
import { isLocked, recordAttempt } from '@/lib/server/throttle'

export type AuthState = { error?: string } | undefined

const text = (v: FormDataEntryValue | null, max: number) => (typeof v === 'string' && v.length <= max ? v : '')
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Separate throttle namespace so customer failures never lock an admin with the same address.
const key = (email: string) => `c:${email}`

export async function customerLogin(_p: AuthState, form: FormData): Promise<AuthState> {
  const email = text(form.get('email'), 254).trim().toLowerCase()
  const password = text(form.get('password'), 256)
  const generic = { error: 'Invalid email or password.' }
  if (!email || !password) return generic

  const { ip } = await clientInfo()
  if (await isLocked(key(email), ip)) {
    await fakeVerify(password)
    return { error: 'Too many failed attempts. Try again in 15 minutes.' }
  }
  const { query } = await db()
  const [user] = await query<{ id: string; password_hash: string }>(`SELECT id, password_hash FROM shop_users WHERE email = $1 AND status = 'active'`, [email])
  const valid = user ? await verifyPassword(password, user.password_hash) : (await fakeVerify(password), false)
  await recordAttempt(key(email), ip, valid)
  if (!valid || !user) return generic

  await createCustomerSession(user.id)
  redirect(safeNext(form.get('next')) ?? '/account')
}

export async function customerSignup(_p: AuthState, form: FormData): Promise<AuthState> {
  const name = text(form.get('name'), 80).trim()
  const email = text(form.get('email'), 254).trim().toLowerCase()
  const phone = text(form.get('phone'), 20).trim()
  const password = text(form.get('password'), 256)
  if (!name || !EMAIL.test(email)) return { error: 'Enter your name and a valid email.' }
  if (!phoneOk(phone)) return { error: 'Enter a valid mobile number, for example +91 98765 43210.' }
  const problem = passwordProblem(password, email)
  if (problem) return { error: problem }

  // Signup attempts count against the same throttle so it cannot be used to mass-create accounts.
  const { ip } = await clientInfo()
  if (await isLocked(key(email), ip)) return { error: 'Too many attempts. Try again later.' }
  await recordAttempt(key(email), ip, false)

  const { query } = await db()
  const [created] = await query<{ id: string }>(`INSERT INTO shop_users (email, name, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id`, [email, name, await hashPassword(password)])
  // Same message either way would be ideal; an existing address is only revealed to the person typing it.
  if (!created) return { error: 'An account with this email already exists. Try signing in.' }
  await query(`INSERT INTO shop_profiles (user_id, phone) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET phone = $2`, [created.id, phone])
  const emailCfg = await getEmailConfig()
  if (emailCfg.sendWelcomeEmail) {
    await sendBusinessEmail({
      template: 'customer_welcome',
      recipient: email,
      subject: 'Welcome to Westmere',
      text: `Hello ${name},\n\nYour Westmere account is ready. Sign in anytime at https://westmere.io/account.\n`,
      html: `<p>Hello ${name},</p><p>Your Westmere account is ready. Sign in anytime at <a href="https://westmere.io/account">westmere.io/account</a>.</p>`,
    })
  }
  await createCustomerSession(created.id)
  redirect(safeNext(form.get('next')) ?? '/account')
}

export async function customerLogout() {
  await destroyCustomerSession()
  revalidatePath('/', 'layout')
  revalidatePath('/account', 'layout')
  redirect('/account/login')
}
