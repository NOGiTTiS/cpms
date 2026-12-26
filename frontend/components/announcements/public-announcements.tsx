"use client"

import React, { useEffect, useState } from "react"
import { Announcement } from "@/types"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/utils"
import { AnnouncementDetailModal } from "./announcement-detail-modal"
import { getPriorityMeta, isImageAttachment } from "./announcement-helpers"
import { ExternalLink, Megaphone, Paperclip, Pin } from "lucide-react"

interface PublicAnnouncementsProps {
  onLoaded?: (count: number) => void
}

export function PublicAnnouncements({ onLoaded }: PublicAnnouncementsProps) {
  const [items, setItems] = useState<Announcement[]>([])
  const [selected, setSelected] = useState<Announcement | null>(null)

  useEffect(() => {
    let active = true
    api.get<{ data?: Announcement[] }>("/announcements/public", { limit: 6 })
      .then((res) => {
        if (!active) return
        const list = Array.isArray(res?.data) ? res.data : []
        setItems(list)
        onLoaded?.(list.length)
      })
      .catch(() => {
        if (active) onLoaded?.(0)
      })
    return () => {
      active = false
    }
  }, [onLoaded])

  if (items.length === 0) return null

  return (
    <>
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl shadow-slate-200/50 dark:shadow-none space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="w-10 h-10 rounded-2xl bg-brand-50 dark:bg-brand-950 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              ประกาศและประชาสัมพันธ์
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              ข่าวสารสาธารณะและกำหนดการสำคัญ (คลิกเพื่ออ่านรายละเอียด)
            </p>
          </div>
        </div>

        <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
          {items.map((item) => {
            const pMeta = getPriorityMeta(item.priority)
            const hasImage = isImageAttachment(item.attachment_path)
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelected(item)}
                className="w-full text-left p-3.5 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 hover:border-brand-400 dark:hover:border-brand-700 hover:bg-white dark:hover:bg-slate-900 transition-all cursor-pointer flex gap-3"
              >
                {hasImage && item.attachment_path && (
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-200/50 dark:bg-slate-900 shrink-0 border border-slate-200/60 dark:border-slate-800">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={api.getFileUrl(item.attachment_path)}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${pMeta.badgeClass}`}>
                      {pMeta.shortLabel}
                    </span>
                    {item.is_pinned && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                        <Pin className="w-2.5 h-2.5" /> ปักหมุด
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 ml-auto">
                      {formatDate(item.created_at)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                    {item.title}
                  </p>
                  {item.content && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      {item.content}
                    </p>
                  )}
                  {(item.attachment_path || item.link_url) && (
                    <div className="flex items-center gap-3 pt-0.5 text-[10px] font-medium">
                      {item.attachment_path && (
                        <span className="inline-flex items-center gap-1 text-brand-600 dark:text-brand-400">
                          <Paperclip className="w-3 h-3" /> มีไฟล์แนบ
                        </span>
                      )}
                      {item.link_url && (
                        <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                          <ExternalLink className="w-3 h-3" /> มีลิงก์
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <AnnouncementDetailModal announcement={selected} onClose={() => setSelected(null)} />
    </>
  )
}
