import type { Node } from "./api.ts"
import { money, NAMED_CYCLES } from "./format.ts"
import { hasTag } from "./tags.ts"

type PricedNode = Pick<Node, "id" | "public" | "name" | "price" | "currency" | "billing_cycle" | "permanent">
type MonthlyPlan = { id: number; name: string; currency: string; monthly: number }

export function collectMonthlyPlans(nodes: PricedNode[]): MonthlyPlan[] {
  const plans: MonthlyPlan[] = []
  for (const node of nodes) {
    if (!node.public || node.permanent || !Number.isFinite(node.price) || node.price <= 0) continue
    const months = NAMED_CYCLES[node.billing_cycle]
    const currency = node.currency?.trim().toUpperCase()
    if (!Number.isFinite(months) || !currency || !/^[A-Z]{3}$/.test(currency)) continue
    plans.push({ id: node.id, name: node.name?.trim() || `VPS #${node.id}`, currency, monthly: node.price / months })
  }
  return plans
}

export const formatMonthlyCny = (amount: number) => money(amount, "CNY")

// Round each row as displayed before summing, including half cents such as 1.005.
const decimal = new Intl.NumberFormat("en-US", { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 })
const displayedCents = (amount: number) => Number(decimal.format(amount).replace(".", ""))

export function monthlyRanking(
  nodes: Pick<Node, "id" | "public" | "tags">[],
  plans: MonthlyPlan[],
  tag: string | null,
  rates: Record<string, number> = {},
) {
  const members = new Set(nodes.filter(node => node.public && (tag === null || hasTag(node.tags, tag))).map(node => node.id))
  const nodeCount = members.size
  const rows: { id: number; name: string; cny: number }[] = []
  let needsExchange = false
  let cents = 0
  for (const { id, name, currency, monthly } of plans) {
    if (!members.delete(id)) continue
    needsExchange ||= currency !== "CNY"
    const rate = currency === "CNY" ? 1 : rates[currency]
    if (!Number.isFinite(rate) || rate <= 0) continue
    const cny = monthly * rate
    if (!Number.isFinite(cny) || cny <= 0) continue
    const rowCents = displayedCents(cny)
    if (!Number.isSafeInteger(rowCents)) continue
    rows.push({ id, name, cny })
    cents += rowCents
  }
  rows.sort((a, b) => b.cny - a.cny)
  const knownTotal = (rows.length > 0 || nodeCount === 0) && Number.isSafeInteger(cents) && displayedCents(cents / 100) === cents
  return { rows, total: knownTotal ? cents / 100 : null, omitted: nodeCount - rows.length, nodeCount, needsExchange }
}
