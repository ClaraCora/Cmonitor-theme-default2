/// <reference types="node" />
import assert from "node:assert/strict"
import { rankDailyTraffic, trafficTotal } from "./trafficRanking.ts"

const node = (id: number, day_rx: number, day_tx: number, sort = 0) =>
  ({ id, name: `VPS ${id}`, public: true, sort, day_rx, day_tx })

const nodes = [
  node(6, 0, 0), node(3, 1024, 0, 1), node(1, 0, 1024, 1), node(9, 1024, 0),
  node(4, 512, 513), { ...node(2, 9999, 9999), public: false },
  node(5, -1, 11), node(7, Infinity, 1),
]
const ranked = rankDailyTraffic(nodes)
assert.deepEqual(ranked.map(n => n.id), [4, 9, 1, 3, 6, 5, 7])
assert.deepEqual(ranked.map(trafficTotal), [1025, 1024, 1024, 1024, 0, null, null])
assert.deepEqual(rankDailyTraffic(nodes.filter(n => !n.public)), [])
console.log("daily ranking uses combined Hub counters, respects visibility, and distinguishes missing counters from zero")
