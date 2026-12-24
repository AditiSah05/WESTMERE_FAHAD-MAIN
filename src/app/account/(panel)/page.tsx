import { ArrowRight, KeyRound, Receipt, Ticket } from 'lucide-react'
import Link from 'next/link'
import Card from '@/components/admin/ui/Card'
import PageHeader from '@/components/admin/ui/PageHeader'
import { sections } from '@/lib/account/sections'
import { requireCustomer } from '@/lib/server/customer'
import { customerLicenses } from '@/lib/server/licenses'
import { db } from '@/lib/server/schema'
import { counts } from '@/lib/server/shop'
import { profile } from '@/lib/server/shop-more'

export const metadata = { title: 'My account' }

export default async function Page() {
  const c = await requireCustomer()
  const { query } = await db()

  const [n, prof, recentOrders, licenses, recentDownloads, recentTickets] = await Promise.all([
    counts(c.userId),
    profile(c.userId),
    query<{ id: string; product: string; amount: number; payment_status: string; fulfilment: string; date: string }>(
      `SELECT o.id::text, p.name AS product, o.amount, o.payment_status, o.fulfilment, to_char(o.created_at, 'YYYY-MM-DD') AS date
       FROM shop_orders o JOIN shop_products p ON p.id = o.product_id
       WHERE o.user_id = $1 ORDER BY o.id DESC LIMIT 5`,
      [c.userId],
    ),
    customerLicenses(c.userId),
    query<{ id: string; name: string; status: string; date: string }>(
      `SELECT d.id::text, p.name, d.status, to_char(d.created_at, 'YYYY-MM-DD') AS date
       FROM shop_downloads d JOIN shop_packages p ON p.id = d.package_id
       WHERE d.user_id = $1 ORDER BY d.id DESC LIMIT 4`,
      [c.userId],
    ),
    query<{ id: string; subject: string; status: string; date: string }>(
      `SELECT id::text, subject, status, to_char(created_at, 'YYYY-MM-DD') AS date
       FROM shop_tickets WHERE user_id = $1 ORDER BY id DESC LIMIT 4`,
      [c.userId],
    ),
  ])

  const activeLicences = licenses.filter((l) => l.state === 'Active' || l.state === 'Pending').length
  const stats = [
    ['Total orders', n.orders],
    ['Active products', n.owned],
    ['Pending deliveries', n.pending],
    ['Active licences', activeLicences],
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${c.name.split(' ')[0] || 'there'}`}
        subtitle="Account summary, purchases, licences, recent transactions and activity."
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 min-[1025px]:grid-cols-4">
        {stats.map(([k, v]) => (
          <Card key={k} className="px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate">{k}</p>
            <p className="mt-1 text-2xl font-medium tracking-[-0.03em] text-navy-deep">{String(v)}</p>
          </Card>
        ))}
      </div>

      {/* Account Details & Licences */}
      <div className="grid gap-4 min-[1025px]:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy-deep">Account details</h2>
            <Link href="/account/profile" className="text-xs font-semibold text-gold hover:underline">
              Edit profile
            </Link>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-slate">Full name</dt>
              <dd className="mt-0.5 font-medium text-navy-deep">{String(prof.name || c.name || '—')}</dd>
            </div>
            <div>
              <dt className="text-slate">Email</dt>
              <dd className="mt-0.5 truncate font-medium text-navy-deep">{String(prof.email || c.email)}</dd>
            </div>
            <div>
              <dt className="text-slate">Phone</dt>
              <dd className="mt-0.5 font-medium text-navy-deep">{String(prof.phone || 'Not added')}</dd>
            </div>
            <div>
              <dt className="text-slate">Company</dt>
              <dd className="mt-0.5 font-medium text-navy-deep">{String(prof.company || '—')}</dd>
            </div>
          </dl>
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-deep">
              <KeyRound size={15} className="text-gold" /> Licences
            </h2>
            <Link href="/account/licenses" className="text-xs font-semibold text-gold hover:underline">
              View all
            </Link>
          </div>
          {licenses.length === 0 ? (
            <p className="text-xs text-slate">No licences assigned yet.</p>
          ) : (
            <ul className="divide-y divide-line text-xs">
              {licenses.slice(0, 4).map((l) => (
                <li key={l.id} className="flex items-center justify-between py-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy-deep">{l.product}</p>
                    <p className="font-mono text-[11px] text-slate">{l.key}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      l.state === 'Active'
                        ? 'bg-emerald-50 text-emerald-700'
                        : l.state === 'Pending'
                          ? 'bg-blue-50 text-blue-700'
                          : l.state === 'Expired'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {l.state}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Recent Purchases & Activity */}
      <div className="grid gap-4 min-[1025px]:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-deep">
              <Receipt size={15} className="text-gold" /> Recent purchases & transactions
            </h2>
            <Link href="/account/orders" className="text-xs font-semibold text-gold hover:underline">
              All orders
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="text-xs text-slate">No orders yet. Browse products to get started.</p>
          ) : (
            <ul className="divide-y divide-line text-xs">
              {recentOrders.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy-deep">
                      #WM-{o.id} · {o.product}
                    </p>
                    <p className="text-[11px] text-slate">
                      {o.date} · {o.fulfilment}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-navy-deep">₹{o.amount.toLocaleString('en-IN')}</p>
                    <p className="text-[11px] text-slate">{o.payment_status}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-deep">
              <Ticket size={15} className="text-gold" /> Recent activity
            </h2>
            <Link href="/account/notifications" className="text-xs font-semibold text-gold hover:underline">
              Notifications
            </Link>
          </div>
          {recentDownloads.length === 0 && recentTickets.length === 0 ? (
            <p className="text-xs text-slate">No recent downloads or support tickets.</p>
          ) : (
            <ul className="divide-y divide-line text-xs">
              {recentDownloads.map((d) => (
                <li key={`d-${d.id}`} className="flex items-center justify-between py-2">
                  <span className="truncate font-medium text-navy-deep">
                    Download: {d.name} ({d.status})
                  </span>
                  <span className="text-[11px] text-slate">{d.date}</span>
                </li>
              ))}
              {recentTickets.map((t) => (
                <li key={`t-${t.id}`} className="flex items-center justify-between py-2">
                  <span className="truncate font-medium text-navy-deep">
                    Ticket: {t.subject} ({t.status})
                  </span>
                  <span className="text-[11px] text-slate">{t.date}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Quick Section Links */}
      <div className="grid gap-4 min-[601px]:grid-cols-2 min-[1025px]:grid-cols-3">
        {sections
          .filter((s) => s.slug)
          .map(({ slug, label, icon: Icon }) => (
            <Link
              key={slug}
              href={`/account/${slug}`}
              className="group flex items-center justify-between rounded-[14px] border border-line bg-white px-5 py-4 text-sm font-semibold text-navy-deep transition hover:border-gold/50 hover:shadow-[0_8px_20px_rgba(27,42,74,0.06)]"
            >
              <span className="flex items-center gap-3">
                <Icon size={18} className="text-gold" />
                {label}
              </span>
              <ArrowRight size={15} className="text-muted transition group-hover:translate-x-0.5" />
            </Link>
          ))}
      </div>
    </div>
  )
}
