import type { Node } from "./api"

export type TrafficRankRow = { id: number; name: string; rx: number | null; tx: number | null }
type DailyNode = Pick<Node, "id" | "sort" | "name" | "public" | "day_rx" | "day_tx">

function counter(value: number): number | null {
  return Number.isFinite(value) && value >= 0 ? value : null
}

export function trafficTotal({ rx, tx }: TrafficRankRow): number | null {
  return rx === null || tx === null ? null : rx + tx
}

export function rankDailyTraffic(nodes: DailyNode[]): TrafficRankRow[] {
  return nodes
    .filter((node) => node.public)
    .map((node) => ({
      id: node.id, name: node.name, sort: node.sort,
      rx: counter(node.day_rx), tx: counter(node.day_tx),
    }))
    .sort((a, b) => (trafficTotal(b) ?? -1) - (trafficTotal(a) ?? -1) || a.sort - b.sort || a.id - b.id)
}
