/**
 * Uptime data model tests: day evaluation thresholds, window mapping,
 * missing-day handling and the record/trim logic of the probe.
 */
import assert from "node:assert/strict"

import { evaluateDay, dayKeyAt, dayKeyOf, toCardServices, type UptimeDoc } from "../src/lib/uptime.ts"
import { recordCheck, trimHistory } from "./uptime-probe.mjs"

// — evaluateDay —
assert.equal(evaluateDay({ checks: 144, fails: 0 }).status, "up")
assert.equal(evaluateDay({ checks: 144, fails: 0 }).minutes, 0)
assert.equal(evaluateDay({ checks: 10, fails: 1 }).status, "degraded", "minority of checks fail → degraded")
assert.equal(evaluateDay({ checks: 10, fails: 5 }).status, "down", "half or more fail → down")
assert.equal(evaluateDay({ checks: 10, fails: 6 }).status, "down")
const summary = evaluateDay({
  checks: 10,
  fails: 2,
  events: [["03:14", "HTTP 502"], ["03:24"]],
})
assert.equal(summary.minutes, 20, "impact minutes = fails × interval")
assert.equal(summary.title, "2 of 10 checks failed")
assert.deepEqual(summary.updates, [
  { time: "03:14", label: "Check failed", note: "HTTP 502" },
  { time: "03:24", label: "Check failed" },
])

// — day windows —
assert.equal(dayKeyOf(new Date("2026-12-10T13:45:00Z")), "2026-12-10")
assert.equal(dayKeyAt("2026-12-10", 90, 89), "2026-12-10", "last day is the end date")
assert.equal(dayKeyAt("2026-12-10", 90, 88), "2026-12-09")

// — toCardServices —
const doc: UptimeDoc = {
  intervalMinutes: 10,
  services: {
    Web: {
      "2026-12-08": { checks: 10, fails: 0 },
      "2026-12-09": { checks: 10, fails: 6, events: [["02:15", "HTTP 502"]] },
      "2026-12-10": { checks: 5, fails: 1 },
    },
  },
}
const [web] = toCardServices(doc, 10, "2026-12-10")
assert.equal(web.name, "Web")
assert.equal(web.missing, 7, "days before the first check are missing")
assert.ok(web.incidents)
assert.equal(web.incidents![8].status, "down", "2026-12-09 was mostly down")
assert.equal(web.incidents![9].status, "degraded", "2026-12-10 degraded so far")
assert.equal(web.incidents![7], undefined, "2026-12-08 clean → no incident")
assert.equal(web.incidents![3], undefined, "leading missing days carry no incident")

// a service whose history has a gap mid-window: the gap shows as no-data, not green
const gapped = toCardServices(
  { services: { A: { "2026-12-10": { checks: 5, fails: 0 }, "2026-12-08": { checks: 5, fails: 0 } } } },
  5,
  "2026-12-10",
)[0]
assert.equal(gapped.missing, 2)
assert.ok(gapped.incidents)
assert.equal(gapped.incidents![3].title, "No data recorded", "2026-12-09 gap is honest")

// — recordCheck / trimHistory (the probe's recording side) —
const now = new Date("2026-12-10T08:05:00Z")
const probeDoc: UptimeDoc = {}
recordCheck(probeDoc, "Web app", true, undefined, now)
recordCheck(probeDoc, "Web app", false, "HTTP 502", now)
recordCheck(probeDoc, "Web app", false, "timeout", new Date("2026-12-10T08:15:00Z"))
assert.ok(probeDoc.services)
assert.deepEqual(probeDoc.services!["Web app"]["2026-12-10"], {
  checks: 3,
  fails: 2,
  events: [
    ["08:05", "HTTP 502"],
    ["08:15", "timeout"],
  ],
})
probeDoc.services!["Web app"]["2025-01-01"] = { checks: 1, fails: 0 }
trimHistory(probeDoc, now)
assert.equal(probeDoc.services!["Web app"]["2025-01-01"], undefined, "old days trimmed")

console.log("uptime: ok (13 assertions)")
