import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { ArrowRight, ChevronRight, Wallet, X } from "lucide-react"
import { Dialog } from "radix-ui"
import { Button as GlassButton, Glass } from "glisse"

import { Card } from "@/components/ui/card"
import type { Node } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { collectMonthlyPlans, formatMonthlyCny, monthlyRanking } from "@/lib/monthlyCost"
import { regionName } from "@/lib/regions"
import { useExchangeRates } from "@/lib/useExchangeRates"
import { cn } from "@/lib/utils"

type RankedRows = ReturnType<typeof monthlyRanking>["rows"]

function CostFilters({ presets, selected, onSelect }: {
  presets: string[]
  selected: string | null
  onSelect: (tag: string | null) => void
}) {
  const { tr } = useI18n()
  if (!presets.length) return null
  return (
    <div role="group" aria-label={tr("消费排行标签", "Cost ranking filters")}
      className="relative z-10 flex w-fit max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-lg bg-secondary p-0.5">
      {[null, ...presets].map(tag => (
        <button key={tag === null ? "all" : "tag:" + tag} type="button"
          aria-pressed={selected === tag} title={tag ?? tr("全部公开节点", "All public nodes")}
          onClick={() => onSelect(tag)}
          className={cn(
            "max-w-40 shrink-0 cursor-pointer truncate rounded-md px-2 py-1 text-[11px] leading-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            selected === tag ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
          )}>
          {tag ?? tr("全部", "All")}
        </button>
      ))}
    </div>
  )
}

function PreviewList({ rows, empty }: { rows: RankedRows; empty: string }) {
  const { tr } = useI18n()
  const slot = useRef<HTMLDivElement>(null)
  const [capacity, setCapacity] = useState(0)
  useLayoutEffect(() => {
    const element = slot.current!
    // The available space is determined by the other cards, independent of the number of nodes.
    const measure = () => {
      const rowHeight = parseFloat(getComputedStyle(element).lineHeight)
      if (rowHeight > 0) setCapacity(Math.floor(element.getBoundingClientRect().height / rowHeight))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={slot} className="relative min-h-0 flex-1 text-xs leading-6">
      {rows.length ? (
        <ol aria-label={tr("节点月费排行", "Nodes by monthly cost")} className="absolute inset-0">
          {rows.slice(0, capacity).map((row, index) => (
            <li key={row.id} className="flex h-lh min-w-0 items-center gap-2">
              <span aria-hidden="true" className={cn("tnum w-4 shrink-0 text-center text-[10px]",
                index === 0 ? "font-semibold text-[var(--vibe-blue)]" : "text-muted-foreground")}>{index + 1}</span>
              <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}</span>
              <strong className="tnum shrink-0 text-[11px] font-semibold">{formatMonthlyCny(row.cny)}</strong>
            </li>
          ))}
        </ol>
      ) : <p className="absolute inset-0 grid place-items-center rounded-lg bg-card-subtle px-2 text-center text-xs text-muted-foreground">{empty}</p>}
    </div>
  )
}

export function CostRanking({ nodes, region, presetTags, onOpenNode }: {
  nodes: Node[]
  region: string | null
  presetTags: string[]
  onOpenNode: (id: number) => void
}) {
  const { tr, lang } = useI18n()
  const scope = region === null ? "" : regionName(region, lang)
  const [selection, setSelection] = useState<string | null>(null)
  const selected = selection !== null && presetTags.includes(selection) ? selection : null
  const plans = useMemo(() => collectMonthlyPlans(nodes), [nodes])
  const exchange = useExchangeRates(plans.some(plan => plan.currency !== "CNY"))
  const result = useMemo(() => monthlyRanking(nodes, plans, selected, exchange.rates?.rates),
    [nodes, plans, selected, exchange.rates])
  const { rows, total, omitted, nodeCount, needsExchange } = result
  const title = tr("本月消费排行", "Monthly cost ranking")
  const amount = total === null ? "—" : formatMonthlyCny(total)
  const totalLabel = omitted && rows.length ? tr("已计入小计", "Subtotal") : tr("月费合计", "Monthly total")
  const filters = <CostFilters presets={presetTags} selected={selected} onSelect={setSelection} />
  const summary = <p role="status" aria-label={tr("月费合计", "Monthly total")}
    className="shrink-0 text-end">
    <span className="block text-[10px] leading-3.5 text-muted-foreground">{totalLabel}</span>
    <strong className="tnum block text-base leading-5 font-semibold tracking-tight">{amount}</strong>
  </p>
  let empty = selected && !nodeCount ? tr("此标签下暂无公开节点", "No public nodes with this tag")
    : tr("暂无可计费节点", "No nodes with monthly pricing")
  if (!rows.length && needsExchange) {
    if (!exchange.rates && !exchange.failed) empty = tr("正在获取汇率…", "Loading exchange rates…")
    else empty = tr("暂无可换算的月费", "No convertible monthly prices")
  }
  const note = omitted ? tr(`${omitted} 台未计入`, `${omitted} excluded`) : tr("按月折算", "Monthly equivalent")
  return (
    <Dialog.Root>
      <Card role="region" aria-label={tr("本月消费排行榜", "Monthly cost ranking")}
        className="group relative min-h-56 min-w-0 gap-1.5 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
            <Wallet aria-hidden="true" className="size-3.5 shrink-0 text-[var(--vibe-blue)]" />
            {title}
          </h3>
          <span title={scope || undefined} className="min-w-0 truncate text-[10px] text-muted-foreground">{scope && scope + " · "}{tr("CNY / 月", "CNY / mo")}</span>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="min-w-0">{filters}</div>
          {summary}
        </div>
        <PreviewList rows={rows} empty={empty} />
        <div className="flex items-center justify-between gap-2 border-t border-border pt-1.5 text-[11px]">
          <span className="text-muted-foreground">{note}</span>
          <Dialog.Trigger asChild>
            <button type="button" className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 rounded-sm font-medium text-foreground outline-none after:absolute after:inset-0 after:rounded-[inherit] hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
              {tr("查看完整排行榜", "View full ranking")} <ArrowRight aria-hidden="true" className="size-3.5 text-[var(--vibe-blue)]" />
            </button>
          </Dialog.Trigger>
        </div>
      </Card>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content asChild className="vibe-glass-panel fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border outline-none">
          <Glass variant="regular">
            <header className="flex shrink-0 items-start gap-3 px-4 pt-4 sm:px-5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><Wallet aria-hidden="true" className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <Dialog.Title className="text-sm font-semibold">{title}</Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-muted-foreground">
                  {scope && scope + " · "}{tr(`按套餐折算人民币月费，已计入 ${rows.length} 台`, `Monthly plan costs in CNY · ${rows.length} included`)}
                  {omitted > 0 && ` · ${note}`}
                  {needsExchange && exchange.rates && ` · ${tr("汇率", "Rates")} ${exchange.rates.date}`}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild><GlassButton size="lg" aria-label={tr("关闭排行榜", "Close ranking")} icon={<X aria-hidden="true" />} /></Dialog.Close>
            </header>
            <div className="flex min-w-0 shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
              <div className="min-w-0">{filters}</div>
              {summary}
            </div>
            {needsExchange && exchange.failed && <p className="px-4 pt-2 text-xs text-muted-foreground sm:px-5">
              {exchange.rates ? tr("正在使用缓存汇率", "Using cached rates") : tr("暂时无法获取汇率", "Exchange rates unavailable")}
              <button type="button" onClick={exchange.retry} disabled={exchange.loading}
                className="ml-2 cursor-pointer rounded-sm text-primary underline focus-visible:outline-ring">{tr("重试", "Retry")}</button>
            </p>}
            {rows.length ? (
              <ol aria-label={tr("节点月费排行", "Nodes by monthly cost")} className="min-h-0 overflow-y-auto overscroll-contain px-4 py-1 sm:px-5">
                {rows.map((row, index) => (
                  <li key={row.id} className="border-b border-border last:border-0">
                    <Dialog.Close asChild>
                      <button type="button" onClick={() => onOpenNode(row.id)}
                        className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-1.5 py-2 text-start outline-none hover:bg-card-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
                        <span aria-hidden="true" className={cn("tnum grid size-7 shrink-0 place-items-center rounded-lg text-xs",
                          index === 0 ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground")}>{index + 1}</span>
                        <span className="min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]">{row.name}</span>
                        <strong className="tnum shrink-0 text-sm font-semibold">{formatMonthlyCny(row.cny)}</strong>
                        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    </Dialog.Close>
                  </li>
                ))}
              </ol>
            ) : <p className="px-4 py-9 text-center text-sm text-muted-foreground">{empty}</p>}
          </Glass>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
