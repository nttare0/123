/**
 * Sports schedule parsing tests, using the real TheSportsDB event shape
 * (sample captured from eventsday.php — see session research notes).
 */
import assert from "node:assert/strict"

import { getHighlightPlayerSource } from "../src/lib/highlight"
import { dayKey, formatKickoff, mergeSportEvents, parseEvent, parseHighlight, shiftDay, weekDays, type SportsEvent } from "../src/lib/sports"

const REAL_EVENT = {
  idEvent: "2475511",
  strTimestamp: "2026-11-15T14:30:00",
  strEvent: "Detroit Lions vs New England Patriots",
  strSport: "American Football",
  idLeague: "4391",
  strLeague: "NFL",
  strLeagueBadge: "https://r2.thesportsdb.com/images/media/league/badge/0z0j131793688031.png",
  strHomeTeam: "Detroit Lions",
  strAwayTeam: "New England Patriots",
  intHomeScore: "35",
  intAwayScore: "10",
  dateEvent: "2026-11-15",
  strTime: "14:30:00",
  strTimeLocal: "15:30:00",
  strThumb: "https://r2.thesportsdb.com/images/media/event/thumb/ar27vo1784759911.jpg",
  strStatus: "FT",
  strVideo: "https://www.youtube.com/watch?v=u9ggzabBnEo",
}

function main() {
  // full parse of a real event
  const e = parseEvent(REAL_EVENT)
  assert.ok(e)
  assert.equal(e?.id, "2475511")
  assert.equal(e?.title, "Detroit Lions vs New England Patriots")
  assert.equal(e?.league, "NFL")
  assert.equal(e?.home, "Detroit Lions")
  assert.equal(e?.away, "New England Patriots")
  assert.equal(e?.homeScore, 35)
  assert.equal(e?.awayScore, 10)
  assert.equal(e?.status, "FT")
  // strTime is UTC per TheSportsDB docs → 14:30 UTC on 2026-11-15
  assert.equal(e?.startTs, Date.parse("2026-11-15T14:30:00Z"))
  assert.equal(e?.video, "https://www.youtube.com/watch?v=u9ggzabBnEo")

  // highlight-only rows keep their identity and can be merged with schedule rows
  const highlight = parseHighlight({
    idEvent: "2360241",
    strEvent: "Championship Final Round",
    strSport: "Golf",
    strLeague: "European Tour",
    strVideo: "https://www.youtube.com/watch?v=2eLuUlgbshg",
  })
  assert.equal(highlight?.id, "2360241")
  assert.equal(highlight?.video, "https://www.youtube.com/watch?v=2eLuUlgbshg")
  assert.equal(parseHighlight({ idEvent: "1", strEvent: "" }), null)

  // highlights open as safe in-page players, never as arbitrary iframes
  assert.deepEqual(getHighlightPlayerSource(e?.video), {
    kind: "iframe",
    src: "https://www.youtube-nocookie.com/embed/u9ggzabBnEo?autoplay=1&rel=0",
  })
  assert.deepEqual(getHighlightPlayerSource("https://vimeo.com/123456789"), {
    kind: "iframe",
    src: "https://player.vimeo.com/video/123456789?autoplay=1",
  })
  assert.deepEqual(getHighlightPlayerSource("https://cdn.example.com/highlight.mp4"), {
    kind: "video",
    src: "https://cdn.example.com/highlight.mp4",
  })
  assert.equal(getHighlightPlayerSource("https://example.com/watch?v=123456"), null)
  assert.equal(getHighlightPlayerSource("javascript:alert(1)"), null)

  // upcoming event: no scores yet
  const upcoming = parseEvent({ ...REAL_EVENT, intHomeScore: null, intAwayScore: null, strStatus: "NS" })
  assert.equal(upcoming?.homeScore, null)
  assert.equal(upcoming?.awayScore, null)

  // garbage in → null out; missing id/title rejected
  assert.equal(parseEvent({}), null)
  assert.equal(parseEvent({ idEvent: "1", strEvent: "" }), null)

  // day key is local-calendar based
  assert.match(dayKey(new Date(2026, 10, 5)), /^2026-11-05$/)

  // day stepping across month and year boundaries
  assert.equal(shiftDay("2026-11-30", 1), "2026-12-01")
  assert.equal(shiftDay("2026-12-01", -1), "2026-11-30")
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01")
  assert.equal(shiftDay("2027-01-01", -1), "2026-12-31")
  assert.equal(shiftDay("2026-03-01", -1), "2026-02-28")
  assert.equal(shiftDay("2026-11-15", 0), "2026-11-15")

  // week view: Monday→Sunday containing the anchor day (2026-11-15 is a Sunday)
  assert.deepEqual(weekDays("2026-11-15"), [
    "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12",
    "2026-11-13", "2026-11-14", "2026-11-15",
  ])
  assert.deepEqual(weekDays("2026-11-11")[0], "2026-11-09") // Wednesday → same week
  assert.equal(weekDays("2026-11-16")[0], "2026-11-16") // Monday starts its own week
  assert.equal(weekDays("2026-12-31").length, 7)
  assert.equal(weekDays("2026-01-01")[6], "2026-01-04") // year boundary

  // merge: dedupe by id, sort by kickoff (nulls last)
  const mk = (id: string, ts: number | null, sport: string): SportsEvent => ({
    id, sport, league: "L", leagueBadge: null, title: id, home: null, away: null,
    startTs: ts, status: "NS", homeScore: null, awayScore: null, video: null,
  })
  const merged = mergeSportEvents([
    [mk("a", 300, "Soccer"), mk("b", 100, "Basketball")],
    [mk("b", 100, "Basketball"), mk("c", null, "Tennis")],
    [mk("d", 200, "Soccer")],
  ])
  assert.deepEqual(merged.map((e) => e.id), ["b", "d", "a", "c"]) // 100, 200, 300, null
  assert.equal(merged.filter((e) => e.id === "b").length, 1)
  const withHighlight = mergeSportEvents([
    [mk("a", 300, "Soccer")],
    [{ ...mk("a", 300, "Soccer"), video: "https://www.youtube.com/watch?v=u9ggzabBnEo" }],
  ])
  assert.equal(withHighlight.length, 1)
  assert.equal(withHighlight[0]?.video, "https://www.youtube.com/watch?v=u9ggzabBnEo")

  // kickoff formatting: always HH:MM-ish or the em dash fallback
  assert.equal(formatKickoff(null), "—")
  assert.match(formatKickoff(Date.parse("2026-11-15T14:30:00Z")), /\d{1,2}:\d{2}/)

  console.log("test-sports: ok")
}

main()
