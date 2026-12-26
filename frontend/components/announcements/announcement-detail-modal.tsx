"use client"

import React from "react"
import { Announcement } from "@/types"
import { Modal } from "@/components/ui/modal"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/utils"
import {
  formatAudienceBadges,
  formatRoleLabel,
  getAttachmentBasename,
  getPriorityMeta,
  isImageAttachment,
  isPdfAttachment,
} from "./announcement-helpers"
import {
  Calendar,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Megaphone,
  Paperclip,
  Pin,
  User as UserIcon,
  Users,
} from "lucide-react"

interface AnnouncementDetailModalProps {
  announcement: Announcement | null
  onClose: () => void
}

export function AnnouncementDetailModal({ announcement, onClose }: AnnouncementDetailModalProps) {
  if (!announcement) return null

  const priorityMeta = getPriorityMeta(announcement.priority)
  const audienceBadges = formatAudienceBadges(announcement)
  const isImage = isImageAttachment(announcement.attachment_path)
  const isPdf = isPdfAttachment(announcement.attachment_path)
  const fileUrl = announcement.attachment_path ? api.getFileUrl(announcement.attachment_path) : ""
  const fileName = getAttachmentBasename(announcement.attachment_path, announcement.attachment_name)
  const roleLabel = formatRoleLabel(announcement.creator?.role)

  return (
    <Modal
      isOpen={!!announcement}
      onClose={onClose}
      maxWidth="2xl"
      icon={Megaphone}
      title="รายละเอียดประกาศ"
      description={announcement.publish_at ? `เผยแพร่เมื่อ ${formatDate(announcement.publish_at)}` : undefined}
    >
      <div className="space-y-5">
        {/* Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${priorityMeta.badgeClass}`}>
            {priorityMeta.label}
          </span>
          {announcement.is_pinned && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
              <Pin className="w-3 h-3" /> ปักหมุด
            </span>
          )}
          {announcement.is_public && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              <Globe className="w-3 h-3" /> สาธารณะ (หน้า Login)
            </span>
          )}
          {audienceBadges.map((badge) => (
            <span
              key={badge}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <Users className="w-3 h-3 text-slate-400" /> {badge}
            </span>
          ))}
        </div>

        {/* Title */}
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug break-words">
          {announcement.title}
        </h2>

        {/* Author & Timestamp */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="inline-flex items-center gap-1.5">
            <UserIcon className="w-3.5 h-3.5 text-brand-500" />
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {announcement.creator?.full_name || "ผู้ดูแลระบบ"}
            </span>
            {roleLabel && <span>({roleLabel})</span>}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>สร้างเมื่อ {formatDate(announcement.created_at)}</span>
          </span>
          {announcement.expires_at && (
            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
              แสดงถึง {formatDate(announcement.expires_at)}
            </span>
          )}
        </div>

        {/* Poster Image Preview */}
        {isImage && fileUrl && (
          <div className="space-y-2">
            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl}
                alt={announcement.title}
                className="w-full max-h-[420px] object-contain mx-auto"
              />
            </div>
            <div className="flex justify-end">
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" /> เปิดดูรูปภาพขนาดเต็ม
              </a>
            </div>
          </div>
        )}

        {/* Content */}
        {announcement.content && (
          <div className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            {announcement.content}
          </div>
        )}

        {/* Non-image Attachment Card */}
        {!isImage && fileUrl && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand-100 dark:bg-brand-950 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
                {isPdf ? <FileText className="w-5 h-5" /> : <Paperclip className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {fileName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isPdf ? "เอกสาร PDF แนบมากับประกาศ" : "ไฟล์เอกสารแนบ"}
                </p>
              </div>
            </div>
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition-colors shrink-0"
            >
              {isPdf ? <ExternalLink className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              {isPdf ? "เปิดดู PDF" : "ดาวน์โหลดไฟล์"}
            </a>
          </div>
        )}

        {/* External Link */}
        {announcement.link_url && (
          <a
            href={announcement.link_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 p-4 rounded-2xl border border-brand-200 dark:border-brand-900/60 bg-brand-50/70 dark:bg-brand-950/40 hover:bg-brand-100/70 dark:hover:bg-brand-950/70 transition-colors group"
          >
            <div className="min-w-0">
              <p className="text-xs font-bold text-brand-700 dark:text-brand-300 truncate">
                {announcement.link_label || "เปิดลิงก์ที่แนบมากับประกาศ"}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-en">
                {announcement.link_url}
              </p>
            </div>
            <ExternalLink className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </a>
        )}

        {/* Footer Close */}
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </Modal>
  )
}
