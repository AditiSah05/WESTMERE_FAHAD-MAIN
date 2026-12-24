import 'server-only'
import { defaultAbout, type About } from '@/lib/about-content'
import { defaultHomeAbout, type HomeAbout } from '@/lib/home-about-content'
import { db } from './schema'

export type ComparisonRow = { otherText: string; ourText: string }
export type Story = { title: string; paragraphs: string[] }
export type Socials = { instagram: string; facebook: string }
export type ContentKey = 'comparison' | 'story' | 'socials' | 'about' | 'homeAbout'
export type ContentValue = ComparisonRow[] | Story | Socials | About | HomeAbout

export const defaultComparison: ComparisonRow[] = [
  { otherText: 'Vanity metrics likes, impressions, no revenue focus', ourText: 'Every campaign tracked to ROAS, CPR, and actual revenue' },
  { otherText: 'One-size content same post format for every brand', ourText: 'Platform-specific content Reels, UGC, static based on what works' },
  { otherText: 'Influencer collabs with no result tracking', ourText: 'Influencer campaigns measured by reach, saves, and link clicks' },
  { otherText: 'Monthly reports with no clear next steps', ourText: 'Weekly updates with numbers + what we are doing next week' },
  { otherText: 'Extra charges for revisions and edits', ourText: 'Revisions included no surprise invoices' },
]

export const defaultSocials: Socials = { instagram: 'https://www.instagram.com/westmere.io/', facebook: 'https://www.facebook.com/profile.php?id=61590820286108' }

export const defaultStory: Story = {
  title: 'Our story',
  paragraphs: [
    "Westmere was founded on a simple premise: the gap between design agencies and development shops was too wide. Design agencies delivered mockups that couldn't scale, while development shops built functional apps that felt dry and uninspiring.",
    "We brought both worlds under one roof. Today, we craft bespoke digital experiences that feel premium, perform at lightspeed, and convert users seamlessly. We don't just build websites; we design products and write code that drives revenue.",
    'Founded in 2023 as a boutique creative lab, Westmere unites design and clean, modern engineering from our office in Pune.',
  ],
}

let seeded = false

/** Seed CMS entries from built-in defaults once if missing so nothing disappears at switch-over. */
async function ensureSeeded() {
  if (seeded) return
  seeded = true
  try {
    const { query } = await db()
    const defaults: [ContentKey, ContentValue][] = [
      ['comparison', defaultComparison],
      ['story', defaultStory],
      ['socials', defaultSocials],
      ['about', defaultAbout],
      ['homeAbout', defaultHomeAbout],
    ]
    for (const [k, v] of defaults) {
      const json = JSON.stringify(v)
      await query(
        `INSERT INTO site_content (key, value, draft, published, published_at)
         VALUES ($1, $2::jsonb, $2::jsonb, $2::jsonb, now())
         ON CONFLICT (key) DO NOTHING`,
        [k, json],
      )
    }
  } catch {
    seeded = false
  }
}

/** Public site reads ONLY published content (never unpublished drafts). */
async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    await ensureSeeded()
    const [row] = await (await db()).query<{ published: T | null; value: T | null }>(
      `SELECT published, value FROM site_content WHERE key = $1`,
      [key],
    )
    return row?.published ?? row?.value ?? fallback
  } catch {
    return fallback
  }
}

/** Admin editor reads the latest draft (falling back to published/default). */
export async function readDraft<T>(key: ContentKey, fallback: T): Promise<T> {
  try {
    await ensureSeeded()
    const [row] = await (await db()).query<{ draft: T | null; published: T | null; value: T | null }>(
      `SELECT draft, published, value FROM site_content WHERE key = $1`,
      [key],
    )
    return row?.draft ?? row?.published ?? row?.value ?? fallback
  } catch {
    return fallback
  }
}

export const getComparison = () => read('comparison', defaultComparison)
export const getStory = () => read('story', defaultStory)
export const getAbout = () => read<About>('about', defaultAbout)
export const getHomeAbout = () => read<HomeAbout>('homeAbout', defaultHomeAbout)
export const getSocials = () => read('socials', defaultSocials)

/** Save to draft only without changing what the public site renders. */
export async function writeDraft(key: ContentKey, value: ContentValue) {
  await (await db()).query(
    `INSERT INTO site_content (key, value, draft)
     VALUES ($1, $2::jsonb, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET draft = $2::jsonb, updated_at = now()`,
    [key, JSON.stringify(value)],
  )
}

/** Publish the saved draft (copies draft -> published & updates published_at). */
export async function publishContent(key: ContentKey) {
  await (await db()).query(
    `UPDATE site_content
     SET published = COALESCE(draft, value),
         value = COALESCE(draft, value),
         published_at = now(),
         updated_at = now()
     WHERE key = $1`,
    [key],
  )
}

/** Save to draft and immediately publish to the live site. */
export async function writeContent(key: ContentKey, value: ContentValue) {
  const json = JSON.stringify(value)
  await (await db()).query(
    `INSERT INTO site_content (key, value, draft, published, published_at)
     VALUES ($1, $2::jsonb, $2::jsonb, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, draft = $2::jsonb, published = $2::jsonb, published_at = now(), updated_at = now()`,
    [key, json],
  )
}
