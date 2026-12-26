"use client"

import React, { useEffect, useState } from "react"
import { AcademicYear, Announcement, AnnouncementPriority, AnnouncementTargetRole, Role } from "@/types"
import { Modal } from "@/components/ui/modal"
import { api } from "@/lib/api"
import { toast } from "sonner"
import {
  Bell,
  BellOff,
  CalendarClock,
  Globe,
  Link as LinkIcon,
  Megaphone,
  Paperclip,
  Pin,
  Save,
  Trash2,
  UploadCloud,
} from "lucide-react"
import { getAttachmentBasename, isImageAttachment, toDateTimeLocalInput } from "./announcement-helpers"

const STANDARD_ROOMS = [
  "6.1", "6.2", "6.3", "6.4", "6.5", "6.6", "6.7", "6.8", "6.9", "6.10", "6.11", "6.12", "6.13", "6.14", "6.15",
]

interface AnnouncementFormModalProps {
  isOpen: boolean
  onClose: () => void
  onSaved: () => void
  initialData?: Announcement | null
  role: Role
  assignedRooms?: string[]
  academicYears?: AcademicYear[]
}

export function AnnouncementFormModal({
  isOpen,
  onClose,
  onSaved,
  initialData,
  role,
  assignedRooms = [],
  academicYears = [],
}: AnnouncementFormModalProps) {
  const isEditing = !!initialData

  const [title, setTitle] = useState(initialData?.title || "")
  const [content, setContent] = useState(initialData?.content || "")
  const [priority, setPriority] = useState<AnnouncementPriority>((initialData?.priority || "NORMAL") as AnnouncementPriority)
  const [targetRole, setTargetRole] = useState<AnnouncementTargetRole>((initialData?.target_role || "ALL") as AnnouncementTargetRole)
  const [targetRoom, setTargetRoom] = useState(initialData?.target_room || "")
  const [academicYear, setAcademicYear] = useState(initialData?.academic_year || "")
  const [isPinned, setIsPinned] = useState(!!initialData?.is_pinned)
  const [isActive, setIsActive] = useState(initialData ? initialData.is_active !== false : true)
  const [isPublic, setIsPublic] = useState(!!initialData?.is_public)
  const [attachmentPath, setAttachmentPath] = useState(initialData?.attachment_path || "")
  const [attachmentName, setAttachmentName] = useState(initialData?.attachment_name || "")
  const [linkUrl, setLinkUrl] = useState(initialData?.link_url || "")
  const [linkLabel, setLinkLabel] = useState(initialData?.link_label || "")
  const [publishAt, setPublishAt] = useState(toDateTimeLocalInput(initialData?.publish_at))
  const [expiresAt, setExpiresAt] = useState(toDateTimeLocalInput(initialData?.expires_at))
  const [notifyTelegram, setNotifyTelegram] = useState(false)

  const [telegramMasterEnabled, setTelegramMasterEnabled] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    let active = true
    api.get<{ data?: Record<string, string> }>("/settings/public")
      .then((res) => {
        if (!active) return
        const flag = res?.data?.["telegram_bot_enabled"]
        const enabled = flag === "true" || flag === "1"
        setTelegramMasterEnabled(enabled)
        if (!enabled) setNotifyTelegram(false)
      })
      .catch(() => {
        if (active) setTelegramMasterEnabled(false)
      })
    return () => {
      active = false
    }
  }, [isOpen])

  const canBePublic = targetRole === "ALL" && targetRoom.trim() === ""

  const roomOptions =
    role === "TEACHER" && assignedRooms.length > 0
      ? assignedRooms
      : Array.from(new Set([...STANDARD_ROOMS, ...assignedRooms]))

  const handleTargetRoleChange = (nextRole: AnnouncementTargetRole) => {
    setTargetRole(nextRole)
    if (nextRole !== "ALL") {
      setIsPublic(false)
    }
  }

  const handleTargetRoomChange = (nextRoom: string) => {
    setTargetRoom(nextRoom)
    if (nextRoom.trim() !== "") {
      setIsPublic(false)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 10 * 1024 * 1024) {
      toast.error("ขนาดไฟล์แนบต้องไม่เกิน 10 MB")
      e.target.value = ""
      return
    }

    const formData = new FormData()
    formData.append("file", file)
    setIsUploading(true)
    try {
      const res = await api.uploadFormData<{
        success: boolean
        attachment_path: string
        attachment_name: string
      }>("/announcements/upload-attachment", formData)
      setAttachmentPath(res.attachment_path)
      setAttachmentName(res.attachment_name || file.name)
      toast.success("อัปโหลดไฟล์แนบเรียบร้อยแล้ว")
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "อัปโหลดไฟล์ไม่สำเร็จ"
      toast.error(msg)
    } finally {
      setIsUploading(false)
      e.target.value = ""
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      toast.error("กรุณากรอกหัวข้อประกาศ")
      return
    }

    if (publishAt && expiresAt && new Date(expiresAt) <= new Date(publishAt)) {
      toast.error("วันสิ้นสุดการแสดงผลต้องอยู่หลังวันเริ่มเผยแพร่")
      return
    }

    const payload = {
      title: title.trim(),
      content: content.trim() || null,
      priority,
      target_role: targetRole,
      target_room: targetRoom.trim() || null,
      academic_year: academicYear.trim() || null,
      is_pinned: isPinned,
      is_active: isActive,
      is_public: canBePublic ? isPublic : false,
      attachment_path: attachmentPath || null,
      attachment_name: attachmentName || null,
      link_url: linkUrl.trim() || null,
      link_label: linkLabel.trim() || null,
      publish_at: publishAt || null,
      expires_at: expiresAt || null,
      notify_telegram: telegramMasterEnabled && isActive && notifyTelegram,
    }

    setIsSubmitting(true)
    try {
      if (isEditing && initialData) {
        await api.put(`/announcements/${initialData.id}`, payload)
        toast.success("บันทึกการแก้ไขประกาศเรียบร้อยแล้ว")
      } else {
        await api.post("/announcements", payload)
        toast.success("สร้างประกาศประชาสัมพันธ์เรียบร้อยแล้ว")
      }
      onSaved()
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "ไม่สามารถบันทึกประกาศได้"
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const isImage = isImageAttachment(attachmentPath)

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="2xl"
      icon={Megaphone}
      title={isEditing ? "แก้ไขประกาศ/ประชาสัมพันธ์" : "สร้างประกาศ/ประชาสัมพันธ์ใหม่"}
      description="กำหนดเนื้อหา กลุ่มเป้าหมาย ไฟล์แนบ และช่วงเวลาการเผยแพร่"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Title */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            หัวข้อประกาศ <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            required
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="เช่น กำหนดส่งรายงานโครงงานบทที่ 1-3 ภายในวันศุกร์นี้"
            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
          />
        </div>

        {/* Priority */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            ระดับความสำคัญ
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: "NORMAL", label: "ทั่วไป", activeClass: "bg-brand-500 text-white border-brand-500 shadow-sm" },
                { value: "IMPORTANT", label: "สำคัญ", activeClass: "bg-amber-500 text-white border-amber-500 shadow-sm" },
                { value: "URGENT", label: "ด่วนมาก", activeClass: "bg-red-500 text-white border-red-500 shadow-sm" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPriority(opt.value)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  priority === opt.value
                    ? opt.activeClass
                    : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            รายละเอียดเนื้อหา
          </label>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="พิมพ์รายละเอียดประกาศ กำหนดการ หรือคำแนะนำเพิ่มเติม..."
            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 resize-y"
          />
        </div>

        {/* Audience Targeting */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              กลุ่มเป้าหมาย
            </label>
            <select
              value={targetRole}
              onChange={(e) => handleTargetRoleChange(e.target.value as AnnouncementTargetRole)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500"
            >
              <option value="ALL">ทุกคน</option>
              <option value="STUDENT">เฉพาะนักเรียน</option>
              <option value="TEACHER">เฉพาะครูผู้สอน</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              ห้องเรียนเป้าหมาย
            </label>
            <select
              value={targetRoom}
              onChange={(e) => handleTargetRoomChange(e.target.value)}
              disabled={targetRole === "TEACHER"}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500 disabled:opacity-50"
            >
              <option value="">ทุกห้องเรียน</option>
              {roomOptions.map((room) => (
                <option key={room} value={room}>
                  ห้อง ม.{room}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              ปีการศึกษา
            </label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500"
            >
              <option value="">ทุกปีการศึกษา</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.year}>
                  ปี {y.year} (เทอม {y.term})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Attachment Upload */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Paperclip className="w-3.5 h-3.5 text-brand-500" />
            รูปโปสเตอร์หรือไฟล์เอกสารแนบ (ไม่เกิน 10 MB)
          </label>
          {attachmentPath ? (
            <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2">
              {isImage && (
                <div className="rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={api.getFileUrl(attachmentPath)}
                    alt="ตัวอย่างโปสเตอร์"
                    className="max-h-48 w-full object-contain mx-auto"
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                  {getAttachmentBasename(attachmentPath, attachmentName)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentPath("")
                    setAttachmentName("")
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-300 text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" /> ลบไฟล์
                </button>
              </div>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40 hover:border-brand-400 hover:bg-brand-50/30 dark:hover:bg-brand-950/20 transition-colors cursor-pointer">
              <UploadCloud className="w-6 h-6 text-brand-500" />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isUploading ? "กำลังอัปโหลดไฟล์..." : "คลิกเพื่อเลือกไฟล์ JPG, PNG, WebP, PDF, Word, Excel, PPT"}
              </span>
              <input
                type="file"
                disabled={isUploading}
                accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          )}
        </div>

        {/* External Link */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <LinkIcon className="w-3.5 h-3.5 text-brand-500" /> ลิงก์ภายนอก (ถ้ามี)
            </label>
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-brand-500 font-en"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              ข้อความบนปุ่มลิงก์
            </label>
            <input
              type="text"
              maxLength={150}
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="เช่น ดาวน์โหลดแบบฟอร์มเพิ่มเติม"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-brand-500"
            />
          </div>
        </div>

        {/* Schedule */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <CalendarClock className="w-3.5 h-3.5 text-brand-500" /> เริ่มเผยแพร่ (ไม่บังคับ)
            </label>
            <input
              type="datetime-local"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-brand-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <CalendarClock className="w-3.5 h-3.5 text-rose-500" /> สิ้นสุดการแสดงผล (ไม่บังคับ)
            </label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-brand-500"
            />
          </div>
        </div>

        {/* Option Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 cursor-pointer">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="mt-0.5 accent-brand-500"
            />
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1">
                <Pin className="w-3.5 h-3.5 text-indigo-500" /> ปักหมุดประกาศ
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                แสดงไว้ด้านบนสุดและเด้งป๊อปอัปเมื่อเข้าสู่ระบบ
              </span>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="mt-0.5 accent-emerald-500"
            />
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {isActive ? "เผยแพร่ทันที" : "บันทึกเป็นฉบับร่าง"}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                ปิดไว้หากยังไม่ต้องการให้ผู้ใช้ทั่วไปเห็น
              </span>
            </div>
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 ${
              canBePublic ? "cursor-pointer" : "opacity-60 cursor-not-allowed"
            }`}
          >
            <input
              type="checkbox"
              checked={canBePublic && isPublic}
              disabled={!canBePublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="mt-0.5 accent-emerald-600"
            />
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-emerald-500" /> แสดงบนหน้า Login (สาธารณะ)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {canBePublic
                  ? "บุคคลภายนอกมองเห็นได้ก่อนเข้าสู่ระบบ"
                  : "ใช้ได้เฉพาะกลุ่มเป้าหมาย “ทุกคน” และไม่จำกัดห้องเรียน"}
              </span>
            </div>
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 ${
              telegramMasterEnabled && isActive ? "cursor-pointer" : "opacity-60 cursor-not-allowed"
            }`}
          >
            <input
              type="checkbox"
              checked={telegramMasterEnabled && isActive && notifyTelegram}
              disabled={!telegramMasterEnabled || !isActive}
              onChange={(e) => setNotifyTelegram(e.target.checked)}
              className="mt-0.5 accent-blue-600"
            />
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1">
                {telegramMasterEnabled ? (
                  <Bell className="w-3.5 h-3.5 text-blue-500" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-slate-400" />
                )}
                ส่งแจ้งเตือนเข้า Telegram
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {!telegramMasterEnabled
                  ? "ระบบแจ้งเตือน Telegram ถูกปิดอยู่ในการตั้งค่าระบบ"
                  : !isActive
                  ? "เปิดเผยแพร่ประกาศก่อนจึงจะส่งแจ้งเตือนได้"
                  : "ส่งสรุปประกาศไปยังกลุ่ม Telegram ที่ตั้งค่าไว้"}
              </span>
            </div>
          </label>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isUploading}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition-all cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {isSubmitting ? "กำลังบันทึก..." : isEditing ? "บันทึกการแก้ไข" : "เผยแพร่ประกาศ"}
          </button>
        </div>
      </form>
    </Modal>
  )
}
