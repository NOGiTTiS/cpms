"use client"

import React, { useCallback, useEffect, useState } from "react"
import { AcademicYear, Announcement, Role } from "@/types"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/utils"
import { toast } from "sonner"
import { Modal } from "@/components/ui/modal"
import { AnnouncementDetailModal } from "./announcement-detail-modal"
import { AnnouncementFormModal } from "./announcement-form-modal"
import {
  formatAudienceBadges,
  formatRoleLabel,
  getAnnouncementLifecycleStatus,
  getPriorityMeta,
  isImageAttachment,
  LIFECYCLE_META,
} from "./announcement-helpers"
import {
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Megaphone,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User as UserIcon,
  Users,
} from "lucide-react"

interface AnnouncementBoardProps {
  role: Role
  canManage: boolean
  currentUserId?: string
  assignedRooms?: string[]
  academicYears?: AcademicYear[]
}

export function AnnouncementBoard({
  role,
  canManage,
  currentUserId,
  assignedRooms = [],
  academicYears = [],
}: AnnouncementBoardProps) {
  const [items, setItems] = useState<Announcement[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [priorityFilter, setPriorityFilter] = useState("ALL")
  const [statusFilter, setStatusFilter] = useState("ALL")
  const [mineOnly, setMineOnly] = useState(false)

  const [selectedItem, setSelectedItem] = useState<Announcement | null>(null)
  const [showFormModal, setShowFormModal] = useState(false)
  const [editingItem, setEditingItem] = useState<Announcement | null>(null)
  const [deletingItem, setDeletingItem] = useState<Announcement | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let active = true
    const params: Record<string, string | boolean | undefined> = {}
    if (canManage) params.scope = "manage"
    if (priorityFilter !== "ALL") params.priority = priorityFilter
    if (canManage && statusFilter !== "ALL") params.status = statusFilter
    if (role === "TEACHER" && mineOnly) params.mine = true
    if (search.trim()) params.search = search.trim()

    api.get<{ data?: Announcement[] }>("/announcements", params)
      .then((res) => {
        if (!active) return
        setItems(Array.isArray(res?.data) ? res.data : [])
      })
      .catch((err: unknown) => {
        if (!active) return
        const msg = err instanceof Error ? err.message : "ไม่สามารถโหลดประกาศได้"
        toast.error(msg)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [canManage, mineOnly, priorityFilter, role, search, statusFilter, refreshTick])

  const canEditItem = (item: Announcement) => {
    if (!canManage) return false
    if (role === "ADMIN") return true
    return role === "TEACHER" && !!currentUserId && item.created_by === currentUserId
  }

  const handleTogglePin = async (item: Announcement) => {
    try {
      await api.request(`/announcements/${item.id}/pin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_pinned: !item.is_pinned }),
      })
      toast.success(item.is_pinned ? "ยกเลิกปักหมุดแล้ว" : "ปักหมุดประกาศแล้ว")
      triggerRefresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "ไม่สามารถอัปเดตสถานะปักหมุดได้")
    }
  }

  const handleToggleActive = async (item: Announcement) => {
    try {
      await api.request(`/announcements/${item.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !item.is_active }),
      })
      toast.success(item.is_active ? "เปลี่ยนเป็นฉบับร่างแล้ว" : "เผยแพร่ประกาศแล้ว")
      triggerRefresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "ไม่สามารถเปลี่ยนสถานะเผยแพร่ได้")
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingItem) return
    setIsDeleting(true)
    try {
      await api.delete(`/announcements/${deletingItem.id}`)
      toast.success("ลบประกาศเรียบร้อยแล้ว")
      setDeletingItem(null)
      triggerRefresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "ไม่สามารถลบประกาศได้")
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-50 dark:bg-brand-950 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                ประกาศและประชาสัมพันธ์
              </h2>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
                {items.length} รายการ
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {canManage
                ? role === "ADMIN"
                  ? "จัดการข่าวสาร กำหนดการ และประกาศประชาสัมพันธ์ทั้งหมดของระบบ"
                  : "ติดตามประกาศและสร้าง/จัดการประกาศสำหรับนักเรียนและห้องเรียนที่ดูแล"
                : "ข่าวสาร กำหนดการส่งงาน และประกาศสำคัญจากอาจารย์และผู้ดูแลระบบ"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsLoading(true)
              triggerRefresh()
            }}
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title="รีเฟรชรายการ"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null)
                setShowFormModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" /> สร้างประกาศใหม่
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาหัวข้อหรือเนื้อหาประกาศ..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-brand-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: "ALL", label: "ทุกระดับ" },
                { value: "URGENT", label: "ด่วนมาก" },
                { value: "IMPORTANT", label: "สำคัญ" },
                { value: "NORMAL", label: "ทั่วไป" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPriorityFilter(opt.value)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-all cursor-pointer ${
                  priorityFilter === opt.value
                    ? "bg-brand-500 text-white shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { value: "ALL", label: "ทุกสถานะ" },
                  { value: "active", label: "เผยแพร่อยู่" },
                  { value: "draft", label: "ฉบับร่าง" },
                  { value: "scheduled", label: "รอเผยแพร่" },
                  { value: "expired", label: "หมดอายุ" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    statusFilter === opt.value
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {role === "TEACHER" && (
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mineOnly}
                  onChange={(e) => setMineOnly(e.target.checked)}
                  className="accent-brand-500"
                />
                แสดงเฉพาะประกาศที่ฉันสร้าง
              </label>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-12 flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500">กำลังโหลดรายการประกาศ...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-3xl p-12 text-center space-y-2">
          <Megaphone className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            ยังไม่มีประกาศที่ตรงกับเงื่อนไข
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {canManage
              ? "กดปุ่ม “สร้างประกาศใหม่” เพื่อเผยแพร่ข่าวสารหรือกำหนดการ"
              : "เมื่อมีการประกาศข่าวสารใหม่ ระบบจะแสดงรายการที่นี่ทันที"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {items.map((item) => {
            const pMeta = getPriorityMeta(item.priority)
            const lifecycle = getAnnouncementLifecycleStatus(item)
            const lMeta = LIFECYCLE_META[lifecycle]
            const audience = formatAudienceBadges(item)
            const editable = canEditItem(item)
            const hasImage = isImageAttachment(item.attachment_path)

            return (
              <div
                key={item.id}
                onClick={() => setSelectedItem(item)}
                className="group relative bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-brand-400 dark:hover:border-brand-700 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all cursor-pointer flex"
              >
                {/* Priority Strip */}
                <div className={`w-1.5 shrink-0 ${pMeta.stripClass}`} />

                <div className="flex-1 p-4 sm:p-5 flex flex-col sm:flex-row gap-4 min-w-0">
                  {hasImage && item.attachment_path && (
                    <div className="sm:w-32 sm:h-24 h-36 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={api.getFileUrl(item.attachment_path)}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${pMeta.badgeClass}`}>
                        {pMeta.label}
                      </span>
                      {item.is_pinned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                          <Pin className="w-2.5 h-2.5" /> ปักหมุด
                        </span>
                      )}
                      {canManage && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${lMeta.className}`}>
                          {lMeta.label}
                        </span>
                      )}
                      {item.is_public && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <Globe className="w-2.5 h-2.5" /> หน้า Login
                        </span>
                      )}
                      {audience.map((badge) => (
                        <span
                          key={badge}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <Users className="w-2.5 h-2.5" /> {badge}
                        </span>
                      ))}
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors line-clamp-2">
                      {item.title}
                    </h3>

                    {item.content && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {item.content}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <UserIcon className="w-3 h-3" />
                          {item.creator?.full_name || "ผู้ดูแลระบบ"}
                          {item.creator?.role ? ` (${formatRoleLabel(item.creator.role)})` : ""}
                        </span>
                        <span>{formatDate(item.created_at)}</span>
                        {item.attachment_path && (
                          <span className="inline-flex items-center gap-1 text-brand-600 dark:text-brand-400 font-medium">
                            <Paperclip className="w-3 h-3" /> มีไฟล์แนบ
                          </span>
                        )}
                        {item.link_url && (
                          <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium">
                            <ExternalLink className="w-3 h-3" /> มีลิงก์
                          </span>
                        )}
                      </div>

                      {editable && (
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleTogglePin(item)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-100 dark:bg-slate-800 dark:hover:bg-indigo-950/60 text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                            title={item.is_pinned ? "ยกเลิกปักหมุด" : "ปักหมุดประกาศ"}
                          >
                            {item.is_pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(item)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-100 dark:bg-slate-800 dark:hover:bg-emerald-950/60 text-slate-600 hover:text-emerald-600 dark:text-slate-300 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                            title={item.is_active ? "ซ่อนเป็นฉบับร่าง" : "เผยแพร่ประกาศ"}
                          >
                            {item.is_active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item)
                              setShowFormModal(true)
                            }}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-amber-950/60 text-slate-600 hover:text-amber-700 dark:text-slate-300 dark:hover:text-amber-300 transition-colors cursor-pointer"
                            title="แก้ไขประกาศ"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-red-100 dark:bg-slate-800 dark:hover:bg-red-950/60 text-slate-600 hover:text-red-600 dark:text-slate-300 dark:hover:text-red-300 transition-colors cursor-pointer"
                            title="ลบประกาศ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Detail Modal */}
      <AnnouncementDetailModal announcement={selectedItem} onClose={() => setSelectedItem(null)} />

      {/* Form Modal */}
      {canManage && showFormModal && (
        <AnnouncementFormModal
          key={editingItem ? `${editingItem.id}_${editingItem.updated_at || ""}` : "new"}
          isOpen={showFormModal}
          onClose={() => {
            setShowFormModal(false)
            setEditingItem(null)
          }}
          onSaved={triggerRefresh}
          initialData={editingItem}
          role={role}
          assignedRooms={assignedRooms}
          academicYears={academicYears}
        />
      )}

      {/* Delete Confirm Modal */}
      <Modal
        isOpen={!!deletingItem}
        onClose={() => setDeletingItem(null)}
        maxWidth="md"
        icon={Trash2}
        title="ยืนยันการลบประกาศ"
        description="การลบประกาศจะไม่สามารถกู้คืนได้"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            คุณต้องการลบประกาศ{" "}
            <span className="font-bold text-slate-900 dark:text-white">
              “{deletingItem?.title}”
            </span>{" "}
            ใช่หรือไม่?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeletingItem(null)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? "กำลังลบ..." : "ยืนยันการลบ"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
