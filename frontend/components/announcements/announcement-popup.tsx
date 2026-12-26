"use client"

import React, { useEffect, useState } from "react"
import { Announcement } from "@/types"
import { Modal } from "@/components/ui/modal"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/utils"
import {
  dismissAnnouncement,
  formatAudienceBadges,
  getAttachmentBasename,
  getPriorityMeta,
  isAnnouncementDismissed,
  isImageAttachment,
  isPdfAttachment,
} from "./announcement-helpers"
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Megaphone,
  Pin,
} from "lucide-react"

interface AnnouncementPopupProps {
  onViewAll: () => void
}

export function AnnouncementPopup({ onViewAll }: AnnouncementPopupProps) {
  const [queue, setQueue] = useState<Announcement[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    let active = true
    api.get<{ data?: Announcement[] }>("/announcements", { popup_only: true })
      .then((res) => {
        if (!active) return
        const list = Array.isArray(res?.data) ? res.data : []
        const unread = list.filter((a) => !isAnnouncementDismissed(a))
        if (unread.length > 0) {
          setQueue(unread)
          setCurrentIndex(0)
          setIsOpen(true)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  if (!isOpen || queue.length === 0) return null

  const current = queue[currentIndex]
  if (!current) return null

  const pMeta = getPriorityMeta(current.priority)
  const isImage = isImageAttachment(current.attachment_path)
  const isPdf = isPdfAttachment(current.attachment_path)
  const fileUrl = current.attachment_path ? api.getFileUrl(current.attachment_path) : ""
  const audience = formatAudienceBadges(current)

  const handleAcknowledge = () => {
    dismissAnnouncement(current)
    if (currentIndex + 1 < queue.length) {
      setCurrentIndex(currentIndex + 1)
    } else {
      setIsOpen(false)
    }
  }

  const handleViewAll = () => {
    setIsOpen(false)
    onViewAll()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      maxWidth="xl"
      icon={Megaphone}
      title={
        <span className="flex items-center gap-2">
          <span>ประกาศสำคัญ</span>
          {queue.length > 1 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
              {currentIndex + 1} / {queue.length}
            </span>
          )}
        </span>
      }
      description={`โดย ${current.creator?.full_name || "ผู้ดูแลระบบ"} • ${formatDate(current.created_at)}`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${pMeta.badgeClass}`}>
            {pMeta.label}
          </span>
          {current.is_pinned && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
              <Pin className="w-3 h-3" /> ปักหมุด
            </span>
          )}
          {audience.map((badge) => (
            <span
              key={badge}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              {badge}
            </span>
          ))}
        </div>

        <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
          {current.title}
        </h4>

        {isImage && fileUrl && (
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={fileUrl}
              alt={current.title}
              className="w-full max-h-72 object-contain mx-auto"
            />
          </div>
        )}

        {current.content && (
          <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 rounded-2xl p-4 max-h-56 overflow-y-auto">
            {current.content}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {!isImage && fileUrl && (
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
            >
              {isPdf ? <FileText className="w-3.5 h-3.5 text-brand-500" /> : <Download className="w-3.5 h-3.5 text-brand-500" />}
              {getAttachmentBasename(current.attachment_path, current.attachment_name)}
            </a>
          )}
          {current.link_url && (
            <a
              href={current.link_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-950 text-brand-700 dark:text-brand-300 text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {current.link_label || "เปิดลิงก์แนบ"}
            </a>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer"
            >
              ปิดไว้ก่อน
            </button>
            <button
              type="button"
              onClick={handleViewAll}
              className="px-3.5 py-2 rounded-xl text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/50 text-xs font-semibold cursor-pointer"
            >
              ดูประกาศทั้งหมด
            </button>
          </div>
          <button
            type="button"
            onClick={handleAcknowledge}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-md shadow-brand-500/20 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {currentIndex + 1 < queue.length ? "รับทราบแล้ว (อ่านประกาศถัดไป)" : "รับทราบแล้ว (ไม่แสดงซ้ำ)"}
          </button>
        </div>
      </div>
    </Modal>
  )
}
