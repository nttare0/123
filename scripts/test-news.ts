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
import {
  BRIDGES,
  decodeEntities,
  dedupe,
  interleave,
  parseFeedXml,
  parseRss2Json,
} from "../src/lib/news-rss.ts"
import { sanitizeHtml } from "../src/lib/article.ts"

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

// — publisher wire: bridges, XML parsing, merge —
assert.ok(BRIDGES.some((b) => b.build("https://x.example/feed").includes("allorigins")))
assert.ok(BRIDGES.some((b) => b.kind === "json"), "a JSON bridge is the last resort")
assert.equal(decodeEntities("Ben &amp; Jerry &#8212; a &#x2014; test"), "Ben & Jerry — a — test")

const feed = parseFeedXml(
  `<rss><channel>
    <item>
      <title>Big Story . Today &amp; Tomorrow</title>
      <link>https://a.example/story</link>
      <pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate>
      <description><![CDATA[<p>Summary here.</p><img src="https://a.example/i.jpg"/>]]></description>
    </item>
    <item>
      <title><![CDATA[Other Story]]></title>
      <link href="https://b.example/atom"/>
      <updated>2026-12-22T11:30:00Z</updated>
      <media:thumbnail url="https://b.example/t.jpg"/>
    </item>
    <item><title>No URL</title></item>
  </channel></rss>`,
  "a.example",
)
assert.equal(feed.length, 2, "the item without a link is dropped")
assert.equal(feed[0].title, "Big Story. Today & Tomorrow", "entities decoded")
assert.equal(feed[0].image, "https://a.example/i.jpg", "image pulled from the description HTML")
assert.equal(feed[0].summary, "Summary here.", "tags stripped from the summary")
assert.equal(feed[1].url, "https://b.example/atom", "Atom link href works")
assert.ok(feed[1].publishedAt > 0, "dc/atom dates parse")
assert.equal(feed[1].image, "https://b.example/t.jpg", "media:thumbnail works")

const json = parseRss2Json(
  { items: [{ title: "JSON Story", link: "https://c.example/j", pubDate: "2026-12-22 09:00:00", thumbnail: "https://c.example/t.jpg", description: "<p>Hi</p>" }] },
  "c.example",
)
assert.equal(json.length, 1)
assert.equal(json[0].domain, "c.example", "the publisher domain is kept")

const longTitle = "Government announces new economic recovery plan for the region"
const merged = dedupe([
  { url: "https://a.example/s?utm=1", title: longTitle, seenAt: 1, image: "", domain: "a.example", country: "" },
  { url: "https://a.example/s", title: longTitle, seenAt: 2, image: "", domain: "a.example", country: "" },
  { url: "https://b.example/other", title: longTitle, seenAt: 3, image: "", domain: "b.example", country: "" },
  { url: "https://c.example/x", title: "Brief one", seenAt: 4, image: "", domain: "c.example", country: "" },
])
assert.equal(merged.length, 2, "URL and headline duplicates collapse")
const round = interleave([
  [{ url: "1", title: "a1", seenAt: 1, image: "", domain: "", country: "" }, { url: "2", title: "a2", seenAt: 1, image: "", domain: "", country: "" }],
  [{ url: "3", title: "b1", seenAt: 1, image: "", domain: "", country: "" }],
])
assert.deepEqual(round.map((i) => i.url), ["1", "3", "2"], "round-robin so no desk owns the top")

// — the article reader's sanitiser —
assert.equal(sanitizeHtml('<p onclick="evil()">Hello <strong>world</strong></p>'), "<p>Hello <strong>world</strong></p>")
assert.equal(
  sanitizeHtml('<script>alert(1)</script><p>Text</p>'),
  "alert(1)<p>Text</p>",
  "scripts are unwrapped to text, never kept as code",
)
assert.equal(sanitizeHtml('<a href="javascript:evil()">x</a>'), "<a>x</a>", "only http(s) links survive")
assert.equal(
  sanitizeHtml('<a href="https://ok.example/a" target="_self" rel="opener">ok</a>'),
  '<a href="https://ok.example/a" target="_blank" rel="noreferrer noopener">ok</a>',
)
assert.equal(sanitizeHtml('<img src="http://insecure.example/x.jpg">'), "", "images must be https")
assert.equal(
  sanitizeHtml('<img src="https://ok.example/x.jpg" alt="pic" onerror="evil()">'),
  '<img src="https://ok.example/x.jpg" alt="pic" loading="lazy">',
)
assert.equal(
  sanitizeHtml("<div><h2>Title</h2><p>Body</p></div>"),
  "<h2>Title</h2><p>Body</p>",
  "divs unwrap, the allowed blocks stay",
)

console.log("news: ok (50 assertions)")
