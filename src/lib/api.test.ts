/// <reference types="node" />
import assert from "node:assert/strict"
import { api, groupsOf, safeNodes, sample, selectedSpeedHistory, speedHistory, summarizePing, summarizeLivePings, setHistoryPresets, type Node } from "./api.ts"

const node = { id: 1, metrics: { uptime: 100, cpu: 1, load: [0.1, 0.2, 0.3],
  mem_total: 1024, mem_used: 512, swap_total: 0, swap_used: 0, disk_total: 2048, disk_used: 1024,
  net_rx: 10, net_tx: 20, total_rx: 100, total_tx: 200, month_rx: 50, month_tx: 100,
  tcp: 3, udp: 4, procs: 20 } } as Node
assert.equal(safeNodes([node])[0], node)
for (const patch of [{ load: null }, { load: [1, "bad", 3] }, { cpu: "bad" }, { net_rx: Infinity }]) {
  const bad = { ...node, metrics: { ...node.metrics, ...patch } } as unknown as Node
  const result = safeNodes([bad, node])
  assert.equal(result[0].metrics, null)
  assert.equal(result[1], node)
}
console.log("invalid live reports are isolated")

assert.deepEqual(groupsOf([{ group: "东京" }, { group: "" }, {}, { group: "香港" }, { group: "东京" }]), ["东京", "香港"])
console.log("groups follow the node order")

const live = (group: string, rx: number) => ({ ...node, group, online: true, metrics: { ...node.metrics!, net_rx: rx, net_tx: 0 } }) as Node
sample([live("东京", 5), live("", 7), { ...live("东京", 9), online: false }])
assert.deepEqual([speedHistory.get(null)?.at(-1)?.rx, speedHistory.get("东京")?.at(-1)?.rx, speedHistory.get("")?.at(-1)?.rx], [12, 5, 7])
sample([live("", 1)])
assert.equal(speedHistory.has("东京"), false)
sample([live("*", 5), live("", 7)])
assert.deepEqual([speedHistory.get(null)?.at(-1)?.rx, speedHistory.get("*")?.at(-1)?.rx], [12, 5])
console.log("throughput is kept per group")

{
  let calls = 0
  const timeout = () => new DOMException("signal timed out", "TimeoutError")
  globalThis.fetch = async () => {
    if (++calls < 2) throw timeout()
    return { ok: true, status: 200, json: async () => ({ nodes: [] }) } as unknown as Response
  }
  assert.deepEqual(await api("/nodes"), { nodes: [] })
  assert.equal(calls, 2)
  globalThis.fetch = async () => {
    throw timeout()
  }
  await assert.rejects(api("/nodes"), { status: 0, message: "网络连接失败，稍后再试" })
  globalThis.fetch = async () =>
    ({ ok: false, status: 503, headers: new Headers({ "content-type": "text/plain" }), text: async () => { throw new DOMException("aborted", "AbortError") } }) as unknown as Response
  await assert.rejects(api("/nodes"), { status: 0 })
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => JSON.parse("<html>") }) as unknown as Response
  await assert.rejects(api("/nodes"), { status: 200, message: "收到的不是状态数据，稍后再试" })
  const cancelled = new AbortController()
  cancelled.abort()
  let abortedCalls = 0
  globalThis.fetch = async (_, init) => { abortedCalls++; throw init?.signal?.reason }
  await assert.rejects(api("/nodes", {signal: cancelled.signal}), { name: "AbortError" })
  assert.ok(abortedCalls <= 1)
  console.log("timeouts are retried and read as network failures")
}

// Ping summary & anomaly compatibility tests
{
  assert.equal(summarizePing(null).health, "empty")
  assert.equal(summarizePing({ ping: "not-an-array" }).health, "empty")

  const healthy = summarizePing({
    ping: [
      { task_id: 3, ts: 200, latency: 34 },
      { task_id: 3, ts: 100, latency: 32 },
      { task_id: 3, ts: 300, latency: 880 }, // extreme spike despiked
      { task_id: 3, ts: 400, latency: 33 },
      { task_id: 3, ts: 500, latency: 35 },
      { task_id: 1, ts: 100, latency: 48 },
      { task_id: 1, ts: 200, latency: 50 },
      { task_id: "invalid", ts: 300, latency: 20 },
    ],
    probes: { 1: "电信 CN2", 3: "移动 CMI" },
    loss: {},
  })
  assert.deepEqual(
    healthy.probes.map((p) => p.id),
    [3, 1],
  )
  assert.equal(healthy.probes[0].name, "移动 CMI")
  assert.equal(healthy.probes[0].health, "excellent")
  assert.equal(healthy.health, "excellent")

  const degraded = summarizePing({
    ping: [
      { task_id: 1, ts: 100, latency: 42 },
      { task_id: 2, ts: 100, latency: null },
      { task_id: 2, ts: 200, latency: -15 },
      { task_id: 2, ts: 300, latency: Infinity },
    ],
    probes: { 1: "电信", 2: "联通" },
    loss: { 1: 0, 2: 18.5 },
  })
  assert.equal(degraded.probes[1].median, null)
  assert.equal(degraded.probes[1].latestTimedOut, true)
  assert.equal(degraded.probes[1].health, "critical")
  assert.equal(degraded.maxLoss, 18.5)
  assert.equal(degraded.health, "critical")
  console.log("ping summaries preserve probe order, despike outliers, and isolate anomalies")
}



const { nextSnapshot, decodeFrame } = await import("./live.ts")
const { gzipSync } = await import("node:zlib")
const ping = {id: 8, name: "ISP", updated_at: 2, latency: 21, status: "ok" as const, samples: [19, 20, 21]}
const probeNode = { ...node, pings: [ping], day_rx: 1, day_tx: 2 }
const full = nextSnapshot(null, {nodes: [probeNode], seq: 10})
const patch = {base: 10, seq: 11, at: 42, patch: [{id: node.id, set: {day_rx: 29}, metrics: {net_rx: 3}, pings: [[8, {samples: [20, 21, -1]}]]}]}
const wire = JSON.stringify(patch)
const compressed = new Uint8Array(gzipSync(wire)).buffer
const updated = nextSnapshot(full, await decodeFrame(compressed))
assert.deepEqual(updated, nextSnapshot(full, await decodeFrame(wire)))
assert.equal(updated.nodes[0].day_rx, 29)
assert.equal(updated.nodes[0].day_tx, 2)
const summary = summarizeLivePings(updated.nodes[0].pings!)
assert.equal(summary.probes[0].name, "ISP")
assert.equal(summary.probes[0].latestTimedOut, true)
assert.equal(summary.maxLoss, 33.3)
assert.deepEqual(probeNode.pings[0].samples, [19, 20, 21])
assert.equal(summarizeLivePings([{...ping, latency: null, status: "pending", samples: []}]).issue, "pending")
assert.equal(summarizeLivePings([{...ping, status: "stale"}]).issue, "stale")
for (const [code, reason] of [[-3, "dns_error"], [-2, "dns_timeout"], [-1, "tcp_timeout"]] as const) {
  const broken = summarizeLivePings([{...ping, status: "failed", reason, latency: code, samples: [20, 20, code]}])
  assert.equal(broken.health, "critical")
  assert.equal(broken.issue, reason)
  assert.equal(broken.probes[0].latest, 20)
  assert.deepEqual(broken.probes[0].values, [20, 20, null])
  assert.equal(broken.maxLoss, code === -1 ? 33.3 : 0)
}
assert.equal(summarizeLivePings([{...ping, status: "failed", latency: -3, samples: [-3]}]).probes[0].latest, null)
assert.equal(summarizeLivePings([{...ping, status: "ok", latency: 15, samples: [-3, 15]}]).health, "excellent")
assert.throws(() => nextSnapshot(updated, {base: 5, seq: 12, at: 50}))
assert.equal(nextSnapshot(null, { nodes: [node] }).seq, null)
const { presetHistoryKey } = await import("./tags.ts")
setHistoryPresets(["CC", "游走"])
sample([{ ...live("", 13), tags: "CC;游走" }, { ...live("", 2), tags: "CC<blue>" }])
assert.equal(speedHistory.get(presetHistoryKey("CC"))?.at(-1)?.rx, 15)
assert.equal(speedHistory.get(presetHistoryKey("游走"))?.at(-1)?.rx, 13)
assert.equal(speedHistory.get(null)?.at(-1)?.rx, 15)
console.log("public live frames, probe samples and tagged histories passed")

const jp = { ...live("亚洲", 4), id: 81 }
const hk = { ...live("亚洲", 12), id: 82 }
sample([jp, hk])
sample([jp, hk, { ...live("亚洲", 3), id: 83 }])
assert.deepEqual(selectedSpeedHistory([jp, { id: 83 }]).map(s => s.rx), [4, 7])
assert.deepEqual(selectedSpeedHistory([]), [])
