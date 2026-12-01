import { useMemo, useState } from "react"
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Globe,
  Zap,
} from "lucide-react"

import { CostRanking } from "@/components/CostRanking"
import { WeeklyTraffic } from "@/components/WeeklyTraffic"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { VibeSparkline, VibeWorldMap } from "@/components/VibeCharts"
import { groupsOf, selectedSpeedHistory, speedHistory, type Node } from "@/lib/api"
import { bytes, rate } from "@/lib/format"
import { regionCode } from "@/lib/regions"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function TrafficMetrics({ nodes, group, region, standalone }: {
  nodes: Node[]
  group: string | null
  region: string | null
  standalone: boolean
}) {
  const { tr } = useI18n()
  const sum = (pick: (n: Node) => number) => nodes.reduce((total, n) => total + pick(n), 0)
  const speeds = useMemo(() => region === null ? speedHistory.get(group) ?? [] : selectedSpeedHistory(nodes), [region, group, nodes])
  const nowSpeed = speeds.at(-1) ?? { rx: 0, tx: 0 }
  const day = sum(n => n.day_rx + n.day_tx)
  const down = sum(n => n.month_rx)
  const up = sum(n => n.month_tx)
  const month = down + up
  return (
    <div className={cn("grid min-w-0 gap-3", standalone ? "sm:grid-cols-2" : "grid-rows-2")}>
      <Card className="min-w-0 justify-between gap-2 p-3.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          {tr("月度流量", "Monthly Traffic")}
          <Activity aria-hidden="true" className="size-3" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="tnum text-xl leading-none font-bold tracking-tight">{bytes(month)}</span>
          <Badge variant="emerald" className="tnum px-1.5 py-0 text-[10px]">
            {tr("今日", "Today")} {bytes(day)}
          </Badge>
        </div>
        <div className="space-y-1.5">
          <div aria-hidden="true" className="flex h-1 overflow-hidden rounded-full bg-[var(--track)]">
            {month > 0 && <>
              <span className="bg-[var(--vibe-blue)]" style={{ width: `${down / month * 100}%` }} />
              <span className="flex-1 bg-[var(--vibe-teal)]" />
            </>}
          </div>
          <div className="tnum flex flex-wrap justify-between gap-x-2 text-[10px] text-muted-foreground">
            <span>{tr("下载", "Download")} {bytes(down)}</span>
            <span>{tr("上传", "Upload")} {bytes(up)}</span>
          </div>
        </div>
      </Card>

      <Card className="justify-between gap-1.5 p-3.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span className="truncate font-medium">
            {tr("实时带宽", "Throughput")}
          </span>
          <Zap className="size-3 shrink-0 text-muted-foreground" />
        </div>
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="tnum flex items-baseline gap-1 text-xl font-bold leading-none tracking-tight">
              <ArrowDown className="size-3.5 text-[var(--vibe-blue)]" />
              {rate(nowSpeed.rx)}
            </div>
            <div className="flex items-center gap-1.5">
              <Badge variant="blue" className="tnum px-1.5 py-0 text-[10px]">
                <ArrowUp className="size-2.5" /> {rate(nowSpeed.tx)}
              </Badge>
              <span className="tnum truncate text-[10px] text-muted-foreground">
                TCP {sum((n) => n.metrics?.tcp ?? 0)} · UDP {sum((n) => n.metrics?.udp ?? 0)}
              </span>
            </div>
          </div>
          <div className="w-20 shrink-0">
            <VibeSparkline
              height={28}
              series={[
                { values: speeds.map((s) => s.rx), color: "var(--vibe-blue)" },
                { values: speeds.map((s) => s.tx), color: "var(--vibe-cyan)" },
              ]}
            />
          </div>
        </div>
      </Card>

    </div>
  )
}

function GlobalNodes({ nodes, defaultMapStyle, onSelectNode }: {
  nodes: Node[]
  defaultMapStyle: "globe" | "dotted"
  onSelectNode: (id: number) => void
}) {
  const { tr } = useI18n()
  const [mapMode, setMapMode] = useState<"globe" | "dotted">(defaultMapStyle)

  const countries = new Set(nodes.map((n) => regionCode(n.country)).filter(Boolean))
  const groups = groupsOf(nodes)
  const onlineCount = nodes.filter((n) => n.online).length
  const onlinePct = nodes.length > 0 ? (onlineCount / nodes.length) * 100 : 0

  return (
    <Card className="min-w-0 justify-between gap-2 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Globe className="size-3.5 shrink-0 text-[var(--vibe-blue)]" />
          <h3 className="truncate text-xs font-semibold">
            {tr("全球节点", "Global Nodes")}
          </h3>
        </div>
        <div className="inline-flex shrink-0 rounded-lg bg-secondary p-0.5 text-[10px]">
          <button
            type="button"
            aria-pressed={mapMode === "globe"}
            onClick={() => setMapMode("globe")}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 font-medium transition-colors",
              mapMode === "globe" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground",
            )}
          >
            {tr("3D 地球", "3D Globe")}
          </button>
          <button
            type="button"
            aria-pressed={mapMode === "dotted"}
            onClick={() => setMapMode("dotted")}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 font-medium transition-colors",
              mapMode === "dotted" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground",
            )}
          >
            {tr("点阵图", "Dotted")}
          </button>
        </div>
      </div>

      {mapMode === "globe" ? (
        <div className="my-auto flex items-center justify-between gap-3">
          <VibeWorldMap
            nodes={nodes}
            mode="globe"
            onSelectNode={onSelectNode}
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between rounded-lg bg-card-subtle px-2.5 py-1.5 text-xs">
              <span className="truncate text-[11px] text-muted-foreground">
                {tr("地区", "Regions")}
              </span>
              <span className="tnum font-bold text-foreground">{countries.size}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-card-subtle px-2.5 py-1.5 text-xs">
              <span className="truncate text-[11px] text-muted-foreground">
                {tr("分组", "Groups")}
              </span>
              <span className="tnum font-bold text-foreground">{groups.length || Number(nodes.length > 0)}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-card-subtle px-2.5 py-1.5 text-xs">
              <span className="truncate text-[11px] text-muted-foreground">
                {tr("在线", "Active")}
              </span>
              <span className="tnum font-bold text-[var(--vibe-teal)]">
                {onlineCount}
                <span className="text-[10px] font-normal text-muted-foreground">/{nodes.length}</span>
              </span>
            </div>
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-muted-foreground">{tr("在线率", "Coverage")}</span>
                <span className="tnum font-semibold text-foreground">{onlinePct.toFixed(0)}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--track)]">
                <div
                  className="h-full rounded-full bg-[var(--vibe-blue)] transition-all"
                  style={{ width: `${onlinePct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="my-auto">
          <VibeWorldMap
            nodes={nodes}
            mode="dotted"
            onSelectNode={onSelectNode}
          />
        </div>
      )}
    </Card>
  )
}

export function Summary({
  nodes, costNodes, presetTags, group, region, showKpi, showAnalytics, showBilling, mapStyle, onSelectNode,
}: {
  nodes: Node[]
  costNodes: Node[]
  presetTags: string[]
  group: string | null
  region: string | null
  showKpi: boolean
  showAnalytics: boolean
  showBilling: boolean
  mapStyle: "globe" | "dotted"
  onSelectNode: (id: number) => void
}) {
  if (!showAnalytics) return showKpi ? <TrafficMetrics nodes={nodes} group={group} region={region} standalone /> : null
  const columns = 2 + Number(showKpi) + Number(showBilling)
  return (
    <div className={cn("grid grid-cols-1 gap-3 md:grid-cols-2",
      columns === 4 && "xl:grid-cols-4",
      columns === 3 && "md:max-xl:[&>:first-child]:col-span-2 xl:grid-cols-3",
    )}>
      {showKpi && <TrafficMetrics nodes={nodes} group={group} region={region} standalone={false} />}
      <GlobalNodes nodes={nodes} defaultMapStyle={mapStyle} onSelectNode={onSelectNode} />
      <WeeklyTraffic region={region} />
      {showBilling && <CostRanking nodes={costNodes} region={region} presetTags={presetTags} onOpenNode={onSelectNode} />}
    </div>
  )
}
