import { useState } from "react"
import { ArrowDown, ArrowUp, ListOrdered, X } from "lucide-react"
import { Dialog } from "radix-ui"
import { Button as GlassButton, Glass } from "glisse"

import { Button } from "@/components/ui/button"
import type { Node } from "@/lib/api"
import { bytes } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { rankDailyTraffic, trafficTotal, type TrafficRankRow } from "@/lib/trafficRanking"

function volume(value: number | null) {
  return value === null ? "—" : bytes(value)
}

export function TrafficRankingContent({ title, description, rows, empty, onCloseAutoFocus }: {
  title: string
  description: string
  rows: TrafficRankRow[]
  empty?: string
  onCloseAutoFocus?: (event: Event) => void
}) {
  const { tr } = useI18n()
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
      <Dialog.Content
        asChild
        className="vibe-glass-panel fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border outline-none"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Glass variant="regular">
          <header className="flex shrink-0 items-start gap-3 border-b border-border px-4 py-4 sm:px-5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
              <ListOrdered aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-sm font-semibold text-card-foreground">{title}</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs text-muted-foreground">{description}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <GlassButton size="lg" aria-label={tr("关闭排行榜", "Close ranking")} icon={<X aria-hidden="true" />} />
            </Dialog.Close>
          </header>
          {rows.length ? (
            <ol aria-label={title} tabIndex={0}
              className="min-h-0 overflow-y-auto overscroll-contain px-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5">
              {rows.map((row, index) => {
                const total = trafficTotal(row)
                return (
                  <li key={row.id} className="flex items-center gap-2.5 border-b border-border py-2.5 last:border-0">
                    <span aria-hidden="true" className={index === 0 && total !== null
                      ? "tnum grid size-7 shrink-0 place-items-center rounded-lg bg-accent text-xs font-semibold text-accent-foreground"
                      : "tnum grid size-7 shrink-0 place-items-center text-xs text-muted-foreground"}>
                      {total === null ? "—" : index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium [overflow-wrap:anywhere]">{row.name}</p>
                      <div className="tnum mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <ArrowUp aria-hidden="true" className="size-3 text-[var(--vibe-cyan)]" />
                          <span className="sr-only">{tr("上传", "Upload")} </span>{volume(row.tx)}
                        </span>
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <ArrowDown aria-hidden="true" className="size-3 text-[var(--vibe-blue)]" />
                          <span className="sr-only">{tr("下载", "Download")} </span>{volume(row.rx)}
                        </span>
                      </div>
                    </div>
                    <strong className="tnum shrink-0 text-sm font-semibold">
                      <span className="sr-only">{tr("合计", "Total")} </span>{volume(total)}
                    </strong>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              {empty ?? tr("暂无公开节点", "No public nodes")}
            </p>
          )}
        </Glass>
      </Dialog.Content>
    </Dialog.Portal>
  )
}

export function TrafficRanking({ nodes, stale = false }: { nodes: Node[]; stale?: boolean }) {
  const { tr } = useI18n()
  const [open, setOpen] = useState(false)
  const title = tr("今日流量排行", "Today's traffic ranking")
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="sm" type="button" aria-label={title}>
          <ListOrdered aria-hidden="true" className="size-3.5 text-[var(--vibe-blue)]" />
          {tr("今日流量排行", "Traffic ranking")}
        </Button>
      </Dialog.Trigger>
      {open && <TrafficRankingContent
        title={title}
        description={tr("按今日上传与下载合计排序", "Ranked by today's combined upload and download")
          + (stale ? tr(" · 上次收到的数据", " · Last received data") : "")}
        rows={rankDailyTraffic(nodes)}
      />}
    </Dialog.Root>
  )
}
