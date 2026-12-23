import assert from "node:assert/strict"
import { fillPingGaps, groupPings, lossPeriods, periodLabel, pingStep, type PingRow } from "./ping-history.ts"

assert.equal(pingStep(6, undefined), 60)
assert.equal(pingStep(24, undefined), 60)
assert.equal(pingStep(168, undefined), 420)
assert.equal(pingStep(168, 600), 600)

const groups = groupPings({
  probes: { 1: "TCP", 2: "DNS" },
  ping: [
    { task_id: 1, ts: 120, latency: null, loss: 100 },
    { task_id: 1, ts: 60, latency: 26, loss: 20 },
    { task_id: 2, ts: 60, latency: -2 },
    { task_id: 2, ts: 120, latency: null },
    { task_id: 3, ts: 60, latency: Number.NaN },
  ],
  stats: { 2: { error_count: 2, loss_pct: null } },
})
assert.deepEqual(
  groups.get(1)?.map((p) => p.loss),
  [20, 100],
)
assert.deepEqual(groups.get(2), [])
assert(!groups.has(3))

const start = new Date(2026, 11, 22, 23, 59).getTime()
const step = 60_000
const rows: PingRow[] = [
  { ts: start, t1: 30, l1: 25, t2: null, l2: 100 },
  { ts: start + step, t1: null, l1: 100, t2: 15, l2: 0 },
  { ts: start + 3 * step, t1: null, l1: 100 },
  { ts: start + 4 * step, t1: 18, l1: 0, t2: 23, l2: 10 },
]
const full = fillPingGaps(new Map(rows.map((row) => [row.ts / 1000, row])), 60)
assert.equal(full.length, 5)
assert.deepEqual(full[2], { ts: start + 2 * step })
const periods = lossPeriods(full, [1, 2], step)
assert.equal(periods.length, 4)
assert.deepEqual(periods[0], { id: 2, start: start + 4 * step, end: start + 5 * step, peak: 10, allTimeout: false })
assert.equal(periods[1].allTimeout, true)
assert.deepEqual(periods[2], { id: 1, start, end: start + 2 * step, peak: 100, allTimeout: false })
assert.equal(periodLabel(periods[2].start, periods[2].end), "12/22 23:59–12/23 00:01")
assert.equal(periodLabel(periods[1].start, periods[1].end), "12/23 00:02–00:03")
assert.deepEqual(lossPeriods(full.slice(1, 4), [2], step), [])
assert.deepEqual(lossPeriods(full, [1], step), [periods[1], periods[2]])
assert.equal(lossPeriods(full.slice(1, 2), [1], step)[0].allTimeout, true)
console.log("Packet loss history: probe isolation, missing buckets, time windows and midnight rollover passed.")
