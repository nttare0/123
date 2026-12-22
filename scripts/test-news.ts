/**
 * News wire tests: GDELT query building (including the FIPS country
 * mapping), title cleanup, timestamp parsing and headline dedup.
 */
import assert from "node:assert/strict"

import {
  cleanTitle,
  formatSeen,
  headlinesQuery,
  headlinesUrl,
  parseArticles,
  parseSeen,
} from "../src/lib/news.ts"

// — queries —
assert.equal(headlinesQuery("world", ""), "sourcelang:eng")
assert.equal(headlinesQuery("local", "US"), "sourcecountry:US sourcelang:eng", "US needs no mapping")
assert.equal(headlinesQuery("local", "RW"), "sourcecountry:RW sourcelang:eng", "Rwanda is identical")
assert.equal(headlinesQuery("local", "GB"), "sourcecountry:UK sourcelang:eng", "FIPS says UK")
assert.equal(headlinesQuery("local", "de"), "sourcecountry:GM sourcelang:eng", "case-insensitive, FIPS says GM")
assert.equal(headlinesQuery("local", "CH"), "sourcecountry:SZ sourcelang:eng", "Switzerland is SZ in FIPS")
assert.ok(headlinesUrl("world", "").includes("mode=artlist"))
assert.ok(headlinesUrl("world", "").includes("format=json"))
assert.ok(headlinesUrl("local", "KE").includes(encodeURIComponent("sourcecountry:KE sourcelang:eng")))

// — title cleanup —
assert.equal(cleanTitle("Think . Over the week"), "Think. Over the week")
assert.equal(cleanTitle("The  Company ( The ) $KO Shares"), "The Company (The) $KO Shares")
assert.equal(cleanTitle("  Hello , world  "), "Hello, world")

// — timestamps —
assert.equal(parseSeen("20261025T111500Z"), Date.UTC(2026, 9, 25, 11, 15, 0))
assert.equal(parseSeen("nonsense"), 0)
assert.equal(formatSeen(Date.UTC(2026, 9, 25, 11, 15, 0), Date.UTC(2026, 9, 25, 11, 15, 30)), "just now")
assert.equal(formatSeen(Date.UTC(2026, 9, 25, 11, 15, 0), Date.UTC(2026, 9, 25, 11, 45, 0)), "30 min ago")
assert.equal(formatSeen(Date.UTC(2026, 9, 25, 11, 15, 0), Date.UTC(2026, 9, 25, 14, 15, 0)), "3 h ago")

// — parsing and dedup —
const parsed = parseArticles({
  articles: [
    { url: "https://a.example/1", title: "Big Story . Today", seendate: "20261025T100000Z", domain: "a.example", socialimage: "https://a.example/i.jpg", sourcecountry: "Rwanda" },
    { url: "https://b.example/1", title: "Big story . today", seendate: "20261025T110000Z", domain: "b.example", sourcecountry: "Kenya" },
    { url: "https://c.example/2", title: "Other Story", seendate: "20261025T120000Z", domain: "c.example" },
    { url: "", title: "No URL", seendate: "20261025T130000Z" },
    { url: "https://d.example/3", title: "", seendate: "20261025T130000Z" },
  ],
})
assert.equal(parsed.length, 2, "syndicated copies and empty rows are dropped")
assert.equal(parsed[0].title, "Other Story", "newest first")
assert.equal(parsed[1].title, "Big Story. Today", "tokenised punctuation cleaned")
assert.equal(parsed[1].country, "Rwanda", "first copy wins")
assert.equal(parseArticles(null).length, 0)
assert.equal(parseArticles({}).length, 0)

console.log(`news: ok (${22} assertions)`)
