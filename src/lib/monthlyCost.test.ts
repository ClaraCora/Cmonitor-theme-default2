/// <reference types="node" />
import assert from "node:assert/strict"
import { collectMonthlyPlans, formatMonthlyCny, monthlyRanking } from "./monthlyCost.ts"

const pricedNode = (id: number, tags: string, price: number, currency = "CNY", billing_cycle = "monthly") => ({
  id, name: "VPS " + id, tags, price, currency, billing_cycle, public: true,
})
const fleet = [
  pricedNode(1, "CC<blue>; 游走<green>", 120, "USD", "yearly"),
  pricedNode(2, "CC;CC", 2.675), pricedNode(3, "游走", 1.005),
  pricedNode(4, "CC备用", 8), pricedNode(5, "CC", 99, "CNY", "once"),
  { ...pricedNode(6, "游走", 300), public: false },
  pricedNode(7, "游走", 10.049, "USD", "quarterly"),
]
const plans = collectMonthlyPlans(fleet)
const rank = (tag: string | null, rates?: Record<string, number>) => monthlyRanking(fleet, plans, tag, rates)
const all = rank(null, { USD: 7 })
assert.deepEqual(all.rows.map(row => row.id), [1, 7, 4, 2, 3])
assert.equal(all.total, 105.14, "all public recurring prices by displayed cents, even when groups overlap")
assert.equal(all.omitted, 1)
const cc = rank("CC", { USD: 7 })
assert.equal(cc.total, 72.68)
assert.deepEqual([cc.nodeCount, cc.omitted, cc.needsExchange], [3, 1, true])
assert.equal(rank("游走", { USD: 7 }).total, 94.46, "normalize billing cycle and currency before rounding")
assert.equal(rank("CC备用").needsExchange, false)
assert.deepEqual(rank("未设置"), { rows: [], total: 0, omitted: 0, nodeCount: 0, needsExchange: false })
const partial = rank("CC")
assert.deepEqual([partial.total, partial.omitted], [2.68, 2], "partial known monthly spend excludes missing rates")
assert.equal(monthlyRanking([fleet[0]], plans, null).total, null, "unknown subtotal differs from an empty group")
const tiny = [pricedNode(1, "", 1.001), pricedNode(2, "", 1.002)]
const tinyRank = monthlyRanking(tiny, collectMonthlyPlans(tiny), null)
assert.deepEqual(tinyRank.rows.map(row => row.id), [2, 1], "underlying amounts break ties at displayed precision")
assert.equal(tinyRank.total, 2)
const tooLarge = [pricedNode(1, "", Number.MAX_VALUE)]
assert.equal(monthlyRanking(tooLarge, collectMonthlyPlans(tooLarge), null).omitted, 1)
const unsafeSum = [pricedNode(1, "", 5e13), pricedNode(2, "", 5e13)]
assert.equal(monthlyRanking(unsafeSum, collectMonthlyPlans(unsafeSum), null).total, null)
assert.equal(formatMonthlyCny(cc.total!), "¥72.68")
assert.deepEqual(collectMonthlyPlans([
  { ...pricedNode(8, "", 10), permanent: true },
  { ...pricedNode(9, "", 10, "USD"), public: false },
  pricedNode(10, "", 120, "CNY", "60m"),
  pricedNode(11, "", -12), pricedNode(12, "", 10, ""), pricedNode(13, "", NaN),
]), [], "only public recurring Hub plans qualify or trigger an exchange fetch")
for (const rate of [0, -1, NaN, Infinity]) {
  assert.deepEqual(rank("CC", { USD: rate }), partial)
}
console.log("monthly cost ranking: public nodes, scoped tags, valid billing, exchange and displayed cents passed")
