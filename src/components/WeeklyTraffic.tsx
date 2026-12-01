import { useEffect, useRef, useState } from "react"
import { ChartNoAxesColumn } from "lucide-react"
import { Dialog } from "radix-ui"
import { Card } from "@/components/ui/card"
import { TrafficRankingContent } from "@/components/TrafficRanking"
import { axisBytes, bytes } from "@/lib/format"
import { regionName } from "@/lib/regions"
import { useI18n } from "@/lib/i18n"
import { readWeeklyTraffic, type TrafficDay, type TrafficWeek } from "@/lib/weekly-traffic"

const refreshInterval = 5 * 60_000

function useWeeklyTraffic() {
  const [week, setWeek] = useState<TrafficWeek | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let pending: AbortController | undefined
    let mounted = true
    let lastRequest = -Infinity
    async function load() {
      if (document.hidden || pending || Date.now() - lastRequest < refreshInterval) return
      const controller = new AbortController()
      pending = controller
      const timeout = window.setTimeout(() => controller.abort(), 15_000)
      lastRequest = Date.now()
      try {
        const response = await fetch("/api/traffic/weekly", {
          signal: controller.signal,
          cache: "no-store",
        })
        if (!response.ok) throw new Error("Weekly traffic unavailable")
        const next = readWeeklyTraffic(await response.json())
        if (mounted) {
          setWeek(next)
          setError(false)
        }
      } catch {
        if (mounted) {
          setWeek(null)
          setError(true)
        }
      } finally {
        pending = undefined
        window.clearTimeout(timeout)
      }
    }
    void load()
    const timer = window.setInterval(load, refreshInterval)
    document.addEventListener("visibilitychange", load)
    return () => {
      mounted = false
      pending?.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", load)
    }
  }, [attempt])
  return { week, error, retry: () => { setError(false); setAttempt(n => n + 1) } }
}

const total = (day: TrafficDay) => (day.rx ?? 0) + (day.tx ?? 0)

function WeekPlot({ days, scope }: { days: TrafficDay[]; scope: string }) {
  const { tr } = useI18n()
  const [selected, setSelected] = useState<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const day = days.find(item => item.date === selected)
  const peak = Math.max(...days.map(total))
  const partial = days.some(item => item.observed < item.expected)
  const down = days.reduce((acc, item) => acc + (item.rx ?? 0), 0)
  const up = days.reduce((acc, item) => acc + (item.tx ?? 0), 0)
  function detail(item: TrafficDay) {
    if (!item.observed) return tr("当天无记录", "No data for this day")
    const coverage = tr(`${item.observed}/${item.expected} 台节点有记录`, `${item.observed}/${item.expected} nodes recorded`)
    return `${tr("下载", "Download")} ${bytes(item.rx!)} · ${tr("上传", "Upload")} ${bytes(item.tx!)} · ${coverage}`
  }
  return <Dialog.Root open={!!day} onOpenChange={open => { if (!open) setSelected(null) }}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="size-2 rounded-xs bg-[var(--vibe-blue)]" />{tr("下载", "Download")} <b className="tnum text-foreground">{bytes(down)}</b></span>
      <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="size-2 rounded-xs bg-[var(--vibe-teal)]" />{tr("上传", "Upload")} <b className="tnum text-foreground">{bytes(up)}</b></span>
    </div>
    <div className="my-auto grid grid-cols-[auto_minmax(0,1fr)] gap-x-1.5">
      <div aria-hidden="true" className="tnum flex flex-col items-end justify-between pb-5 text-[9px] leading-none text-muted-foreground">
        <span>{peak > 0 ? axisBytes(peak) : ""}</span><span>0</span>
      </div>
      <div className="relative grid min-w-0 grid-cols-7">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1 bottom-5 flex flex-col justify-between">
          {[0, 1, 2].map(tick => <span key={tick} className="border-t border-dashed border-border" />)}
        </div>
        {days.map(item => {
          const sum = total(item)
          const dateLabel = Number(item.date.slice(5, 7)) + "/" + Number(item.date.slice(8))
          return <button type="button" key={item.date} aria-haspopup="dialog" aria-expanded={selected === item.date}
            aria-label={`${item.date} · ${detail(item)} · ${tr("查看当日排行", "View daily ranking")}`}
            title={`${item.date} · ${detail(item)}`}
            onClick={event => { trigger.current = event.currentTarget; setSelected(item.date) }}
            className="relative min-w-0 cursor-pointer rounded-md text-muted-foreground outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden="true" className="mx-auto flex h-19 w-1/2 max-w-6 flex-col justify-end pt-1">
              {sum > 0 ? <span className="flex min-h-px w-full flex-col overflow-hidden rounded-t-sm" style={{height: `${sum / peak * 100}%`}}>
                <i className="bg-[var(--vibe-teal)]" style={{flexGrow:item.tx ?? 0}} />
                <i className="bg-[var(--vibe-blue)]" style={{flexGrow:item.rx ?? 0}} />
              </span> : item.observed ? <span className="h-px bg-[var(--vibe-blue)]" /> : <span className="text-center text-xs">—</span>}
            </span>
            <span aria-hidden="true" className="tnum block pt-1 text-[9px] leading-4">{dateLabel}</span>
          </button>
        })}
      </div>
    </div>
    <p className="text-[10px] text-muted-foreground">{tr("选择日期查看前 10 名", "Select a day for its top 10")}{partial && tr(" · 部分记录缺失", " · Partial coverage")}</p>
    {day && <TrafficRankingContent title={tr("当日流量排行", "Daily traffic ranking")}
      description={`${day.date} · ${scope} · ${detail(day)}`}
      rows={day.topNodes ?? []}
      empty={day.observed ? tr("暂无当日节点排行", "Daily rankings unavailable") : tr("当天没有流量记录", "No data for this day")}
      onCloseAutoFocus={event => { if (trigger.current?.isConnected) { event.preventDefault(); trigger.current.focus() } }}
    />}
  </Dialog.Root>
}

export function WeeklyTraffic({ region }: { region: string | null }) {
  const { tr, lang } = useI18n()
  const { week, error, retry } = useWeeklyTraffic()
  const days = region === null ? week?.all : week?.regions.get(region)
  const scope = region === null ? tr("全部公开节点", "All public nodes") :
    tr(`${regionName(region, lang)} · 全部标签`, `${regionName(region, lang)} · All tags`)
  return <Card className="min-h-48 min-w-0 justify-between gap-2 p-3.5">
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <ChartNoAxesColumn aria-hidden="true" className="size-3.5 shrink-0 text-[var(--vibe-blue)]" />
        <h3 className="truncate text-xs font-semibold">{tr("近 7 天流量", "7-day traffic")}</h3>
      </div>
      <span title={tr("按 Hub 当地时间统计最近 7 个完整自然日", "The last 7 completed days in the Hub’s time zone")}
        className="min-w-0 truncate text-[10px] text-muted-foreground">{scope}</span>
    </div>
    {days?.some(day => day.observed) ? <WeekPlot key={region === null ? "all" : "region:" + region} days={days} scope={scope} /> :
      <div role="status" className="my-auto rounded-lg bg-card-subtle px-3 py-5 text-center text-xs text-muted-foreground">
        {week ? tr("近 7 天暂无流量记录", "No recorded traffic in the last 7 days") :
          error ? tr("暂时无法读取流量记录", "Traffic history unavailable") : tr("正在读取流量记录…", "Loading traffic history…")}
        {error && <button type="button" onClick={retry} className="ml-2 cursor-pointer rounded-sm font-medium text-primary underline focus-visible:outline-ring">{tr("重试", "Retry")}</button>}
      </div>}
  </Card>
}
