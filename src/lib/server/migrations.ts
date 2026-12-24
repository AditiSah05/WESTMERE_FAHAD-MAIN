import 'server-only'
import type { Query } from './db'

type Migration = {
  version: number
  name: string
  statements: string[]
}

/**
 * Versioned, idempotent SQL migrations.
 * Applied once per database in ascending version order and recorded in `schema_migrations`.
 * Never drops, resets, or reseeds existing production data.
 */
const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_products_pricing_archive',
    statements: [
      `ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS original_price integer`,
      `ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS sale_price integer`,
      `ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false`,
      `ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`,
      `UPDATE shop_products SET original_price = price, sale_price = price WHERE original_price IS NULL OR sale_price IS NULL`,
    ],
  },
  {
    version: 2,
    name: '002_licences_constraints',
    statements: [
      `ALTER TABLE shop_licenses ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'auto'`,
      `ALTER TABLE shop_licenses ADD COLUMN IF NOT EXISTS device_key text NOT NULL DEFAULT ''`,
      `ALTER TABLE shop_licenses ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'`,
      `ALTER TABLE shop_licenses ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`,
      `UPDATE shop_licenses SET status = CASE WHEN revoked THEN 'revoked' WHEN expires_at IS NOT NULL AND expires_at < now() THEN 'expired' ELSE 'active' END`,
      `CREATE UNIQUE INDEX IF NOT EXISTS shop_licenses_active_product_device_uq ON shop_licenses (product_id, device_key) WHERE status = 'active' AND device_key <> ''`,
    ],
  },
  {
    version: 3,
    name: '003_payments_invoices_expenses',
    statements: [
      `CREATE TABLE IF NOT EXISTS payments (
        id bigserial PRIMARY KEY,
        customer_id uuid REFERENCES shop_users(id) ON DELETE SET NULL,
        order_id bigint REFERENCES shop_orders(id) ON DELETE SET NULL,
        client_name text NOT NULL DEFAULT '',
        amount integer NOT NULL CHECK (amount >= 0),
        method text NOT NULL DEFAULT 'UPI',
        reference text NOT NULL DEFAULT '',
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'received', 'failed')),
        paid_at timestamptz,
        deleted_at timestamptz,
        note text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS payments_status_idx ON payments (status) WHERE deleted_at IS NULL`,
      `CREATE TABLE IF NOT EXISTS invoices (
        id bigserial PRIMARY KEY,
        number text NOT NULL UNIQUE,
        payment_id bigint NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
        storage_path text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS expenses (
        id bigserial PRIMARY KEY,
        title text NOT NULL,
        category text NOT NULL DEFAULT 'Operations',
        amount integer NOT NULL CHECK (amount >= 0),
        incurred_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  },
  {
    version: 4,
    name: '004_cms_draft_published',
    statements: [
      `ALTER TABLE site_content ADD COLUMN IF NOT EXISTS draft jsonb`,
      `ALTER TABLE site_content ADD COLUMN IF NOT EXISTS published jsonb`,
      `ALTER TABLE site_content ADD COLUMN IF NOT EXISTS published_at timestamptz`,
      `UPDATE site_content SET published = value, draft = value, published_at = updated_at WHERE published IS NULL`,
      `CREATE TABLE IF NOT EXISTS cms_posts (
        id bigserial PRIMARY KEY,
        kind text NOT NULL DEFAULT 'blog',
        slug text NOT NULL UNIQUE,
        title text NOT NULL,
        category text NOT NULL DEFAULT '',
        image text NOT NULL DEFAULT '',
        seo_title text NOT NULL DEFAULT '',
        seo_description text NOT NULL DEFAULT '',
        draft jsonb NOT NULL DEFAULT '{}'::jsonb,
        published jsonb,
        status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
        published_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  },
  {
    version: 5,
    name: '005_enquiries_email_log',
    statements: [
      `CREATE TABLE IF NOT EXISTS enquiries (
        id bigserial PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL,
        phone text NOT NULL DEFAULT '',
        company text NOT NULL DEFAULT '',
        message text NOT NULL,
        request_id text NOT NULL UNIQUE,
        status text NOT NULL DEFAULT 'new',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS email_log (
        id bigserial PRIMARY KEY,
        template text NOT NULL,
        recipient text NOT NULL,
        subject text NOT NULL DEFAULT '',
        status text NOT NULL CHECK (status IN ('queued', 'sent', 'failed')),
        provider_id text NOT NULL DEFAULT '',
        error text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  },
  {
    version: 6,
    name: '006_media_assets_metadata',
    statements: [
      `ALTER TABLE site_media ADD COLUMN IF NOT EXISTS filename text NOT NULL DEFAULT ''`,
      `ALTER TABLE site_media ADD COLUMN IF NOT EXISTS size_bytes integer NOT NULL DEFAULT 0`,
      `ALTER TABLE site_media ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()`,
    ],
  },
  {
    version: 7,
    name: '007_crm_coupons_integrations',
    statements: [
      `CREATE TABLE IF NOT EXISTS coupons (
        id bigserial PRIMARY KEY,
        code text NOT NULL UNIQUE,
        discount_text text NOT NULL,
        applies_to text NOT NULL DEFAULT 'All digital products',
        customer_segment text NOT NULL DEFAULT 'All customers',
        usage_current integer NOT NULL DEFAULT 0,
        usage_limit integer NOT NULL DEFAULT 100,
        min_spend integer NOT NULL DEFAULT 0,
        expires_at timestamptz,
        status text NOT NULL DEFAULT 'Active',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS crm_leads (
        id bigserial PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL,
        phone text NOT NULL DEFAULT '',
        company text NOT NULL DEFAULT '',
        service text NOT NULL DEFAULT '',
        value integer NOT NULL DEFAULT 0,
        stage text NOT NULL DEFAULT 'New Lead',
        source text NOT NULL DEFAULT 'Website',
        owner text NOT NULL DEFAULT 'Admin',
        status text NOT NULL DEFAULT 'Active',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS crm_followups (
        id bigserial PRIMARY KEY,
        lead_id bigint REFERENCES crm_leads(id) ON DELETE CASCADE,
        title text NOT NULL,
        due_at timestamptz NOT NULL DEFAULT now(),
        done boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS support_projects (
        id bigserial PRIMARY KEY,
        name text NOT NULL,
        client text NOT NULL DEFAULT '',
        category text NOT NULL DEFAULT 'Web Development',
        progress integer NOT NULL DEFAULT 0,
        due_date text NOT NULL DEFAULT '',
        status text NOT NULL DEFAULT 'Active',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS integrations_config (
        id text PRIMARY KEY,
        name text NOT NULL,
        slug text NOT NULL UNIQUE,
        category text NOT NULL,
        description text NOT NULL DEFAULT '',
        status text NOT NULL DEFAULT 'Disconnected',
        details text NOT NULL DEFAULT '',
        last_sync timestamptz,
        docs_url text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS webhook_endpoints (
        id bigserial PRIMARY KEY,
        name text NOT NULL,
        url text NOT NULL,
        events jsonb NOT NULL DEFAULT '[]'::jsonb,
        status text NOT NULL DEFAULT 'Active',
        success_rate text NOT NULL DEFAULT '100%',
        last_triggered timestamptz,
        secret_hash text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS api_keys (
        id bigserial PRIMARY KEY,
        name text NOT NULL,
        key_prefix text NOT NULL,
        key_hash text NOT NULL UNIQUE,
        scope text NOT NULL DEFAULT 'Read Only',
        last_used_at timestamptz,
        status text NOT NULL DEFAULT 'Active',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  },
]

export async function runMigrations(query: Query): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY,
      name text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `)
  const rows = await query<{ version: number }>(`SELECT version FROM schema_migrations`)
  const applied = new Set(rows.map((r) => Number(r.version)))

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue
    for (const stmt of m.statements) {
      await query(stmt)
    }
    await query(`INSERT INTO schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING`, [
      m.version,
      m.name,
    ])
  }
}
