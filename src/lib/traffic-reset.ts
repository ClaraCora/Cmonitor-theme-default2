import type { Node } from "./api.ts"

type TrafficCycle = Pick<Node, "traffic_reset_day" | "traffic_reset_time" | "traffic_timezone" |
  "billing_timezone" | "valuation_at" | "month_start">

const DAY = 86_400_000
const formatters = new Map<string, Intl.DateTimeFormat>()

function merchantClock(node: TrafficCycle, now: Date): Date {
  // The Hub offset is for this very snapshot and also covers an unset merchant zone.
  const offset = /^([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(node.billing_timezone ?? "")
  if (offset && Number(offset[2]) < 24 && Number(offset[3]) < 60 && Number(offset[4] ?? 0) < 60) {
    const seconds = Number(offset[2]) * 3600 + Number(offset[3]) * 60 + Number(offset[4] ?? 0)
    return new Date(now.getTime() + (offset[1] === "-" ? -1 : 1) * seconds * 1000)
  }

  // Older Hubs may omit the offset. Fall back to the configured zone or browser clock.
  const zone = node.traffic_timezone
  if (zone) {
    try {
      let formatter = formatters.get(zone)
      if (!formatter) {
        formatter = new Intl.DateTimeFormat("en", {
          timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
          hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23",
        })
        formatters.set(zone, formatter)
      }
      const parts = Object.fromEntries(formatter.formatToParts(now).map(part => [part.type, Number(part.value)]))
      return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second))
    } catch {
      // An older browser may not know the merchant's zone.
    }
  }
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(),
    now.getHours(), now.getMinutes(), now.getSeconds()))
}

function resetBoundary(year: number, month: number, day: number): Date {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, last)))
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function nextTrafficReset(node: TrafficCycle, nowMs = Date.now()): { date: string; days: number } | null {
  const day = node.traffic_reset_day
  if (!Number.isInteger(day) || day < 1 || day > 31) return null

  const now = new Date(node.valuation_at == null ? nowMs : node.valuation_at * 1000)
  if (!Number.isFinite(now.getTime())) return null
  const local = merchantClock(node, now)
  const year = local.getUTCFullYear(), month = local.getUTCMonth()
  const today = Date.UTC(year, month, local.getUTCDate())
  const thisMonth = resetBoundary(year, month, day)
  const clock = local.toISOString().slice(11, 19)
  const configuredClock = node.traffic_reset_time ?? ""
  const resetClock = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(configuredClock)
    ? configuredClock : "00:00:00"

  // On the boundary date trust the Hub's current period. This covers gaps and
  // repeated hours in the merchant zone without a second implementation of DST.
  const started = today > thisMonth.getTime() || (today === thisMonth.getTime() && (
    node.month_start === isoDate(thisMonth) ||
    (node.month_start !== isoDate(resetBoundary(year, month - 1, day)) && clock >= resetClock)
  ))
  const next = started ? resetBoundary(year, month + 1, day) : thisMonth
  return { date: isoDate(next), days: (next.getTime() - today) / DAY }
}
