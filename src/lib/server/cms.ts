import 'server-only'
import { db } from './schema'

export type PageType = 'Homepage' | 'Standard' | 'Listing' | 'Legal'
export type CmsStatus = 'Published' | 'Draft'

export type CmsPageItem = {
  id: string
  name: string
  slug: string
  pageType: PageType
  lastUpdated: string
  author: string
  seoScore: number
  status: CmsStatus
}

export type HomepageSectionItem = {
  id: string
  name: string
  subtitle?: string
  isEnabled: boolean
  status: CmsStatus
}

export type RecentBlogArticleItem = {
  id: string
  title: string
  author: string
  category: string
  lastUpdated: string
  status: CmsStatus
  thumbnailBg: string
  thumbnailIcon: string
}

export type MediaAssetItem = {
  id: string
  title: string
  type: 'photo' | 'brand' | 'ui' | 'wave'
  previewBg: string
  label?: string
}

export type SeoHealthOverview = {
  score: number
  completePagesCount: number
  missingMetaCount: number
  duplicateTitleCount: number
  notIndexedCount: number
}

export type PendingContentChange = {
  id: string
  title: string
  actionLabel: string
}

export type RecentCmsActivity = {
  id: string
  type: 'update' | 'create' | 'publish' | 'section'
  title: string
  author: string
  timestamp: string
}

export type CmsOverview = {
  stats: {
    totalPages: { label: string; value: number; subtext: string }
    publishedPages: { label: string; value: number; subtext: string }
    draftPages: { label: string; value: number; subtext: string }
    blogArticles: { label: string; value: number; subtext: string }
    mediaAssets: { label: string; value: number; subtext: string }
    pendingChanges: { label: string; value: number; subtext: string }
  }
  pages: CmsPageItem[]
  homepageSections: HomepageSectionItem[]
  recentArticles: RecentBlogArticleItem[]
  mediaAssets: MediaAssetItem[]
  seoHealth: SeoHealthOverview
  pendingChanges: PendingContentChange[]
  recentActivity: RecentCmsActivity[]
}

/** Real PostgreSQL-backed CMS overview from `site_content`, `cms_posts`, and `site_media` (zero demo/seed rows). */
export async function getCmsOverview(): Promise<CmsOverview> {
  const { query } = await db()

  const [sections, posts, media] = await Promise.all([
    query<{ key: string; published: unknown; draft: unknown; updated_at: string }>(
      `SELECT key, published, draft, to_char(updated_at, 'DD Mon YYYY, HH24:MI') AS updated_at FROM site_content ORDER BY key`,
    ),
    query<{ id: string; kind: string; slug: string; title: string; category: string; seo_title: string; seo_description: string; status: string; updated_at: string }>(
      `SELECT id::text, kind, slug, title, category, seo_title, seo_description, status, to_char(updated_at, 'DD Mon YYYY, HH24:MI') AS updated_at
       FROM cms_posts ORDER BY id DESC LIMIT 100`,
    ),
    query<{ slot: string; filename: string }>(
      `SELECT slot, COALESCE(NULLIF(filename, ''), slot) AS filename FROM site_media ORDER BY updated_at DESC LIMIT 50`,
    ),
  ])

  const pages: CmsPageItem[] = posts.map((p) => ({
    id: p.id,
    name: p.title,
    slug: p.slug,
    pageType: 'Standard',
    lastUpdated: p.updated_at,
    author: 'Admin',
    seoScore: p.seo_title && p.seo_description ? 100 : 60,
    status: p.status === 'published' ? 'Published' : 'Draft',
  }))

  const homepageSections: HomepageSectionItem[] = sections.map((s) => ({
    id: s.key,
    name: s.key,
    isEnabled: true,
    status: s.published ? 'Published' : 'Draft',
  }))

  const recentArticles: RecentBlogArticleItem[] = posts
    .filter((p) => p.kind === 'blog')
    .map((p) => ({
      id: p.id,
      title: p.title,
      author: 'Admin',
      category: p.category || 'General',
      lastUpdated: p.updated_at,
      status: p.status === 'published' ? 'Published' : 'Draft',
      thumbnailBg: 'bg-slate-100',
      thumbnailIcon: 'file',
    }))

  const mediaAssets: MediaAssetItem[] = media.map((m) => ({
    id: m.slot,
    title: m.filename,
    type: 'photo',
    previewBg: 'bg-slate-100',
    label: m.slot,
  }))

  const publishedCount = pages.filter((p) => p.status === 'Published').length
  const draftCount = pages.filter((p) => p.status === 'Draft').length

  return {
    stats: {
      totalPages: { label: 'Total Pages & Posts', value: pages.length, subtext: 'Tracked in cms_posts' },
      publishedPages: { label: 'Published', value: publishedCount, subtext: 'Live on public site' },
      draftPages: { label: 'Drafts', value: draftCount, subtext: 'Unpublished edits' },
      blogArticles: { label: 'Blog Articles', value: recentArticles.length, subtext: 'Blog entries' },
      mediaAssets: { label: 'Media Assets', value: mediaAssets.length, subtext: 'Stored in site_media' },
      pendingChanges: { label: 'Content Blocks', value: homepageSections.length, subtext: 'Stored in site_content' },
    },
    pages,
    homepageSections,
    recentArticles,
    mediaAssets,
    seoHealth: {
      score: pages.length ? Math.round(pages.reduce((s, p) => s + p.seoScore, 0) / pages.length) : 100,
      completePagesCount: pages.filter((p) => p.seoScore === 100).length,
      missingMetaCount: pages.filter((p) => p.seoScore < 100).length,
      duplicateTitleCount: 0,
      notIndexedCount: draftCount,
    },
    pendingChanges: [],
    recentActivity: [],
  }
}
