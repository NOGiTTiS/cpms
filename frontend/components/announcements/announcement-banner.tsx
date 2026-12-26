"use client"

import React, { useEffect, useState } from "react"
import { Announcement } from "@/types"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/utils"
import { AnnouncementDetailModal } from "./announcement-detail-modal"
import { getPriorityMeta } from "./announcement-helpers"
import { ArrowRight, Megaphone, Paperclip, Pin } from "lucide-react"

interface AnnouncementBannerProps {
  onViewAll: () => void
}

export function AnnouncementBanner({ onViewAll }: AnnouncementBannerProps) {
  const [items, setItems] = useState<Announcement[]>([])
  const [selected, setSelected] = useState<Announcement | null>(null)

  useEffect(() => {
    let active = true
    api.get<{ data?: Announcement[] }>("/announcements", { limit: 3 })
      .then((res) => {
        if (active) setItems(Array.isArray(res?.data) ? res.data : [])
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  if (items.length === 0) return null

  return (
    <>
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-950 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                ประกาศและประชาสัมพันธ์ล่าสุด
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer shrink-0"
          >
            ดูทั้งหมด <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((item) => {
            const pMeta = getPriorityMeta(item.priority)
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelected(item)}
                className="w-full py-2.5 first:pt-1 last:pb-0.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${pMeta.badgeClass}`}>
                    {pMeta.shortLabel}
                  </span>
                  {item.is_pinned && (
                    <Pin className="w-3 h-3 text-indigo-500 shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {item.title}
                  </span>
                  {item.attachment_path && (
                    <Paperclip className="w-3 h-3 text-slate-400 shrink-0" />
                  )}
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {formatDate(item.created_at)}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <AnnouncementDetailModal announcement={selected} onClose={() => setSelected(null)} />
    </>
  )
}
