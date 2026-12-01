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

// Only the all-public-nodes series is used here. Hub groups are independent
// of regions, and a day's top ten cannot reconstruct an arbitrary group total.
export function readWeeklyTraffic(value: unknown): TrafficDay[] {
  if (!isRecord(value) || !Array.isArray(value.days) || !Array.isArray(value.all) ||
    value.days.length !== 7 || value.all.length !== 7) throw new Error("Invalid weekly traffic")
  const buckets = value.all
  let previous = 0
  return value.days.map((date: unknown, i: number) => {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid day")
    const timestamp = Date.parse(date)
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date ||
      (i > 0 && timestamp - previous !== 86_400_000)) throw new Error("Invalid weekly interval")
    previous = timestamp
    const bucket: unknown = buckets[i]
    if (!isRecord(bucket)) throw new Error("Invalid traffic bucket")
    const { rx, tx, observed_nodes: observed, expected_nodes: expected, top_nodes: top } = bucket
    if (!isCount(observed) || !isCount(expected) || observed > expected ||
      (observed ? !isCount(rx) || !isCount(tx) : rx !== null || tx !== null))
      throw new Error("Invalid traffic counters")
    const topNodes = Array.isArray(top) && top.every(isRankedNode) ? top.slice(0, 10) : undefined
    return { date, rx: isCount(rx) ? rx : null, tx: isCount(tx) ? tx : null, observed, expected, topNodes }
  })
}
