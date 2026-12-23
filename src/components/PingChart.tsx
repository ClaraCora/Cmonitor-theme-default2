import { useMemo, useState } from "react"
import { ChevronDown, ChevronLeft, ChevronRight, RotateCcw, ZoomIn } from "lucide-react"
import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import { Button } from "@/components/ui/button"
import { clockFor, tickClock, timeTicks } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { lossPeriods, periodLabel, type LossPeriod, type PingRow } from "@/lib/ping-history"
import { cn } from "@/lib/utils"

type Probe = { id: number; name: string; color: string; dash?: string }
const AXIS = { stroke: "currentColor", fontSize: 11, tickLine: false, axisLine: false }
const AXIS_WIDTH = 82
const RIGHT = 8
const PAGE_SIZE = 6
const lossTone = (full: boolean) => (full ? "text-rose-700 dark:text-rose-300" : "text-amber-800 dark:text-amber-300")

function PeriodSummary({ period, name }: { period: LossPeriod; name: string }) {
  const { tr } = useI18n()
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className="tnum font-semibold text-foreground">{periodLabel(period.start, period.end)}</span>
      <span className="max-w-full truncate" title={name}>
        {name}
      </span>
      <span className={cn("tnum font-semibold", lossTone(period.allTimeout))}>
        {period.allTimeout ? tr("全部超时", "Timeout") : tr("丢包峰值", "Peak loss")} {period.peak}%
      </span>
    </span>
  )
}

function LossTrack({
  probe,
  rows,
  periods,
  active,
  select,
  stepMs,
}: {
  probe: Probe
  rows: PingRow[]
  periods: LossPeriod[]
  active: LossPeriod | undefined
  select: (period: LossPeriod) => void
  stepMs: number
}) {
  const { tr } = useI18n()
  const paths = useMemo(() => {
    const tracks = ["", "", ""]
    let prev = -1
    let begin = 0
    for (let i = 0; i <= rows.length; i++) {
      const loss = rows[i]?.[`l${probe.id}`]
      const state = typeof loss !== "number" ? -1 : loss === 0 ? 0 : rows[i][`t${probe.id}`] === null ? 2 : 1
      if (prev === state) continue
      if (prev >= 0) {
        const box = `M${begin} 0H${i}v12H${begin}Z`
        tracks[0] += box
        if (prev === 1) tracks[1] += `M${begin} 3.5H${i}v5H${begin}Z`
        if (prev === 2) tracks[2] += box
      }
      begin = i
      prev = state
    }
    return tracks
  }, [rows, probe.id])
  const matches = periods.filter((p) => p.id === probe.id)
  const selected = active?.id === probe.id
  const start = rows[0].ts
  const span = rows.length * stepMs
  return (
    <button
      type="button"
      className="group flex min-h-11 w-full items-center rounded-md text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none enabled:cursor-pointer sm:min-h-8"
      style={{ paddingRight: RIGHT }}
      title={probe.name}
      aria-label={tr(
        `${probe.name}，定位丢包时段，共 ${matches.length} 段`,
        `${probe.name}, locate loss, ${matches.length} periods`,
      )}
      disabled={!matches.length}
      onClick={(event) => {
        if (!event.detail) return select(matches[0])
        const bounds = event.currentTarget.getBoundingClientRect()
        const offset = event.clientX - bounds.left - AXIS_WIDTH
        if (offset < 0) return select(matches[0])
        const time = start + (span * offset) / (bounds.width - AXIS_WIDTH - RIGHT)
        const distance = (p: LossPeriod) => Math.max(p.start - time, time - p.end, 0)
        select(matches.reduce((a, b) => (distance(a) <= distance(b) ? a : b)))
      }}
    >
      <span
        className="flex shrink-0 items-center gap-1 pr-2 text-[11px] font-medium text-foreground"
        style={{ width: AXIS_WIDTH }}
      >
        <span className="size-1.5 shrink-0 rounded-full" style={{ background: probe.color }} />
        <span className="truncate">{probe.name}</span>
      </span>
      <span className="vibe-hatch relative h-3 min-w-0 flex-1 rounded-sm bg-secondary group-enabled:group-hover:ring-2 group-enabled:group-hover:ring-ring/30">
        <svg
          className="block h-full w-full overflow-hidden rounded-sm"
          viewBox={`0 0 ${rows.length} 12`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={paths[0]} fill="var(--card)" />
          <path d={paths[0]} fill="var(--vibe-teal)" fillOpacity="0.28" />
          <path
            d={paths[1]}
            fill="var(--vibe-amber)"
            stroke="var(--vibe-amber)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={paths[2]}
            fill="var(--vibe-rose)"
            stroke="var(--vibe-rose)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {selected && (
          <span
            className="absolute -inset-y-1 min-w-2 -translate-x-1/2 rounded-sm border-2 border-foreground ring-1 ring-card"
            style={{
              left: `${(((active.start + active.end) / 2 - start) / span) * 100}%`,
              width: `${((active.end - active.start) / span) * 100}%`,
            }}
          />
        )}
      </span>
    </button>
  )
}

function PingTooltip({ row, probes, stepMs }: { row: PingRow; probes: Probe[]; stepMs: number }) {
  const { tr } = useI18n()
  return (
    <div className="tnum max-w-[min(72vw,320px)] rounded-xl border bg-card p-3 text-xs text-foreground shadow-lg">
      <p className="mb-1 font-semibold">{periodLabel(row.ts, row.ts + stepMs)}</p>
      {probes.map(({ id, name, color }) => {
        const latency = row[`t${id}`]
        const loss = row[`l${id}`]
        return (
          <div key={id} className="flex items-center gap-1.5 py-0.5">
            <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
            <span className="mr-auto truncate">{name}</span>
            {typeof loss !== "number" ? (
              tr("无记录", "No data")
            ) : latency === null ? (
              <strong className={lossTone(true)}>{tr("超时", "Timeout")} 100%</strong>
            ) : (
              <span className="shrink-0">
                {latency} ms
                {loss > 0 && (
                  <strong className={lossTone(false)}>
                    {" "}
                    · {tr("丢包", "Loss")} {loss}%
                  </strong>
                )}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function PingChart({
  probes,
  rows,
  stepMs,
  hours,
  smooth,
}: {
  probes: Probe[]
  rows: PingRow[]
  stepMs: number
  hours: number
  smooth: boolean
}) {
  const { tr } = useI18n()
  const [zoom, setZoom] = useState<[number, number] | null>(null)
  const [selected, setSelected] = useState<LossPeriod | null>(null)
  const [page, setPage] = useState<number | null>(null)
  const first = zoom?.[0] ?? 0
  const last = zoom?.[1] ?? rows.length - 1
  const visible = useMemo(() => rows.slice(first, last + 1), [rows, first, last])
  const periods = useMemo(
    () =>
      lossPeriods(
        visible,
        probes.map((p) => p.id),
        stepMs,
      ),
    [visible, probes, stepMs],
  )
  const index = Math.max(
    0,
    periods.findIndex((p) => p.id === selected?.id && p.start === selected.start),
  )
  const current = periods[index]
  const name = (p: LossPeriod) => probes.find((probe) => probe.id === p.id)!.name
  const show = (p: LossPeriod) => {
    setSelected(p)
    setPage(null)
  }
  const changeZoom = (range: [number, number] | null) => {
    setZoom(range)
    setPage(null)
    setSelected(null)
  }
  const from = rows[first].ts
  const to = rows[last].ts
  const ticks = timeTicks(from, to)
  const hasReply = visible.some((row) => probes.some(({ id }) => typeof row[`t${id}`] === "number"))
  const pages = Math.ceil(periods.length / PAGE_SIZE)
  const canZoom = current && !zoom && (current.start - from > stepMs * 6 || to - current.end >= stepMs * 6)
  const zoomToPeriod = () => {
    const left = rows.findIndex((row) => row.ts === current.start)
    const right = left + (current.end - current.start) / stepMs - 1
    setZoom([Math.max(first, left - 6), Math.min(last, right + 6)])
    show(current)
  }
  return (
    <div className="min-w-0 text-muted-foreground max-sm:mr-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-semibold text-foreground">{tr("丢包时间线", "Packet loss")}</h4>
          <span>{tr(`本地时间 · 按 ${stepMs / 60000} 分钟统计`, `Local time · ${stepMs / 60000} min intervals`)}</span>
        </div>
        {zoom && (
          <Button variant="ghost" size="xs" onClick={() => changeZoom(null)}>
            <RotateCcw />
            {tr("重置缩放", "Reset zoom")}
          </Button>
        )}
      </div>
      {current ? (
        <div className="mb-2 rounded-xl bg-card-subtle px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="min-w-0 space-y-1" aria-live="polite" aria-atomic="true">
              <span className="text-[11px]">
                {index === 0 ? tr("最近丢包", "Latest loss") : tr("所选时段", "Selected period")}
              </span>
              <PeriodSummary period={current} name={name(current)} />
            </div>
            <div className="flex flex-wrap items-center gap-1 max-sm:w-full">
              <Button
                variant="ghost"
                size="icon"
                className="max-sm:size-11"
                aria-label={tr("更早的丢包", "Older loss")}
                disabled={index === periods.length - 1}
                onClick={() => show(periods[index + 1])}
              >
                <ChevronLeft />
              </Button>
              <span
                className="tnum text-xs"
                aria-label={tr(`共 ${periods.length} 个丢包时段`, `${periods.length} loss periods`)}
              >
                {periods.length - index} / {periods.length}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="max-sm:size-11"
                aria-label={tr("更晚的丢包", "Newer loss")}
                disabled={!index}
                onClick={() => show(periods[index - 1])}
              >
                <ChevronRight />
              </Button>
              {canZoom && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto max-sm:size-11"
                  title={tr("放大丢包时段", "Zoom to loss")}
                  aria-label={tr("放大丢包时段", "Zoom to loss")}
                  onClick={zoomToPeriod}
                >
                  <ZoomIn />
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                className="max-sm:ml-auto max-sm:h-11"
                aria-expanded={page !== null}
                onClick={() => setPage(page === null ? Math.floor(index / PAGE_SIZE) : null)}
              >
                {tr("时段列表", "Periods")}
                <ChevronDown className={cn(page !== null && "rotate-180")} />
              </Button>
            </div>
          </div>
          {page !== null && (
            <div className="mt-2 divide-y border-t">
              {periods.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((p) => (
                <button
                  type="button"
                  key={`${p.id}-${p.start}`}
                  aria-pressed={p === current}
                  onClick={() => show(p)}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-2 py-2 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-primary"
                >
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      p === current ? "bg-primary" : "bg-muted-foreground/30",
                    )}
                  />
                  <PeriodSummary name={name(p)} period={p} />
                </button>
              ))}
              {pages > 1 && (
                <div className="flex items-center justify-between pt-1 text-xs">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="max-sm:h-11"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    {tr("上一页", "Previous")}
                  </Button>
                  {page + 1} / {pages}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="max-sm:h-11"
                    disabled={page === pages - 1}
                    onClick={() => setPage(page + 1)}
                  >
                    {tr("下一页", "Next")}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="mb-2 rounded-lg bg-card-subtle px-3 py-2 text-xs">
          {hasReply
            ? tr("所选范围内未检测到丢包", "No loss detected in this range")
            : tr("所选范围内无有效探测记录", "No probe samples in this range")}
        </p>
      )}
      {probes.map((probe) => (
        <LossTrack
          key={probe.id}
          probe={probe}
          rows={visible}
          periods={periods}
          active={current}
          select={show}
          stepMs={stepMs}
        />
      ))}
      <div className={cn("relative w-full", hasReply ? "h-56 sm:h-64" : "h-32")}>
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ left: 0, top: 0, right: RIGHT, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
            <XAxis
              {...AXIS}
              dataKey="ts"
              type="number"
              orientation="top"
              domain={[from - stepMs / 2, to + stepMs / 2]}
              allowDataOverflow
              ticks={ticks}
              tickFormatter={tickClock(ticks, hours)}
              minTickGap={hours > 24 ? 42 : 20}
            />
            <YAxis
              {...AXIS}
              unit="ms"
              width={AXIS_WIDTH}
              domain={hasReply ? ["auto", "auto"] : [0, 1]}
              allowDataOverflow={!hasReply}
              tick={hasReply}
            />
            <Tooltip
              isAnimationActive={false}
              filterNull={false}
              content={({ active, payload }) => {
                const row = active && payload[0]?.payload
                return row && <PingTooltip row={row} probes={probes} stepMs={stepMs} />
              }}
            />
            {current && (
              <ReferenceArea
                x1={current.start - stepMs / 2}
                x2={current.end - stepMs / 2}
                fill={current.allTimeout ? "var(--vibe-rose)" : "var(--vibe-amber)"}
                fillOpacity={0.14}
              />
            )}
            {current && (
              <ReferenceLine
                x={(current.start + current.end - stepMs) / 2}
                stroke={current.allTimeout ? "var(--vibe-rose)" : "var(--vibe-amber)"}
                strokeDasharray="4 3"
              />
            )}
            {probes.length === 1 && (
              <Area
                dataKey={`${smooth ? "c" : "b"}${probes[0].id}`}
                stroke="none"
                fill={probes[0].color}
                fillOpacity={0.18}
                isAnimationActive={false}
                tooltipType="none"
                legendType="none"
              />
            )}
            {probes.map((probe) => (
              <Line
                key={probe.id}
                dataKey={`${smooth ? "s" : "t"}${probe.id}`}
                name={probe.name}
                stroke={probe.color}
                strokeDasharray={probe.dash}
                strokeWidth={1.75}
                isAnimationActive={false}
                dot={({ cx, cy, points, index, stroke }) =>
                  cy != null && points[index - 1]?.y == null && points[index + 1]?.y == null ? (
                    <circle cx={cx} cy={cy} r={2} fill={stroke} />
                  ) : null
                }
              />
            ))}
            {rows.length > 1 && (
              <Brush
                dataKey="ts"
                height={26}
                travellerWidth={10}
                tickFormatter={clockFor(hours)}
                fill="var(--card-subtle)"
                stroke="var(--muted-foreground)"
                startIndex={first}
                endIndex={last}
                onChange={(r) => changeZoom([r.startIndex ?? 0, r.endIndex ?? rows.length - 1])}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
        {!hasReply && (
          <div
            className="pointer-events-none absolute top-[30px] flex items-center justify-center text-center text-xs"
            style={{ left: AXIS_WIDTH, right: RIGHT, bottom: rows.length > 1 ? 26 : 0 }}
          >
            <span className="rounded-md bg-card/90 px-2 py-1.5 text-foreground">
              {current
                ? tr("有效探测全部超时", "All recorded probes timed out")
                : tr("暂无延迟数据", "No latency data")}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
