import { ArrowUpRight, CalendarClock, Coins, Gauge, TrendingUp } from "lucide-react"

import { WebsiteLink } from "@/components/WebsiteLink"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Country, Expiry } from "@/components/NodeCard"
import type { Node } from "@/lib/api"
import {
  bytes,
  cycle,
  cycleMonths,
  expiresIn,
  FOREVER,
  money,
  monthUsage,
  pair,
  percent,
  trafficModeLabel,
} from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/**
 * Vibe "Revenue & Spend / Quota Funnel" inspired view:
 * Comprehensively visualizes server billing cycles, monthly cost equivalents per currency,
 * traffic quota consumption ranking, and renewal schedules.
 */
export function BillingView({
  nodes,
  onSelectNode,
}: {
  nodes: Node[]
  onSelectNode: (id: number) => void
}) {
  const { lang, tr } = useI18n()
  // 1. Group recurring monthly cost by currency
  const byCurrency = new Map<string, { currency: string; monthlyEq: number; totalContract: number; count: number }>()
  for (const n of nodes) {
    if (n.price <= 0) continue
    const cur = (n.currency || "CNY").toUpperCase()
    const item = byCurrency.get(cur) ?? { currency: cur, monthlyEq: 0, totalContract: 0, count: 0 }
    item.count++
    item.totalContract += n.price
    const m = cycleMonths(n.billing_cycle)
    if (m > 0) item.monthlyEq += n.price / m
    byCurrency.set(cur, item)
  }
  const currencyList = [...byCurrency.values()]

  const renewals = nodes
    .map((node) => {
      const days = expiresIn(node)
      return { node, days, permanent: days === null && node.permanent !== false }
    })
    .sort((a, b) => {
      if (a.days === null && b.days === null) return Number(a.permanent) - Number(b.permanent)
      return (a.days ?? Infinity) - (b.days ?? Infinity)
    })
  const dueCount = renewals.filter(({ days }) => days !== null && days <= 14).length
  const expiredCount = renewals.filter(({ days }) => days !== null && days < 0).length
  const permanentCount = renewals.filter(({ permanent }) => permanent).length

  // 3. Traffic Quota Leaderboard
  const byTraffic = nodes
    .map((node) => ({ node, used: monthUsage(node) }))
    .sort((a, b) => b.used - a.used)
  const quotaTitle = tr("月度流量配额排行", "Monthly Quota Utilization")

  return (
    <div className="space-y-4">
      {/* Top Row: Currency Spend Cards + Renewal Summary */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="justify-between p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium">{tr("计费节点占比", "Paid Nodes")}</span>
            <Coins className="size-4 text-[var(--vibe-blue)]" />
          </div>
          <div className="tnum text-2xl font-bold">
            {nodes.filter((n) => n.price > 0).length}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              / {nodes.length} {tr("台", "")}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="blue">
              {tr(`${currencyList.length || 0} 币种`, `${currencyList.length || 0} Currencies`)}
            </Badge>
            <span>
              {tr(
                `${nodes.filter((n) => n.price === 0).length} 免费/自建`,
                `${nodes.filter((n) => n.price === 0).length} Free / Self-hosted`,
              )}
            </span>
          </div>
        </Card>

        {currencyList.slice(0, 2).map((c) => (
          <Card key={c.currency} className="justify-between p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium">
                {tr(`${c.currency} 月均成本`, `${c.currency} Monthly Cost`)}
              </span>
              <TrendingUp className="size-4 text-[var(--vibe-cyan)]" />
            </div>
            <div className="tnum text-2xl font-bold">
              {money(c.monthlyEq, c.currency)}{" "}
              <span className="text-xs font-normal text-muted-foreground">{tr("/ 月", "/ mo")}</span>
            </div>
            <div className="tnum flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {tr("合同总额", "Contract Total")} {money(c.totalContract, c.currency)}
              </span>
              <Badge variant="outline">
                {c.count} {tr("节点", "Nodes")}
              </Badge>
            </div>
          </Card>
        ))}

        <Card className="justify-between p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium">{tr("近期续费", "Upcoming Renewals")}</span>
            <CalendarClock className="size-4 text-[var(--vibe-teal)]" />
          </div>
          <div className="tnum text-2xl font-bold">
            {dueCount}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              {tr("台 (14天内)", "nodes (14d)")}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant={expiredCount > 0 ? "rose" : "emerald"}>
              {tr(`${expiredCount} 已过期`, `${expiredCount} Expired`)}
            </Badge>
            <span>
              {tr(
                `${permanentCount} 长期`,
                `${permanentCount} Permanent`,
              )}
            </span>
          </div>
        </Card>
      </div>

      {/* Main Split: Traffic Quota Consumption vs Renewal Schedule */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Monthly Traffic Quota Utilization (7 cols) */}
        <Card className="min-w-0 p-3.5 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gauge className="size-4 text-[var(--vibe-blue)]" />
              <h3 className="text-sm font-semibold">{quotaTitle}</h3>
              <Badge className="tnum">{tr(`${byTraffic.length} 台`, `${byTraffic.length} nodes`)}</Badge>
            </div>
            <span className="text-xs text-muted-foreground">
              {tr("按本月计费流量降序", "Highest billed traffic first")}
            </span>
          </div>

          {byTraffic.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">{tr("暂无符合条件的节点", "No matching nodes")}</p>
          )}
          <ol aria-label={quotaTitle} className="mt-2 space-y-2.5">
            {byTraffic.map(({ node: n, used }, index) => {
              const pct = n.traffic_limit > 0 ? percent(used, n.traffic_limit) : null
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => onSelectNode(n.id)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl bg-card-subtle px-2.5 py-3 text-left text-xs transition-colors hover:bg-secondary/70 focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
                  >
                    <span aria-hidden="true" className={cn("tnum grid size-7 shrink-0 place-items-center rounded-lg",
                      index === 0 ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground")}>
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                        <span className="flex min-w-0 flex-1 basis-60 items-center gap-2">
                          <Country node={n} />
                          <span className="truncate font-semibold text-foreground" title={n.name}>{n.name}</span>
                          <span className="shrink-0 rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {trafficModeLabel(n.traffic_mode, lang)}
                          </span>
                          {n.traffic_reset_day > 0 && (
                            <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:inline">
                              {tr(`每月 ${n.traffic_reset_day} 日重置`, `Resets Day ${n.traffic_reset_day}`)}
                            </span>
                          )}
                        </span>
                        <span className="tnum flex flex-wrap items-center justify-between gap-x-2 gap-y-1 max-sm:w-full">
                          <span className="font-medium text-foreground">
                            {pct === null ? `${bytes(used, undefined, n.traffic_base)} / ${FOREVER}` : pair(used, n.traffic_limit, n.traffic_base)}
                          </span>
                          {pct !== null && (
                            <Badge variant={pct >= 90 ? "rose" : pct >= 75 ? "amber" : "blue"} className="text-[10px]">
                              {pct.toFixed(1)}%
                            </Badge>
                          )}
                        </span>
                      </span>
                      {pct !== null && (
                        <span className="mt-2 block h-2 overflow-hidden rounded-full bg-[var(--track)]">
                          <span
                            className={cn("block h-full rounded-full transition-[width] duration-500",
                              pct >= 90 ? "bg-rose-500" : pct >= 75 ? "bg-amber-500" : "bg-[var(--vibe-blue)]")}
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </Card>

        {/* Right: Renewal & Billing Schedule (5 cols) */}
        <Card className="p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="size-4 text-[var(--vibe-teal)]" />
              <h3 className="text-sm font-semibold">
                {tr("续费与到期日历", "Renewal Timeline")}
              </h3>
            </div>
            <span className="text-xs text-muted-foreground">
              {tr("按剩余天数排序", "Sorted by remaining days")}
            </span>
          </div>

          <div className="mt-2 space-y-2.5">
            {renewals.map(({ node: n, days, permanent }) => (
              <div
                key={n.id}
                onClick={() => onSelectNode(n.id)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-xl bg-card-subtle px-3 py-2.5 text-xs transition-colors hover:bg-secondary/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Country node={n} />
                    <span className="truncate font-semibold">{n.name}</span>
                    <WebsiteLink node={n} />
                  </div>
                  <div className="tnum mt-0.5 text-[11px] text-muted-foreground">
                    {permanent
                      ? tr("长期有效 / 一次性买断", "Permanent / One-time")
                      : `${tr("到期日：", "Expires: ")}${days !== null && n.expires_at ? n.expires_at : "—"}`}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  {n.price > 0 ? (
                    <span className="tnum font-semibold text-foreground">
                      {money(n.price, n.currency)} / {cycle(n.billing_cycle, lang)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">{tr("免费", "Free")}</span>
                  )}
                  <div className="flex items-center gap-1">
                    <Expiry node={n} />
                    <ArrowUpRight className="size-3 text-muted-foreground" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
