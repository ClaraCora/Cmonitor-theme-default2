/// <reference types="node" />
import assert from "node:assert/strict"
import { readWeeklyTraffic } from "./weekly-traffic.ts"

const days = ["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]
const empty = { expected_nodes: 2, observed_nodes: 0, rx: null, tx: null, top_nodes: [] }
const node = { id: 3, name: "VPS", rx: 1024, tx: 0 }
const zero = { expected_nodes: 2, observed_nodes: 2, rx: 0, tx: 0, top_nodes: [] }
const partial = { expected_nodes: 2, observed_nodes: 1, rx: 1024, tx: 0, top_nodes: [node] }
const all = [empty, zero, partial, empty, empty, empty, empty]

const { all: week } = readWeeklyTraffic({ days, all })
assert.deepEqual([week[0].rx, week[1].rx, week[2].rx], [null, 0, 1024])
assert.deepEqual([week[2].observed, week[2].expected, week[2].topNodes], [1, 2, [node]])
assert.throws(() => readWeeklyTraffic({ days, all: [zero, ...all] }))
assert.throws(() => readWeeklyTraffic({ days: [...days.slice(0, 6), "2026-12-03"], all }))
assert.throws(() => readWeeklyTraffic({ days, all: [{ ...empty, tx: 0 }, ...all.slice(1)] }))
assert.throws(() => readWeeklyTraffic({ days, all: [{ ...partial, observed_nodes: 3 }, ...all.slice(1)] }))
console.log("weekly traffic preserves missing and zero records, partial coverage, dates and daily rankings")

const regional = readWeeklyTraffic({ days, all, regions: {
  HK: all,
  JP: [...all.slice(0, 2), { ...partial, rx: 20, top_nodes: [{ ...node, id: 4, rx: 20 }] }, ...all.slice(3)],
  " jp ": all,
  "": [zero, ...all.slice(1)],
} })
assert.equal(regional.regions.get("HK")?.[2].rx, 1024)
assert.deepEqual(regional.regions.get("JP")?.[2], {
  date: days[2], rx: 1044, tx: 0, observed: 2, expected: 4, topNodes: [node, { ...node, id: 4, rx: 20 }],
})
assert.equal(regional.regions.get("")?.[0].rx, 0, "unknown region and all nodes are distinct")
assert.equal(regional.all[0].rx, null)
assert.equal(regional.regions.has("US"), false)
