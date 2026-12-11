/**
 * Seasonal override tests: URL parsing, event mapping and the date windows
 * the preview overrides sit on top of.
 */
import assert from "node:assert/strict"

import {
  crossedNewYear,
  currentEvent,
  effectiveEvent,
  eventFor,
  parseSeasonOverride,
} from "../src/lib/seasonal.ts"

// — parseSeasonOverride —
assert.equal(parseSeasonOverride("christmas"), "christmas")
assert.equal(parseSeasonOverride("halloween"), "halloween")
assert.equal(parseSeasonOverride("valentines"), "valentines")
assert.equal(parseSeasonOverride("new-year"), "new-year")
assert.equal(parseSeasonOverride("newyear"), "new-year", "the alias parses too")
assert.equal(parseSeasonOverride("NEW-YEARS "), null)
assert.equal(parseSeasonOverride("NewYear"), "new-year", "case-insensitive")
assert.equal(parseSeasonOverride("none"), "none")
assert.equal(parseSeasonOverride("xmas"), null)
assert.equal(parseSeasonOverride(null), null)
assert.equal(parseSeasonOverride(""), null)

// — eventFor —
assert.equal(eventFor("christmas").hat, "santa")
assert.equal(eventFor("halloween").hat, "witch")
assert.equal(eventFor("new-year").hat, "party")
assert.equal(eventFor("valentines").hat, "heart")
assert.equal(eventFor("christmas").label, "Merry Christmas")

// — the date windows —
assert.equal(currentEvent(new Date("2026-12-22T12:00:00"))?.kind, "christmas")
assert.equal(currentEvent(new Date("2026-12-31T23:59:00"))?.kind, "new-year", "New Year wins Dec 31")
assert.equal(currentEvent(new Date("2027-01-01T00:01:00"))?.kind, "new-year")
assert.equal(currentEvent(new Date("2026-10-31T20:00:00"))?.kind, "halloween")
assert.equal(currentEvent(new Date("2026-02-14T09:00:00"))?.kind, "valentines")
assert.equal(currentEvent(new Date("2026-12-10T12:00:00")), null, "quiet day shows nothing")
assert.equal(currentEvent(new Date("2026-12-27T12:00:00")), null, "window ends cleanly")

// — midnight crossing —
assert.equal(crossedNewYear(new Date("2026-12-31T23:59:00"), new Date("2027-01-01T00:00:30")), true)
assert.equal(crossedNewYear(new Date("2026-12-01T10:00:00"), new Date("2026-12-02T10:00:00")), false)
assert.equal(crossedNewYear(null, new Date("2027-01-01T00:00:30")), false)

// — effectiveEvent: a live event cannot be hidden or bypassed —
const xmasDay = new Date("2026-12-22T12:00:00")
assert.equal(effectiveEvent("none", xmasDay)?.kind, "christmas", "?season=none cannot hide a live event")
assert.equal(effectiveEvent(null, xmasDay)?.kind, "christmas")
assert.equal(effectiveEvent("none", new Date("2026-12-10T12:00:00")), null, "quiet day stays quiet")
assert.equal(effectiveEvent("halloween", new Date("2026-12-10T12:00:00"))?.kind, "halloween", "previews still force a look")

// — Turkey Day (Thanksgiving) —
assert.equal(parseSeasonOverride("thanksgiving"), "thanksgiving")
assert.equal(parseSeasonOverride("turkey-day"), "thanksgiving", "the alias parses too")
assert.equal(parseSeasonOverride("turkey"), null)
assert.equal(eventFor("thanksgiving").hat, "pilgrim")
assert.equal(eventFor("thanksgiving").label, "Happy Turkey Day")
assert.equal(currentEvent(new Date("2026-11-26T12:00:00"))?.kind, "thanksgiving", "Thanksgiving Day 2026")
assert.equal(currentEvent(new Date("2026-11-15T09:00:00"))?.kind, "thanksgiving", "the season opens")
assert.equal(currentEvent(new Date("2026-11-14T23:59:00")), null, "the day before is quiet")
assert.equal(currentEvent(new Date("2026-11-30T12:00:00")), null, "ends after the weekend")
assert.equal(
  effectiveEvent("none", new Date("2026-11-26T12:00:00"))?.kind,
  "thanksgiving",
  "?season=none cannot hide a live Turkey Day",
)

// — Kwibuka (remembrance of the 1994 Genocide against the Tutsi) —
assert.equal(parseSeasonOverride("kwibuka"), "kwibuka")
assert.equal(parseSeasonOverride("KWIBUKA "), "kwibuka", "case-insensitive")
assert.equal(eventFor("kwibuka").style, "remembrance", "solemn, never festive")
assert.equal(eventFor("kwibuka").hat, "flame")
assert.equal(currentEvent(new Date("2027-04-07T08:00:00"))?.kind, "kwibuka", "the week opens April 7")
assert.equal(currentEvent(new Date("2027-04-13T20:00:00"))?.kind, "kwibuka", "and closes April 13")
assert.equal(currentEvent(new Date("2027-04-06T23:59:00")), null, "the day before is quiet")
assert.equal(currentEvent(new Date("2027-04-14T00:01:00")), null, "ends cleanly")
assert.equal(
  effectiveEvent("none", new Date("2027-04-07T08:00:00"))?.kind,
  "kwibuka",
  "?season=none cannot hide a live remembrance",
)
assert.equal(
  effectiveEvent("kwibuka", new Date("2027-06-01T12:00:00"))?.kind,
  "kwibuka",
  "the preview forces the look",
)

console.log("seasonal: ok (50 assertions)")
