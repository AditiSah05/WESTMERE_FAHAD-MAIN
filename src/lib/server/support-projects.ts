import 'server-only'
import { db } from './schema'

export type SupportTicket = {
  id: string
  client: string
  clientAvatar: string
  avatarBg: string
  avatarText: string
  subject: string
  category: 'Technical Support' | 'Website Issue' | 'Software Support' | 'Payment Issue' | 'Account & Login'
  assignee: string
  assigneeInitials: string
  assigneeBg: string
  assigneeText: string
  priority: 'High' | 'Medium' | 'Low' | 'Critical'
  status: 'Open' | 'In Progress' | 'Resolved' | 'Awaiting Internal' | 'Awaiting Client'
  updated: string
  description?: string
}

export type SupportStats = {
  totalTickets: number
  totalGrowth: string
  openTickets: number
  openGrowth: string
  inProgress: number
  inProgressGrowth: string
  awaitingClient: number
  awaitingGrowth: string
  highPriority: number
  highPriorityGrowth: string
  activeProjects: number
  activeProjectsGrowth: string
  overdueTasks: number
  overdueTasksGrowth: string
  completedProjects: number
  completedProjectsGrowth: string
}

export type ActiveProject = {
  id: string
  name: string
  client: string
  type: string
  progress: number
  dueDate: string
  icon: 'monitor' | 'layers'
}

export type UpcomingDeadline = {
  id: string
  title: string
  project: string
  dateLabel: string
  urgency: 'critical' | 'warning' | 'normal'
}

export type TeamMember = {
  id: string
  name: string
  role: string
  initials: string
  avatarBg: string
  avatarText: string
  tasksCount: number
  workloadPct: number
  barColor: string
}

export type BugReport = {
  id: string
  title: string
  severity: 'Critical' | 'High' | 'Medium' | 'Low'
  reportedBy: string
  product: string
  status: 'Open' | 'Investigating' | 'Patched'
  date: string
}

export type CustomOrder = {
  id: string
  client: string
  projectTitle: string
  budget: string
  status: 'Scoping' | 'In Development' | 'Review' | 'Delivered'
  deadline: string
}

/** Real PostgreSQL-backed Support & Projects overview from `shop_tickets` & `support_projects` (zero demo/seed rows). */
export async function getSupportProjectsOverview() {
  const { query } = await db()

  const [ticketRows, projectRows] = await Promise.all([
    query<{
      id: string
      client: string
      subject: string
      type: string
      priority: string
      message: string
      status: string
      updated: string
    }>(
      `SELECT t.id::text AS id,
              COALESCE(NULLIF(u.name, ''), u.email) AS client,
              t.subject,
              t.type,
              t.priority,
              t.message,
              t.status,
              to_char(t.created_at, 'DD Mon YYYY') AS updated
       FROM shop_tickets t
       JOIN shop_users u ON u.id = t.user_id
       ORDER BY t.id DESC
       LIMIT 200`,
    ),
    query<{ id: string; name: string; client: string; category: string; progress: number; due_date: string; status: string }>(
      `SELECT id::text, name, client, category, progress, due_date, status FROM support_projects ORDER BY id DESC LIMIT 50`,
    ),
  ])

  const tickets: SupportTicket[] = ticketRows.map((t) => {
    const words = t.client.trim().split(/\s+/).filter(Boolean)
    const initials = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase() : (words[0]?.[0] ?? 'C').toUpperCase()
    const mappedStatus: SupportTicket['status'] =
      t.status === 'In progress' ? 'In Progress' : t.status === 'Resolved' || t.status === 'Closed' ? 'Resolved' : 'Open'
    const mappedPriority: SupportTicket['priority'] =
      t.priority === 'High' || t.priority === 'Critical' || t.priority === 'Low' ? t.priority : 'Medium'

    return {
      id: `#T-${t.id}`,
      client: t.client,
      clientAvatar: initials,
      avatarBg: 'bg-blue-100',
      avatarText: 'text-blue-700',
      subject: t.subject,
      category: 'Technical Support',
      assignee: 'Admin',
      assigneeInitials: 'AD',
      assigneeBg: 'bg-amber-100',
      assigneeText: 'text-amber-700',
      priority: mappedPriority,
      status: mappedStatus,
      updated: t.updated,
      description: t.message,
    }
  })

  const projects: ActiveProject[] = projectRows
    .filter((p) => p.status !== 'Completed')
    .map((p) => ({
      id: p.id,
      name: p.name,
      client: p.client || 'Internal',
      type: p.category,
      progress: p.progress,
      dueDate: p.due_date ? `Due: ${p.due_date}` : 'No due date',
      icon: 'monitor',
    }))

  const stats: SupportStats = {
    totalTickets: tickets.length,
    totalGrowth: 'DB live',
    openTickets: tickets.filter((t) => t.status === 'Open').length,
    openGrowth: 'Requires attention',
    inProgress: tickets.filter((t) => t.status === 'In Progress').length,
    inProgressGrowth: 'Currently worked on',
    awaitingClient: tickets.filter((t) => t.status === 'Awaiting Client').length,
    awaitingGrowth: 'Waiting for response',
    highPriority: tickets.filter((t) => t.priority === 'High' || t.priority === 'Critical').length,
    highPriorityGrowth: 'Urgent tickets',
    activeProjects: projects.length,
    activeProjectsGrowth: 'Ongoing projects',
    overdueTasks: 0,
    overdueTasksGrowth: 'Past due date',
    completedProjects: projectRows.filter((p) => p.status === 'Completed').length,
    completedProjectsGrowth: 'Delivered projects',
  }

  return {
    tickets,
    stats,
    projects,
    deadlines: [] as UpcomingDeadline[],
    team: [] as TeamMember[],
  }
}
