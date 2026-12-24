import 'server-only'
import { db } from './schema'

export type LeadSource = 'Website' | 'WhatsApp' | 'LinkedIn' | 'Google Ads' | 'Referral' | 'Instagram' | 'Other'
export type LeadStatus = 'New Lead' | 'Contacted' | 'Qualified' | 'Proposal Sent' | 'Negotiation' | 'Won' | 'Lost'

export type Lead = {
  id: string
  name: string
  company: string
  initials: string
  avatarColor: string
  email: string
  phone: string
  source: LeadSource
  service: string
  owner: string
  ownerName: string
  score: number
  status: LeadStatus
  nextFollowUp: string
  value: number
  created: string
}

export type DealCardItem = {
  id: string
  name: string
  company: string
  service: string
  value: number
  valueFormatted: string
  closeDate: string
  assignee: string
  assigneeColor: string
  priority: 'High' | 'Medium' | 'Low' | 'Won'
  isWon?: boolean
}

export type DealStage = {
  key: string
  title: string
  count: number
  totalAmountFormatted: string
  deals: DealCardItem[]
}

export type TodayFollowUp = {
  id: string
  name: string
  company: string
  initials: string
  avatarColor: string
  time: string
  actionType: 'call' | 'whatsapp' | 'email'
}

export type CrmActivity = {
  id: string
  type: 'deal_stage' | 'lead_new' | 'followup_done' | 'proposal' | 'deal_won'
  title: string
  description: string
  time: string
  icon: 'zap' | 'userPlus' | 'checkCircle' | 'fileText' | 'trophy'
  color: 'amber' | 'blue' | 'green' | 'purple'
}

export type CrmOverview = {
  stats: {
    totalLeads: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    newLeads: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    qualifiedLeads: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    activeDeals: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    pipelineValue: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    weightedPipeline: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    wonRevenue: { label: string; value: string; badge: string; subtext: string; spark: number[] }
    pendingFollowUps: { label: string; value: string; badge: string; subtext: string; spark: number[] }
  }
  pipeline: DealStage[]
  leads: Lead[]
  todayFollowUps: TodayFollowUp[]
  recentActivities: CrmActivity[]
  leadTrend: {
    period: string
    labels: string[]
    values: number[]
  }
  wonVsLost: {
    total: number
    won: number
    lost: number
    wonPct: string
    lostPct: string
  }
  leadsBySource: {
    source: string
    pct: number
    color: string
  }[]
  counts: {
    allLeads: number
    contacts: number
    companies: number
    deals: number
    followUps: number
    tasks: number
  }
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

/** Real PostgreSQL-backed CRM overview from `crm_leads`, `enquiries`, and `crm_followups` (zero demo/seed rows). */
export async function getCrmOverview(): Promise<CrmOverview> {
  const { query } = await db()

  const [leadRows, enquiryRows, followRows] = await Promise.all([
    query<{
      id: string
      name: string
      email: string
      phone: string
      company: string
      service: string
      value: number
      stage: string
      source: string
      owner: string
      created: string
    }>(
      `SELECT id::text, name, email, phone, company, service, value, stage, source, owner, to_char(created_at, 'DD Mon YYYY') AS created
       FROM crm_leads ORDER BY id DESC LIMIT 200`,
    ),
    query<{
      id: string
      name: string
      email: string
      phone: string
      company: string
      message: string
      created: string
    }>(
      `SELECT id::text, name, email, phone, company, message, to_char(created_at, 'DD Mon YYYY') AS created
       FROM enquiries ORDER BY id DESC LIMIT 100`,
    ),
    query<{ id: string; title: string; due_at: string; name: string; company: string }>(
      `SELECT f.id::text, f.title, to_char(f.due_at, 'HH24:MI') AS due_at, COALESCE(l.name, 'Lead') AS name, COALESCE(l.company, '') AS company
       FROM crm_followups f LEFT JOIN crm_leads l ON l.id = f.lead_id
       WHERE NOT f.done ORDER BY f.due_at ASC LIMIT 20`,
    ),
  ])

  const makeInitials = (name: string) => {
    const words = name.trim().split(/\s+/).filter(Boolean)
    return words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase() : (words[0]?.[0] ?? 'L').toUpperCase()
  }

  const leads: Lead[] = [
    ...leadRows.map((r) => ({
      id: r.id,
      name: r.name,
      company: r.company || '—',
      initials: makeInitials(r.name),
      avatarColor: 'bg-blue-100 text-blue-700',
      email: r.email,
      phone: r.phone || '—',
      source: (['Website', 'WhatsApp', 'LinkedIn', 'Google Ads', 'Referral', 'Instagram', 'Other'].includes(r.source) ? r.source : 'Website') as LeadSource,
      service: r.service || 'General',
      owner: makeInitials(r.owner),
      ownerName: r.owner || 'Admin',
      score: 70,
      status: (['New Lead', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiation', 'Won', 'Lost'].includes(r.stage) ? r.stage : 'New Lead') as LeadStatus,
      nextFollowUp: '—',
      value: r.value,
      created: r.created,
    })),
    ...enquiryRows.map((e) => ({
      id: `enq-${e.id}`,
      name: e.name,
      company: e.company || '—',
      initials: makeInitials(e.name),
      avatarColor: 'bg-amber-100 text-amber-700',
      email: e.email,
      phone: e.phone || '—',
      source: 'Website' as LeadSource,
      service: e.message.slice(0, 40) || 'Contact Enquiry',
      owner: 'AD',
      ownerName: 'Admin',
      score: 80,
      status: 'New Lead' as LeadStatus,
      nextFollowUp: '—',
      value: 0,
      created: e.created,
    })),
  ]

  const stages: LeadStatus[] = ['New Lead', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiation', 'Won']
  const pipeline: DealStage[] = stages.map((st) => {
    const items = leads.filter((l) => l.status === st)
    const sum = items.reduce((s, l) => s + l.value, 0)
    return {
      key: st.toLowerCase().replace(/\s+/g, '_'),
      title: st,
      count: items.length,
      totalAmountFormatted: inr(sum),
      deals: items.map((l) => ({
        id: l.id,
        name: l.name,
        company: l.company,
        service: l.service,
        value: l.value,
        valueFormatted: inr(l.value),
        closeDate: l.created,
        assignee: l.owner,
        assigneeColor: l.avatarColor,
        priority: st === 'Won' ? 'Won' : 'Medium',
        isWon: st === 'Won',
      })),
    }
  })

  const wonLeads = leads.filter((l) => l.status === 'Won')
  const lostLeads = leads.filter((l) => l.status === 'Lost')
  const totalPipelineVal = leads.filter((l) => l.status !== 'Lost').reduce((s, l) => s + l.value, 0)
  const wonRev = wonLeads.reduce((s, l) => s + l.value, 0)

  return {
    stats: {
      totalLeads: { label: 'Total Leads', value: String(leads.length), badge: 'DB live', subtext: 'Leads & website enquiries', spark: [0, leads.length] },
      newLeads: { label: 'New Leads', value: String(leads.filter((l) => l.status === 'New Lead').length), badge: 'Live', subtext: 'Awaiting contact', spark: [0, leads.filter((l) => l.status === 'New Lead').length] },
      qualifiedLeads: { label: 'Qualified Leads', value: String(leads.filter((l) => l.status === 'Qualified').length), badge: 'Live', subtext: 'Qualified pipeline', spark: [0, 0] },
      activeDeals: { label: 'Active Deals', value: String(leads.filter((l) => l.status !== 'Won' && l.status !== 'Lost').length), badge: 'Live', subtext: 'Open opportunities', spark: [0, leads.length] },
      pipelineValue: { label: 'Pipeline Value', value: inr(totalPipelineVal), badge: 'DB live', subtext: 'Open + won value', spark: [0, totalPipelineVal] },
      weightedPipeline: { label: 'Weighted Pipeline', value: inr(Math.round(totalPipelineVal * 0.5)), badge: 'Est.', subtext: '50% weighted', spark: [0, totalPipelineVal] },
      wonRevenue: { label: 'Won Revenue', value: inr(wonRev), badge: `${wonLeads.length} won`, subtext: 'Closed-won deals', spark: [0, wonRev] },
      pendingFollowUps: { label: 'Pending Follow-ups', value: String(followRows.length), badge: 'Due', subtext: 'Open tasks', spark: [0, followRows.length] },
    },
    pipeline,
    leads,
    todayFollowUps: followRows.map((f) => ({
      id: f.id,
      name: f.name,
      company: f.company || '—',
      initials: makeInitials(f.name),
      avatarColor: 'bg-amber-100 text-amber-700',
      time: f.due_at,
      actionType: 'call',
    })),
    recentActivities: [],
    leadTrend: { period: 'Current', labels: ['Current'], values: [leads.length] },
    wonVsLost: {
      total: wonLeads.length + lostLeads.length,
      won: wonLeads.length,
      lost: lostLeads.length,
      wonPct: wonLeads.length + lostLeads.length ? `${Math.round((wonLeads.length / (wonLeads.length + lostLeads.length)) * 100)}%` : '0%',
      lostPct: wonLeads.length + lostLeads.length ? `${Math.round((lostLeads.length / (wonLeads.length + lostLeads.length)) * 100)}%` : '0%',
    },
    leadsBySource: [{ source: 'Website', pct: 100, color: '#3b82f6' }],
    counts: {
      allLeads: leads.length,
      contacts: leads.length,
      companies: new Set(leads.map((l) => l.company).filter((c) => c !== '—')).size,
      deals: leads.length,
      followUps: followRows.length,
      tasks: followRows.length,
    },
  }
}
