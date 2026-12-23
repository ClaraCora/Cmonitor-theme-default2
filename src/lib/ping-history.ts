export const PING_BUDGET = 1440

export type PingPoint = {
  task_id: number
  ts: number
  latency: number | null
  band?: [number, number]
  loss?: number
}

export type PingHistory = {
  ping: PingPoint[]
  step?: number
  probes: Record<string, string>
  loss?: Record<string, number>
  stats?: Record<string, { loss_pct: number | null; error_count: number; p50_ms?: number | null }>
}

export type PingRow = { ts: number } & Record<string, number | [number, number] | null>
export type LossPeriod = { id: number; start: number; end: number; peak: number; allTimeout: boolean }

// Older Hubs return the bucket start but omit the step. Match sample_step for the requested point budget.
export function pingStep(hours: number, step: number | undefined): number {
  return step && Number.isSafeInteger(step) && step > 0 ? step : Math.max(1, Math.ceil((hours * 60) / PING_BUDGET)) * 60
}

export function groupPings(history: PingHistory) {
  const groups = new Map<number, PingPoint[]>()
  for (const p of Array.isArray(history.ping) ? history.ping : []) {
    if (!p || !Number.isSafeInteger(p.task_id) || !Number.isSafeInteger(p.ts) || p.ts <= 0) continue
    const valid = typeof p.latency === "number" && Number.isFinite(p.latency) && p.latency >= 0 && p.latency <= 60_000
    if (!valid && !(p.latency === null && p.loss === 100)) continue
    const points = groups.get(p.task_id) ?? []
    const loss = typeof p.loss === "number" && p.loss > 0 && p.loss <= 100 ? p.loss : 0
    points.push({ ...p, loss })
    groups.set(p.task_id, points)
  }
  for (const [key, stats] of Object.entries(history.stats ?? {})) {
    const id = Number(key)
    if (Number.isSafeInteger(id) && stats?.error_count > 0 && !groups.has(id)) groups.set(id, [])
  }
  for (const points of groups.values()) points.sort((a, b) => a.ts - b.ts)
  return groups
}

export function fillPingGaps(rows: Map<number, PingRow>, step: number): PingRow[] {
  const sorted = [...rows.values()].sort((a, b) => a.ts - b.ts)
  if (sorted.length < 2) return sorted
  const first = sorted[0].ts / 1000
  const count = (sorted.at(-1)!.ts / 1000 - first) / step + 1
  if (!Number.isInteger(count) || count > PING_BUDGET + 1) return sorted
  return Array.from({ length: count }, (_, i) => {
    const ts = first + i * step
    return rows.get(ts) ?? { ts: ts * 1000 }
  })
}

export function lossPeriods(rows: PingRow[], ids: number[], stepMs: number): LossPeriod[] {
  const periods: LossPeriod[] = []
  for (const id of ids) {
    let current: LossPeriod | undefined
    for (const row of rows) {
      const loss = row[`l${id}`]
      if (typeof loss !== "number" || loss <= 0) continue
      const timeout = row[`t${id}`] === null
      if (!current || current.end !== row.ts) {
        current = { id, start: row.ts, end: row.ts + stepMs, peak: loss, allTimeout: timeout }
        periods.push(current)
        continue
      }
      current.end += stepMs
      current.peak = Math.max(current.peak, loss)
      current.allTimeout &&= timeout
    }
  }
  return periods.sort((a, b) => b.end - a.end || b.start - a.start || a.id - b.id)
}

export function periodLabel(start: number, end: number): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  const stamp = (date: Date, withDay: boolean) => {
    const day = withDay ? `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ` : ""
    return `${day}${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
  const a = new Date(start)
  const b = new Date(end)
  return `${stamp(a, true)}–${stamp(b, a.toDateString() !== b.toDateString())}`
}
