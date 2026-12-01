import { regionCode } from "./regions.ts"

export interface WeeklyNode {
  id: number
  name: string
  rx: number
  tx: number
}

export interface TrafficDay {
  date: string
  rx: number | null
  tx: number | null
  observed: number
  expected: number
  topNodes?: WeeklyNode[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0

function isRankedNode(row: unknown): row is WeeklyNode {
  return isRecord(row) && isCount(row.id) && row.id > 0 && typeof row.name === "string" &&
    isCount(row.rx) && isCount(row.tx)
}

export interface TrafficWeek {
  all: TrafficDay[]
  regions: Map<string, TrafficDay[]>
}

function readDates(input: unknown): string[] {
  if (!Array.isArray(input) || input.length !== 7) throw new Error("Invalid weekly interval")
  let previous = 0
  return input.map((date: unknown, i: number) => {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid day")
    const timestamp = Date.parse(date)
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date ||
      (i > 0 && timestamp - previous !== 86_400_000)) throw new Error("Invalid weekly interval")
    previous = timestamp
    return date
  })
}

function readDays(dates: string[], buckets: unknown): TrafficDay[] {
  if (!Array.isArray(buckets) || buckets.length !== dates.length) throw new Error("Invalid weekly traffic")
  return dates.map((date, i) => {
    const bucket: unknown = buckets[i]
    if (!isRecord(bucket)) throw new Error("Invalid traffic bucket")
    const { rx, tx, observed_nodes: observed, expected_nodes: expected, top_nodes: top } = bucket
    if (!isCount(observed) || !isCount(expected) || observed > expected ||
      (observed ? !isCount(rx) || !isCount(tx) : rx !== null || tx !== null))
      throw new Error("Invalid traffic counters")
    const topNodes = Array.isArray(top) && top.every(isRankedNode) ? topTen(top) : undefined
    return { date, rx: isCount(rx) ? rx : null, tx: isCount(tx) ? tx : null, observed, expected, topNodes }
  })
}


function topTen(nodes: WeeklyNode[]): WeeklyNode[] {
  return [...nodes].sort((a, b) => (b.rx + b.tx) - (a.rx + a.tx) || a.id - b.id).slice(0, 10)
}

function combine(a: TrafficDay, b: TrafficDay): TrafficDay {
  const observed = a.observed + b.observed
  return {
    date: a.date, observed, expected: a.expected + b.expected,
    rx: observed ? (a.rx ?? 0) + (b.rx ?? 0) : null,
    tx: observed ? (a.tx ?? 0) + (b.tx ?? 0) : null,
    topNodes: a.topNodes && b.topNodes ? topTen([...a.topNodes, ...b.topNodes]) : undefined,
  }
}

export function readWeeklyTraffic(value: unknown): TrafficWeek {
  if (!isRecord(value)) throw new Error("Invalid weekly traffic")
  const dates = readDates(value.days)
  const all = readDays(dates, value.all)
  const regions = new Map<string, TrafficDay[]>()
  if (isRecord(value.regions)) {
    for (const [key, buckets] of Object.entries(value.regions)) {
      const code = regionCode(key)
      const series = readDays(dates, buckets)
      const previous = regions.get(code)
      regions.set(code, previous ? previous.map((a, index) => combine(a, series[index])) : series)
    }
  }
  return { all, regions }
}
