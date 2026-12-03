import { useEffect, useMemo, useState } from "react"
import { decodeFrame, nextSnapshot, type Snapshot } from "./live.ts"
import { parseTags, presetHistoryKey } from "./tags.ts"

export type Metrics = {
  uptime: number
  cpu: number
  load: [number, number, number]
  mem_total: number
  mem_used: number
  swap_total: number
  swap_used: number
  disk_total: number
  disk_used: number
  net_rx: number
  net_tx: number
  total_rx: number
  total_tx: number
  month_rx: number
  month_tx: number
  tcp: number
  udp: number
  procs: number
}

export type LivePing = {
  id: number
  name: string
  /** Negative means timeout; null means this Hub session has not received a result yet. */
  latency: number | null
  status?: "pending" | "ok" | "failed" | "stale"
  interval_sec?: number
  last_latency?: number | null
  reason?: "dns_timeout" | "dns_error" | "tcp_timeout" | null
  updated_at: number | null
  /** Up to 20 recent readings; a negative value is a lost probe. */
  samples?: number[]
}

export type Node = {
  tags?: string
  traffic_incomplete?: boolean
  valuation_at?: number
  expires_at_epoch?: number | null
  permanent?: boolean
  pings?: LivePing[]
  id: number
  name: string
  sort: number
  public: boolean
  online: boolean
  /** ISO 3166-1 alpha-2, or empty when the hub could not locate the address. */
  country: string
  /** Set by the operator; empty is ungrouped. Absent from a hub predating groups. */
  group?: string
  /** Public one-line remark set by the operator (up to 100 chars). */
  public_remark?: string
  /** Provider site, returned only to authenticated viewers. */
  website?: string
  last_seen: number
  /** Seconds since `last_seen` on the hub's clock, null for a node never seen. Absent on older hubs. */
  last_seen_ago?: number | null
  metrics: Metrics | null
  os: string
  kernel: string
  arch: string
  virt: string
  cpu_name: string
  cpu_cores: number
  mem_total: number
  swap_total: number
  disk_total: number
  agent_version: string
  price: number
  currency: string
  billing_cycle: string
  expires_at: string | null
  /**
   * Days until `expires_at` on the hub's calendar, negative once past, null
   * without a date. Absent on older hubs.
   */
  expires_in?: number | null
  traffic_base?: 1000 | 1024
  traffic_limit: number
  traffic_mode: string
  traffic_reset_day: number
  traffic_reset_time?: string
  traffic_timezone?: string
  /** UTC offset of the merchant calendar at `valuation_at` (Hub local if unset). */
  billing_timezone?: string
  total_rx: number
  total_tx: number
  month_rx: number
  month_tx: number
  /** This period's usage as the plan meters it (`traffic_mode`). Absent on older hubs. */
  month_used?: number
  month_start: string
  day_rx: number
  day_tx: number
  /** Panel / admin session only. */
  hostname?: string
  ip?: string
  ipv4?: string
  ipv6?: string
  remark?: string
}

/** Every group in use, in the order of the first node carrying it: the operator's node order decides the tab order. */
export function groupsOf(nodes: Pick<Node, "group">[]): string[] {
  return [...new Set(nodes.map((n) => n.group ?? "").filter(Boolean))]
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function failure(res: Response): Promise<ApiError> {
  const text = res.headers.get("content-type")?.startsWith("text/plain") ? (await res.text()).trim() : ""
  return new ApiError(
    res.status,
    text || (res.status >= 500 ? `服务暂时无法访问（HTTP ${res.status}），稍后再试` : `请求被拦截（HTTP ${res.status}），稍后再试`),
  )
}

const TIMEOUT = 20_000
const RETRIES = 1

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const deadline = AbortSignal.timeout(TIMEOUT)
      const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline
      const res = await fetch(`/api${path}`, { ...init, signal })
      if (!res.ok) throw await failure(res)
      if (res.status === 204) return undefined as T
      return await res.json().catch((e) => {
        throw e instanceof SyntaxError ? new ApiError(res.status, "收到的不是状态数据，稍后再试") : e
      })
    } catch (e) {
      if (init.signal?.aborted) throw init.signal.reason
      if (e instanceof ApiError) throw e
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")
      if (!timedOut || attempt === RETRIES || (init.method && init.method !== "GET")) {
        throw new ApiError(0, "网络连接失败，稍后再试")
      }
    }
  }
}

const KEEP = 60
export const speedHistory = new Map<string | null, { rx: number; tx: number }[]>()
export const nodeSpeedHistory = new Map<number, { rx: number; tx: number; cpu: number }[]>()

/** Sum the existing per-node samples for the current intersection of region and tag/group. */
export function selectedSpeedHistory(nodes: Pick<Node, "id">[]): { rx: number; tx: number }[] {
  const series = nodes.map(node => nodeSpeedHistory.get(node.id) ?? [])
  const length = series.reduce((longest, samples) => Math.max(longest, samples.length), 0)
  const totals = Array.from({ length }, () => ({ rx: 0, tx: 0 }))
  for (const samples of series) {
    // New nodes have shorter histories; their newest sample belongs to the same Hub frame.
    const start = length - samples.length
    samples.forEach((sample, i) => {
      totals[start + i].rx += sample.rx
      totals[start + i].tx += sample.tx
    })
  }
  return totals
}

let historyPresets = new Set<string>()

export function setHistoryPresets(presets: string[]) {
  historyPresets = new Set([...new Set(presets)].slice(0, 12))
}

export function sample(nodes: Node[]) {
  const totals = new Map<string | null, { rx: number; tx: number }>()
  const seenIds = new Set<number>()

  for (const n of nodes) {
    seenIds.add(n.id)
    const nodeSeries = nodeSpeedHistory.get(n.id) ?? []
    nodeSeries.push({
      rx: n.online && n.metrics ? n.metrics.net_rx : 0,
      tx: n.online && n.metrics ? n.metrics.net_tx : 0,
      cpu: n.online && n.metrics ? n.metrics.cpu : 0,
    })
    if (nodeSeries.length > 30) nodeSeries.shift()
    nodeSpeedHistory.set(n.id, nodeSeries)

    const keys = new Set<string | null>([null, n.group ?? ""])
    if (historyPresets.size) {
      for (const { text } of parseTags(n.tags)) {
        if (historyPresets.has(text)) keys.add(presetHistoryKey(text))
      }
    }
    for (const key of keys) {
      const total = totals.get(key) ?? { rx: 0, tx: 0 }
      if (n.online && n.metrics) {
        total.rx += n.metrics.net_rx
        total.tx += n.metrics.net_tx
      }
      totals.set(key, total)
    }
  }

  for (const id of nodeSpeedHistory.keys()) if (!seenIds.has(id)) nodeSpeedHistory.delete(id)
  for (const key of speedHistory.keys()) if (!totals.has(key)) speedHistory.delete(key)

  for (const [key, total] of totals) {
    const series = speedHistory.get(key) ?? []
    series.push(total)
    if (series.length > KEEP) series.shift()
    speedHistory.set(key, series)
  }
}

/** A malformed report must not remove every other node from the page. */
export function safeNodes(nodes: Node[]): Node[] {
  const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0
  const fields = ["uptime", "cpu", "mem_total", "mem_used", "swap_total", "swap_used", "disk_total", "disk_used",
    "net_rx", "net_tx", "total_rx", "total_tx", "month_rx", "month_tx", "tcp", "udp", "procs"] as const
  return nodes.map((node) => {
    const m = node.metrics
    return !m || (fields.every((key) => number(m[key])) && Array.isArray(m.load) && m.load.length === 3 && m.load.every(number))
      ? node : { ...node, metrics: null }
  })
}

export function useNodes() {
  const [nodes, setNodes] = useState<Node[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Set when the hub answers 401: the status page has been closed to anonymous
  // callers since this tab loaded. The hub also ends the stream, so this surfaces
  // on the fallback fetch the reconnect starts; a close allows a client to
  // re-query its state but cannot compel it.
  const [closed, setClosed] = useState(false)

  useEffect(() => {
    let socket: WebSocket | null = null
    let request: AbortController | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let timer: ReturnType<typeof setInterval> | undefined
    let lastFrame = 0
    let lastPoll = 0
    let streaming = false
    let running = false
    const receive = (list: Node[]) => {
      const safe = safeNodes(list.filter((n) => n.public !== false))
      sample(safe)
      setNodes(safe)
      setError(null)
      setClosed(false)
    }
    const poll = () => {
      if (!running || streaming || request) return
      lastPoll = Date.now()
      const current = new AbortController()
      request = current
      api<{ nodes: Node[] }>("/nodes?view=public", { signal: current.signal })
        .then((d) => {
          if (request !== current || !Array.isArray(d.nodes)) return
          receive(d.nodes)
        })
        .catch((e: Error) => {
          if (request !== current) return
          setError(e.message || "无法获取最新状态")
          if (e instanceof ApiError && e.status === 401) {
            setClosed(true)
            setNodes(null)
          }
        })
        .finally(() => { if (request === current) request = null })
    }
    const abortPoll = () => {
      request?.abort()
      request = null
    }
    const disconnect = () => {
      const old = socket
      socket = null
      streaming = false
      old?.close()
    }
    const recover = () => {
      // Mark the last readings as stale until the fallback or a fresh stream confirms them.
      if (streaming) setError("实时数据中断，正在重新连接")
      disconnect()
      poll()
      clearTimeout(retry)
      retry = setTimeout(connect, 5000)
    }
    function connect() {
      if (!running || socket) return
      const scheme = location.protocol === "https:" ? "wss" : "ws"
      const query = "view=public&format=delta-v1" + (typeof DecompressionStream === "function" ? "&gzip=1" : "")
      try { socket = new WebSocket(`${scheme}://${location.host}/api/ws?${query}`) } catch { recover(); return }
      const current = socket
      current.binaryType = "arraybuffer"
      lastFrame = Date.now()
      lastPoll = lastFrame
      let base: Snapshot | null = null
      let pending = Promise.resolve()
      current.onmessage = (event) => {
        // Binary frames decompress asynchronously. Keep wire order and discard
        // queued work from a socket that was hidden, timed out or superseded.
        pending = pending.then(async () => {
          if (socket !== current) return
          const frame = await decodeFrame(event.data)
          if (socket !== current) return
          base = nextSnapshot(base, frame)
          lastFrame = Date.now()
          streaming = true
          abortPoll()
          receive(base.nodes)
        }).catch(() => { if (socket === current) recover() })
      }
      current.onclose = current.onerror = () => { if (socket === current) recover() }
    }
    const stop = () => {
      running = false
      clearTimeout(retry)
      clearInterval(timer)
      abortPoll()
      disconnect()
    }
    const start = () => {
      if (running || document.hidden) return
      running = true
      speedHistory.clear()
      nodeSpeedHistory.clear()
      connect()
      timer = setInterval(() => {
        if (socket && Date.now() - lastFrame >= 10_000) recover()
        else if (!streaming && Date.now() - lastPoll >= 5000) poll()
      }, 1000)
    }
    const visibility = () => { if (document.hidden) stop(); else start() }
    document.addEventListener("visibilitychange", visibility)
    start()
    return () => { document.removeEventListener("visibilitychange", visibility); stop() }
  }, [])

  return { nodes, error, closed }
}

export type PingHealth = "excellent" | "good" | "jitter" | "critical"

export type ProbeIssue = "dns_error" | "dns_timeout" | "tcp_timeout" | "failed" | "stale" | "pending"

export type PingProbeSummary = {
  issue?: ProbeIssue
  id: number
  name: string
  values: (number | null)[]
  latest: number | null
  latestTimedOut: boolean
  median: number | null
  min: number | null
  max: number | null
  jitter: number
  loss: number
  health: PingHealth
}

export type NodePingSummary = {
  probes: PingProbeSummary[]
  medianMs: number | null
  bestMs: number | null
  worstMs: number | null
  maxLoss: number
  avgLoss: number
  jitterMs: number
  health: PingHealth | "empty"
  error?: boolean
  issue?: ProbeIssue
}

function cleanDespike(values: (number | null)[], window = 5, sigmas = 3): (number | null)[] {
  const half = window >> 1
  return values.map((v, i) => {
    if (v === null) return null
    const near = values.slice(Math.max(0, i - half), i + half + 1).filter((n): n is number => n !== null)
    if (near.length < 3) return v
    const sorted = [...near].sort((a, b) => a - b)
    const mid = sorted[sorted.length >> 1]
    const devs = sorted.map((n) => Math.abs(n - mid)).sort((a, b) => a - b)
    const mad = Math.max(devs[devs.length >> 1], 1)
    return Math.abs(v - mid) > sigmas * 1.4826 * mad ? Math.round(mid) : v
  })
}

export function classifyProbeHealth(median: number | null, loss: number, jitter: number): PingHealth {
  if (median === null || loss >= 10 || median >= 260) return "critical"
  if (loss >= 1 || median >= 150 || jitter >= 55) return "jitter"
  if (median >= 75 || loss > 0) return "good"
  return "excellent"
}

/**
 * Defensively parses and summarizes `/api/nodes/{id}/metrics?series=ping` payloads.
 * Isolates malformed points, preserves operator probe ordering, and classifies health & loss.
 */
export function summarizePing(raw: unknown): NodePingSummary {
  if (!raw || typeof raw !== "object") {
    return {
      probes: [],
      medianMs: null,
      bestMs: null,
      worstMs: null,
      maxLoss: 0,
      avgLoss: 0,
      jitterMs: 0,
      health: "empty",
    }
  }

  const payload = raw as {
    ping?: unknown
    probes?: unknown
    loss?: unknown
  }

  const rawPing = Array.isArray(payload.ping) ? payload.ping : []
  const rawProbes =
    payload.probes && typeof payload.probes === "object" && !Array.isArray(payload.probes)
      ? (payload.probes as Record<string, unknown>)
      : {}
  const hasLossMap =
    payload.loss !== undefined &&
    payload.loss !== null &&
    typeof payload.loss === "object" &&
    !Array.isArray(payload.loss)
  const rawLoss = hasLossMap ? (payload.loss as Record<string, unknown>) : null

  type ValidRow = { task_id: number; ts: number; latency: number | null }
  const validRows: ValidRow[] = []

  for (const item of rawPing) {
    if (!item || typeof item !== "object") continue
    const r = item as Record<string, unknown>
    if (typeof r.task_id !== "number" || !Number.isFinite(r.task_id)) continue
    if (typeof r.ts !== "number" || !Number.isFinite(r.ts)) continue
    const lat =
      typeof r.latency === "number" && Number.isFinite(r.latency) && r.latency >= 0 && r.latency <= 60_000
        ? Math.round(r.latency)
        : null
    validRows.push({ task_id: r.task_id, ts: r.ts, latency: lat })
  }

  // Keep operator's probe order (order of first appearance in ping array)
  const taskIds = [...new Set(validRows.map((r) => r.task_id))]
  const probes: PingProbeSummary[] = []

  for (const id of taskIds) {
    const rows = validRows.filter((r) => r.task_id === id).sort((a, b) => a.ts - b.ts)
    if (rows.length === 0) continue

    const rawValues = rows.slice(-40).map((r) => r.latency)
    const values = cleanDespike(rawValues)
    const answered = values.filter((v): v is number => v !== null)
    const sorted = [...answered].sort((a, b) => a - b)

    const median =
      sorted.length > 0
        ? sorted.length % 2 === 1
          ? sorted[sorted.length >> 1]
          : Math.round((sorted[(sorted.length >> 1) - 1] + sorted[sorted.length >> 1]) / 2)
        : null
    const min = sorted.length > 0 ? sorted[0] : null
    const max = sorted.length > 0 ? sorted[sorted.length - 1] : null
    const p15 = sorted.length >= 4 ? sorted[Math.floor(sorted.length * 0.15)] : min ?? 0
    const p85 = sorted.length >= 4 ? sorted[Math.floor(sorted.length * 0.85)] : max ?? 0
    const jitter = sorted.length >= 2 ? Math.max(0, Math.round(p85 - p15)) : 0

    let latest: number | null = null
    for (let i = values.length - 1; i >= 0; i--) {
      if (values[i] !== null) {
        latest = values[i]
        break
      }
    }
    const latestTimedOut = rawValues.length > 0 && rawValues[rawValues.length - 1] === null

    let loss = 0
    if (rawLoss) {
      const v = rawLoss[String(id)]
      loss = typeof v === "number" && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0
    } else {
      const nullCount = rows.filter((r) => r.latency === null).length
      loss = rows.length > 0 ? (nullCount / rows.length) * 100 : 0
    }

    const rawName = rawProbes[String(id)]
    const name =
      typeof rawName === "string" && rawName.trim().length > 0 ? rawName.trim() : `#${id}`

    probes.push({
      id,
      name,
      values,
      latest,
      latestTimedOut,
      median,
      min,
      max,
      jitter,
      loss: Number(loss.toFixed(1)),
      health: classifyProbeHealth(median, loss, jitter),
    })
  }

  if (probes.length === 0) {
    return {
      probes: [],
      medianMs: null,
      bestMs: null,
      worstMs: null,
      maxLoss: 0,
      avgLoss: 0,
      jitterMs: 0,
      health: "empty",
    }
  }

  const validMedians = probes.map((p) => p.median).filter((v): v is number => v !== null).sort((a, b) => a - b)
  const medianMs =
    validMedians.length > 0
      ? validMedians.length % 2 === 1
        ? validMedians[validMedians.length >> 1]
        : Math.round((validMedians[(validMedians.length >> 1) - 1] + validMedians[validMedians.length >> 1]) / 2)
      : null
  const bestMs = validMedians.length > 0 ? validMedians[0] : null
  const worstMs = validMedians.length > 0 ? validMedians[validMedians.length - 1] : null
  const maxLoss = Number(Math.max(...probes.map((p) => p.loss)).toFixed(1))
  const avgLoss = Number(
    (probes.reduce((acc, p) => acc + p.loss, 0) / probes.length).toFixed(1),
  )
  const jitterMs = Math.max(...probes.map((p) => p.jitter))

  const health: PingHealth =
    probes.some((p) => p.health === "critical") || medianMs === null
      ? "critical"
      : probes.some((p) => p.health === "jitter")
        ? "jitter"
        : probes.some((p) => p.health === "good")
          ? "good"
          : "excellent"

  return {
    probes,
    medianMs,
    bestMs,
    worstMs,
    maxLoss,
    avgLoss,
    jitterMs,
    health,
  }
}

// Cmonitor includes the recent samples in its public stream. Reuse the same
// probe summary on metric-only deltas, which leave the pings array untouched.
const liveSummaries = new WeakMap<LivePing[], NodePingSummary>()

export function summarizeLivePings(pings: LivePing[]): NodePingSummary {
  const existing = liveSummaries.get(pings)
  if (existing) return existing
  const probes: Record<string, string> = {}
  const rows: { task_id: number; ts: number; latency: number | null }[] = []
  const loss: Record<string, number> = {}
  const issues = new Map<number, ProbeIssue>()
  const lastSuccess = new Map<number, number>()
  for (const p of pings) {
    if (!Number.isSafeInteger(p.id)) continue
    probes[p.id] = p.name
    const values = p.samples?.length ? p.samples : p.latency == null ? [] : [p.latency]
    const last = p.latency ?? values.at(-1)
    const failed = p.status === "failed" || (!p.status && last != null && last < 0)
    if (p.status === "stale" || p.status === "pending") issues.set(p.id, p.status)
    else if (failed) issues.set(p.id, p.reason ?? (last === -3 ? "dns_error" : last === -2 ? "dns_timeout" : last === -1 ? "tcp_timeout" : "failed"))

    let attempts = 0, timeouts = 0
    values.forEach((latency, ts) => {
      if (!Number.isFinite(latency)) return
      if (latency >= -1 && latency <= 60_000) {
        attempts++
        if (latency === -1) timeouts++
        else if (latency >= 0) lastSuccess.set(p.id, latency)
      }
      // DNS failures leave gaps in the chart, but never count as TCP packet loss.
      rows.push({task_id: p.id, ts, latency})
    })
    if (!values.length && issues.has(p.id)) rows.push({task_id: p.id, ts: 0, latency: null})
    loss[p.id] = attempts ? timeouts / attempts * 100 : 0
  }
  const summary = summarizePing({ probes, ping: rows, loss })
  const priority: ProbeIssue[] = ["dns_error", "dns_timeout", "tcp_timeout", "failed", "stale", "pending"]
  for (const p of summary.probes) {
    p.issue = issues.get(p.id)
    if (p.issue) {
      p.latest = lastSuccess.get(p.id) ?? null
      if (p.issue !== "stale" && p.issue !== "pending") p.health = "critical"
    }
  }
  const failure = priority.slice(0, 4).find(issue => summary.probes.some(p => p.issue === issue))
  if (failure) {
    summary.issue = failure
    summary.health = "critical"
  } else if (summary.probes.length && summary.probes.every(p => p.issue === "stale" || p.issue === "pending")) {
    summary.issue = summary.probes.some(p => p.issue === "stale") ? "stale" : "pending"
  } else if (summary.probes.some(p => p.issue)) {
    const active = summary.probes.filter(p => !p.issue)
    summary.health = active.some(p => p.health === "critical") ? "critical"
      : active.some(p => p.health === "jitter") ? "jitter" : active.some(p => p.health === "good") ? "good" : "excellent"
  }
  liveSummaries.set(pings, summary)
  return summary
}

/**
 * Periodically fetches and caches lightweight 1-hour ping trend summaries (`series=ping`)
 * for deployed nodes when `enabled` is true.
 */
export function usePingSummaries(nodes: Node[] | null, enabled: boolean): Map<number, NodePingSummary> {
  const [summaries, setSummaries] = useState<Map<number, NodePingSummary>>(() => new Map())

  const nodeKey = nodes
    ? nodes
        .filter((n) => !Array.isArray(n.pings) && (n.cpu_cores > 0 || n.mem_total > 0))
        .map((n) => n.id)
        .join(",")
    : ""

  useEffect(() => {
    if (!enabled || !nodeKey) return

    let active = true
    const ids = nodeKey.split(",").map(Number).filter(Boolean)

    let busy = false
    const controller = new AbortController()
    const pingSummaryCache = new Map<number, NodePingSummary>()
    const fetchAll = async () => {
      if (busy || document.hidden) return
      busy = true
      const queue = [...ids]
      const concurrency = Math.min(4, queue.length)
      const workers = Array.from({ length: concurrency }, async () => {
        while (active && queue.length > 0) {
          const id = queue.shift()
          if (!id) break
          try {
            const raw = await api<unknown>(`/nodes/${id}/metrics?hours=1&points=60&series=ping`, { signal: controller.signal })
            if (!active) return
            const summary = summarizePing(raw)
            pingSummaryCache.set(id, summary)
          } catch {
            if (!active) return
            const prev = pingSummaryCache.get(id)
            if (!prev) {
              pingSummaryCache.set(id, {
                probes: [],
                medianMs: null,
                bestMs: null,
                worstMs: null,
                maxLoss: 0,
                avgLoss: 0,
                jitterMs: 0,
                health: "empty",
                error: true,
              })
            }
          }
        }
      })
      await Promise.all(workers)
      busy = false
      if (active) {
        setSummaries(new Map(pingSummaryCache))
      }
    }

    fetchAll()
    const timer = setInterval(() => {
      if (!document.hidden) fetchAll()
    }, 60_000)

    const onVisible = () => {
      if (!document.hidden) fetchAll()
    }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      active = false
      controller.abort()
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [enabled, nodeKey])

  return useMemo(() => {
    const result = new Map<number, NodePingSummary>()
    if (enabled) for (const n of nodes ?? []) {
      const summary = Array.isArray(n.pings) ? summarizeLivePings(n.pings) : summaries.get(n.id)
      if (summary) result.set(n.id, summary)
    }
    return result
  }, [enabled, nodes, summaries])
}

