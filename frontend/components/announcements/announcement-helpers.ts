import { Announcement, AnnouncementPriority } from "@/types"

export const ANNOUNCEMENT_DISMISS_STORAGE_KEY = "cpms_dismissed_announcements_v1"

export interface PriorityMeta {
  label: string
  shortLabel: string
  badgeClass: string
  stripClass: string
  softBgClass: string
}

export const PRIORITY_META: Record<AnnouncementPriority, PriorityMeta> = {
  URGENT: {
    label: "ด่วนมาก",
    shortLabel: "ด่วน",
    badgeClass: "bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300 border border-red-200 dark:border-red-900/60",
    stripClass: "bg-red-500",
    softBgClass: "bg-red-50/60 dark:bg-red-950/20 border-red-200/80 dark:border-red-900/50",
  },
  IMPORTANT: {
    label: "สำคัญ",
    shortLabel: "สำคัญ",
    badgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-900/60",
    stripClass: "bg-amber-500",
    softBgClass: "bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-900/50",
  },
  NORMAL: {
    label: "ทั่วไป",
    shortLabel: "ทั่วไป",
    badgeClass: "bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 border border-brand-200/70 dark:border-brand-900/60",
    stripClass: "bg-brand-500",
    softBgClass: "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800",
  },
}

export function getPriorityMeta(priority?: string | null): PriorityMeta {
  const key = (priority || "NORMAL").toUpperCase() as AnnouncementPriority
  return PRIORITY_META[key] || PRIORITY_META.NORMAL
}

export type AnnouncementLifecycle = "active" | "draft" | "scheduled" | "expired"

export function getAnnouncementLifecycleStatus(a: Announcement): AnnouncementLifecycle {
  if (!a.is_active) return "draft"
  const now = Date.now()
  if (a.publish_at) {
    const pubTime = new Date(a.publish_at).getTime()
    if (!isNaN(pubTime) && pubTime > now) return "scheduled"
  }
  if (a.expires_at) {
    const expTime = new Date(a.expires_at).getTime()
    if (!isNaN(expTime) && expTime < now) return "expired"
  }
  return "active"
}

export interface LifecycleMeta {
  label: string
  className: string
}

export const LIFECYCLE_META: Record<AnnouncementLifecycle, LifecycleMeta> = {
  active: {
    label: "เผยแพร่อยู่",
    className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
  },
  draft: {
    label: "ฉบับร่าง",
    className: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
  scheduled: {
    label: "รอเผยแพร่",
    className: "bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300",
  },
  expired: {
    label: "หมดอายุ",
    className: "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300",
  },
}

export function formatAudienceBadges(a: Announcement): string[] {
  const badges: string[] = []
  switch (a.target_role) {
    case "STUDENT":
      badges.push("นักเรียน")
      break
    case "TEACHER":
      badges.push("ครูผู้สอน")
      break
    default:
      badges.push("ทุกคน")
  }
  if (a.target_room) {
    badges.push(`ห้อง ม.${a.target_room}`)
  }
  if (a.academic_year) {
    badges.push(`ปี ${a.academic_year}`)
  }
  return badges
}

export function isImageAttachment(path?: string | null): boolean {
  if (!path) return false
  const lower = path.toLowerCase().split("?")[0]
  return lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".webp")
}

export function isPdfAttachment(path?: string | null): boolean {
  if (!path) return false
  const lower = path.toLowerCase().split("?")[0]
  return lower.endsWith(".pdf")
}

export function getAttachmentBasename(path?: string | null, originalName?: string | null): string {
  if (originalName && originalName.trim()) return originalName.trim()
  if (!path) return "ไฟล์แนบ"
  const parts = path.split("/")
  return parts[parts.length - 1] || "ไฟล์แนบ"
}

export function toDateTimeLocalInput(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function readDismissedMap(): Record<string, string> {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.localStorage.getItem(ANNOUNCEMENT_DISMISS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

export function isAnnouncementDismissed(a: Announcement): boolean {
  const map = readDismissedMap()
  const stamp = a.updated_at || a.created_at
  return map[a.id] === stamp
}

export function dismissAnnouncement(a: Announcement): void {
  if (typeof window === "undefined") return
  try {
    const map = readDismissedMap()
    map[a.id] = a.updated_at || a.created_at
    window.localStorage.setItem(ANNOUNCEMENT_DISMISS_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage errors (e.g., private mode quota)
  }
}

export function formatRoleLabel(role?: string | null): string {
  switch (role) {
    case "ADMIN":
      return "ผู้ดูแลระบบ"
    case "TEACHER":
      return "ครูผู้สอน"
    case "STUDENT":
      return "นักเรียน"
    default:
      return ""
  }
}
