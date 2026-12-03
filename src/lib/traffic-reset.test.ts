import assert from "node:assert/strict"
import { nextTrafficReset } from "./traffic-reset.ts"

const date = (value: string) => Date.parse(value)
const at = (instant: string, day: number, monthStart: string, offset = "+00:00") => nextTrafficReset({
  traffic_reset_day: day,
  month_start: monthStart,
  billing_timezone: offset,
  valuation_at: date(instant) / 1000,
})

// The originally configured day comes back after a short month.
assert.deepEqual(at("2027-02-27T17:00:00Z", 31, "2027-01-31"), { date: "2027-02-28", days: 1 })
assert.deepEqual(at("2027-02-28T00:00:00Z", 31, "2027-02-28"), { date: "2027-03-31", days: 31 })
assert.deepEqual(at("2028-02-28T00:00:00Z", 31, "2028-01-31"), { date: "2028-02-29", days: 1 })
assert.deepEqual(at("2026-12-31T16:01:00Z", 1, "2027-01-01", "+08:00"), { date: "2027-02-01", days: 31 })

// On DST day the Hub changes period at its resolved boundary. In a repeated
// hour the old wall clock may reappear, but the period stays rolled over.
assert.deepEqual(at("2026-03-08T06:59:59Z", 8, "2026-02-08", "-05:00"), { date: "2026-03-08", days: 0 })
assert.deepEqual(at("2026-03-08T07:00:00Z", 8, "2026-03-08", "-04:00"), { date: "2026-04-08", days: 31 })
assert.deepEqual(at("2026-11-01T06:00:00Z", 1, "2026-11-01", "-05:00"), { date: "2026-12-01", days: 30 })

const pending = { traffic_reset_day: 4, traffic_reset_time: "08:15:00", traffic_timezone: "Asia/Kolkata", month_start: "" }
assert.deepEqual(nextTrafficReset(pending, date("2026-12-04T02:44:59Z")), { date: "2026-12-04", days: 0 })
assert.deepEqual(nextTrafficReset(pending, date("2026-12-04T02:45:00Z")), { date: "2027-01-04", days: 31 })
assert.equal(nextTrafficReset({ ...pending, traffic_reset_day: 0 }), null)
console.log("Traffic reset follows the Hub period and merchant calendar across short months, year boundaries and DST.")
