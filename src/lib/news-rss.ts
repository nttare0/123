/**
 * Publisher wire: BBC, Guardian, NPR, Al Jazeera, DW and France 24 feeds,
 * plus the technology and science desks (Hacker News, DEV Community,
 * Spaceflight News).
 *
 * Browser pages cannot read publisher feeds directly — the feeds carry no
 * CORS headers — so every feed goes through one of three public bridges:
 *
 *   1. proxy.cors.dev    — returns the feed verbatim (~600 req/min per IP)
 *   2. api.allorigins.win — returns the feed verbatim, a different operator
 *   3. api.rss2json.com  — JSON bridge, 10 items free tier, last resort
 *
 * Reliability rules learned the hard way on a sibling project:
 *
 *   - Hedging: a second bridge starts after 2.5 s instead of waiting out the
 *     first one's timeout, so a dead bridge costs 2.5 s, not 14.
 *   - Health: a bridge that fails twice is benched for a minute.
 *   - Honest failure: callers learn which desks failed, so the page can say
 *     "the wire is busy" instead of "there is no news".
 *   - The global wire (GDELT) is a supplement, never the only desk — it
 *     throttles hard and a quiet desk must never wait on it.
 */

import { cleanTitle, loadHeadlines, type Headline } from "@/lib/news"

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

const CACHE_PREFIX = "live-tv-hub:wire:"
const DEFAULT_TTL_MS = 5 * 60 * 1000

const memory = new Map<string, { at: number; value: Headline[] }>()

/** Decode the entities RSS publishers actually use. */
export function decodeEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
}

function tag(block: string, name: string): string {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block)
  return m ? decodeEntities(m[1]).trim() : ""
}

function attribute(block: string, name: string, attr: string): string {
  const m = new RegExp(`<${name}[^>]*\\b${attr}=["']([^"']+)["']`, "i").exec(block)
  return m ? decodeEntities(m[1]).trim() : ""
}

/** Pull the first image out of a description/content blob. */
function imageFromHtml(html: string): string {
  const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html)
  return m ? decodeEntities(m[1]).trim() : ""
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
}

/** Date to epoch ms across the shapes publishers use (0 when unparsable). */
export function parseFeedDate(raw: string): number {
  const t = Date.parse(raw)
  return Number.isFinite(t) ? t : 0
}

export interface FeedItem {
  title: string
  url: string
  publishedAt: number
  image: string
  summary: string
  domain: string
}

/**
 * Parse an RSS 2.0 / Atom / RDF feed far enough to list its stories.
 * Hand-rolled on purpose: it runs in the browser and in tests without a DOM,
 * and only the fields every publisher emits are read.
 */
export function parseFeedXml(xml: string, domain: string): FeedItem[] {
  const blocks = xml.match(/<(?:item|entry)[\s>][\s\S]*?<\/(?:item|entry)>/gi) ?? []
  const out: FeedItem[] = []
  for (const block of blocks) {
    const title = cleanTitle(tag(block, "title"))
    const url =
      tag(block, "link") || attribute(block, "link", "href") || tag(block, "guid")
    const publishedAt = parseFeedDate(
      tag(block, "pubDate") || tag(block, "published") || tag(block, "updated") || tag(block, "dc:date"),
    )
    const body = tag(block, "content:encoded") || tag(block, "description") || tag(block, "summary") || tag(block, "content")
    const image =
      attribute(block, "media:content", "url") ||
      attribute(block, "media:thumbnail", "url") ||
      attribute(block, "enclosure", "url") ||
      imageFromHtml(body)
    const summary = stripTags(body).slice(0, 240)
    if (!title || !url) continue
    out.push({ title, url, publishedAt, image, summary, domain })
  }
  return out
}

/** The rss2json bridge's JSON shape, to the same items. */
export function parseRss2Json(json: unknown, domain: string): FeedItem[] {
  const items = (json as { items?: Record<string, string>[] } | null)?.items ?? []
  return items
    .map((item) => ({
      title: cleanTitle(item.title ?? ""),
      url: (item.link ?? "").trim(),
      publishedAt: parseFeedDate(item.pubDate ?? ""),
      image: (item.thumbnail ?? "").trim(),
      summary: stripTags(item.description ?? "").slice(0, 240),
      domain,
    }))
    .filter((item) => item.title && item.url)
}

/** Desk items become the page's headlines. */
function toHeadline(item: FeedItem): Headline {
  return {
    url: item.url,
    title: item.title,
    seenAt: item.publishedAt,
    image: item.image,
    domain: item.domain,
    country: "",
  }
}

/* -------------------------------------------------------------------------- */
/* Bridges                                                                    */
/* -------------------------------------------------------------------------- */

interface Bridge {
  id: string
  kind: "raw" | "json"
  build: (url: string) => string
}

export const BRIDGES: Bridge[] = [
  { id: "cors.dev", kind: "raw", build: (url) => `https://proxy.cors.dev/${url}` },
  {
    id: "allorigins",
    kind: "raw",
    build: (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  },
  {
    id: "rss2json",
    kind: "json",
    build: (url) => `https://api.rss2json.com/v1/api.json?count=20&rss_url=${encodeURIComponent(url)}`,
  },
]

const ATTEMPT_TIMEOUT_MS = 9000
const HEDGE_AFTER_MS = 2500
const FAIL_BENCH_THRESHOLD = 2
const BENCH_MS = 60_000

const bridgeHealth = new Map<string, { fails: number; benchedUntil: number }>()

function healthy(bridge: Bridge): boolean {
  const h = bridgeHealth.get(bridge.id)
  return !h || Date.now() > h.benchedUntil
}

function markResult(bridge: Bridge, ok: boolean): void {
  const h = bridgeHealth.get(bridge.id) ?? { fails: 0, benchedUntil: 0 }
  h.fails = ok ? 0 : h.fails + 1
  if (h.fails >= FAIL_BENCH_THRESHOLD) {
    h.benchedUntil = Date.now() + BENCH_MS
    h.fails = 0
  }
  bridgeHealth.set(bridge.id, h)
}

async function attemptBridge(bridge: Bridge, feedUrl: string): Promise<FeedItem[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS)
  try {
    const response = await fetch(bridge.build(feedUrl), {
      signal: controller.signal,
      mode: "cors",
      credentials: "omit",
    })
    if (!response.ok) throw new Error(String(response.status))
    const items =
      bridge.kind === "json"
        ? parseRss2Json(await response.json(), "")
        : parseFeedXml(await response.text(), "")
    if (!items.length) throw new Error("empty feed")
    markResult(bridge, true)
    return items
  } finally {
    clearTimeout(timer)
  }
}

/**
 * One feed through the bridges: first good answer wins, a second bridge joins
 * after a short hedge delay, and failed bridges are benched.
 */
export async function loadFeed(feedUrl: string, domain: string): Promise<FeedItem[]> {
  const queue = BRIDGES.filter(healthy)
  const errors: string[] = []

  for (let i = 0; i < queue.length; i += 1) {
    const bridge = queue[i]
    const next = queue[i + 1]
    const racers: Promise<FeedItem[]>[] = [attemptBridge(bridge, feedUrl)]
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined
    if (next) {
      racers.push(
        new Promise<FeedItem[]>((resolve, reject) => {
          hedgeTimer = setTimeout(() => {
            attemptBridge(next, feedUrl).then(resolve, reject)
          }, HEDGE_AFTER_MS)
        }),
      )
    }
    try {
      const items = await Promise.any(racers)
      if (hedgeTimer) clearTimeout(hedgeTimer)
      return items.map((item) => ({ ...item, domain }))
    } catch {
      if (hedgeTimer) clearTimeout(hedgeTimer)
      markResult(bridge, false)
      if (next) markResult(next, false)
      i += next ? 1 : 0 // both bridges spent
      errors.push(bridge.id)
    }
  }
  throw new Error(`no bridge answered (${errors.join(", ")})`)
}

/**
 * Fetch an arbitrary page's HTML through the raw bridges (the JSON bridge
 * only speaks RSS). Same hedge and bench rules as the feed loader.
 */
export async function loadPageHtml(url: string): Promise<string> {
  const queue = BRIDGES.filter((bridge) => bridge.kind === "raw" && healthy(bridge))
  const errors: string[] = []
  for (let i = 0; i < queue.length; i += 1) {
    const bridge = queue[i]
    const next = queue[i + 1]
    const racers: Promise<string>[] = [
      attemptBridgeText(bridge, url),
    ]
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined
    if (next) {
      racers.push(
        new Promise<string>((resolve, reject) => {
          hedgeTimer = setTimeout(() => {
            attemptBridgeText(next, url).then(resolve, reject)
          }, HEDGE_AFTER_MS)
        }),
      )
    }
    try {
      const html = await Promise.any(racers)
      if (hedgeTimer) clearTimeout(hedgeTimer)
      return html
    } catch {
      if (hedgeTimer) clearTimeout(hedgeTimer)
      markResult(bridge, false)
      if (next) markResult(next, false)
      i += next ? 1 : 0
      errors.push(bridge.id)
    }
  }
  throw new Error(`no bridge answered (${errors.join(", ")})`)
}

async function attemptBridgeText(bridge: Bridge, url: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS)
  try {
    const response = await fetch(bridge.build(url), {
      signal: controller.signal,
      mode: "cors",
      credentials: "omit",
    })
    if (!response.ok) throw new Error(String(response.status))
    const html = await response.text()
    if (html.length < 500) throw new Error("empty page")
    markResult(bridge, true)
    return html
  } finally {
    clearTimeout(timer)
  }
}

/* -------------------------------------------------------------------------- */
/* Desks                                                                      */
/* -------------------------------------------------------------------------- */

interface Feed {
  url: string
  domain: string
}

export const WORLD_FEEDS: Feed[] = [
  { url: "https://feeds.bbci.co.uk/news/world/rss.xml", domain: "bbc.co.uk" },
  { url: "https://www.theguardian.com/world/rss", domain: "theguardian.com" },
  { url: "https://feeds.npr.org/1001/rss.xml", domain: "npr.org" },
  { url: "https://www.aljazeera.com/xml/rss/all.xml", domain: "aljazeera.com" },
  { url: "https://rss.dw.com/rdf/rss-en-world", domain: "dw.com" },
  { url: "https://www.france24.com/en/rss", domain: "france24.com" },
]

/** Round-robin merge so no single publisher owns the top of the page. */
export function interleave(groups: Headline[][]): Headline[] {
  const seen = new Set<string>()
  const out: Headline[] = []
  const longest = Math.max(0, ...groups.map((g) => g.length))
  for (let i = 0; i < longest; i += 1) {
    for (const group of groups) {
      const item = group[i]
      if (!item) continue
      const key = item.url || item.title
      if (seen.has(key)) continue
      seen.add(key)
      out.push(item)
    }
  }
  return out
}

/** Drop repeat stories carried by several desks (by URL and by headline). */
export function dedupe(items: Headline[]): Headline[] {
  const urls = new Set<string>()
  const titles = new Set<string>()
  const out: Headline[] = []
  for (const item of items) {
    const urlKey = item.url.split("?")[0]
    const titleKey = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    if (urls.has(urlKey)) continue
    if (titleKey.length > 24 && titles.has(titleKey)) continue
    urls.add(urlKey)
    titles.add(titleKey)
    out.push(item)
  }
  return out
}

async function cached(key: string, ttl: number, loader: () => Promise<Headline[]>): Promise<Headline[]> {
  const now = Date.now()
  const hit = memory.get(key)
  if (hit && now - hit.at < ttl) return hit.value
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key)
    if (raw) {
      const parsed = JSON.parse(raw) as { at?: number; value?: Headline[] }
      if (parsed.at && now - parsed.at < ttl && Array.isArray(parsed.value)) {
        memory.set(key, { at: parsed.at, value: parsed.value })
        return parsed.value
      }
    }
  } catch {
    /* storage can be unavailable — not fatal */
  }
  try {
    const value = await loader()
    memory.set(key, { at: now, value })
    try {
      sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: now, value }))
    } catch {
      /* quota — ignore */
    }
    return value
  } catch (error) {
    const previous = memory.get(key)
    if (previous) return previous.value // a stale copy beats a blank page
    throw error
  }
}

async function settledGroups(tasks: Promise<Headline[]>[]): Promise<{ groups: Headline[][]; failed: number }> {
  const results = await Promise.allSettled(tasks)
  const groups: Headline[][] = []
  let failed = 0
  for (const result of results) {
    if (result.status === "fulfilled" && result.value.length) groups.push(result.value)
    else failed += 1
  }
  return { groups, failed }
}

/**
 * The world desk: several publishers at once, with the global wire (GDELT) as
 * one more desk — never awaited into the critical path's success condition.
 * Rejects only when every publisher desk is down.
 */
export function loadWorldWire(limit = 24): Promise<Headline[]> {
  return cached(`world:${limit}`, DEFAULT_TTL_MS, async () => {
    const publisherTasks = WORLD_FEEDS.map((feed) =>
      loadFeed(feed.url, feed.domain).then((items) => items.slice(0, 12).map(toHeadline)),
    )
    const { groups } = await settledGroups(publisherTasks)
    if (!groups.length) throw new Error("the wire desks did not respond")

    // The supplement joins when it arrives; a busy index costs nothing.
    const wire = await Promise.race([
      loadHeadlines("world", "").catch(() => [] as Headline[]),
      new Promise<Headline[]>((resolve) => setTimeout(() => resolve([]), 3000)),
    ])

    const merged = dedupe(interleave(groups)).sort((a, b) => b.seenAt - a.seenAt)
    const combined = wire.length ? dedupe([...merged, ...wire]) : merged
    return combined.slice(0, limit)
  })
}

/** Spaceflight News: https://api.spaceflightnewsapi.net (keyless). */
async function loadSpaceNews(limit: number): Promise<Headline[]> {
  const response = await fetch(
    `https://api.spaceflightnewsapi.net/v4/articles/?limit=${limit}&ordering=-published_at`,
    { mode: "cors", credentials: "omit" },
  )
  if (!response.ok) throw new Error(String(response.status))
  const payload = (await response.json()) as {
    results?: { title?: string; url?: string; published_at?: string; image_url?: string }[]
  }
  return (payload.results ?? [])
    .map((item) => ({
      url: (item.url ?? "").trim(),
      title: cleanTitle(item.title ?? ""),
      seenAt: parseFeedDate(item.published_at ?? ""),
      image: (item.image_url ?? "").trim(),
      domain: "spaceflightnewsapi.net",
      country: "",
    }))
    .filter((item) => item.title && item.url)
}

/** Hacker News front page via Algolia: https://hn.algolia.com/api (keyless). */
async function loadHackerNews(limit: number): Promise<Headline[]> {
  const response = await fetch(
    `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${limit}`,
    { mode: "cors", credentials: "omit" },
  )
  if (!response.ok) throw new Error(String(response.status))
  const payload = (await response.json()) as {
    hits?: { title?: string; url?: string; created_at?: string; points?: number }[]
  }
  return (payload.hits ?? [])
    .map((item) => ({
      url: (item.url ?? "").trim(),
      title: cleanTitle(item.title ?? ""),
      seenAt: parseFeedDate(item.created_at ?? ""),
      image: "",
      domain: "news.ycombinator.com",
      country: "",
    }))
    .filter((item) => item.title && item.url)
}

/** DEV Community: https://dev.to/api (keyless). */
async function loadDevTo(limit: number): Promise<Headline[]> {
  const response = await fetch(`https://dev.to/api/articles?per_page=${limit}&top=2`, {
    mode: "cors",
    credentials: "omit",
  })
  if (!response.ok) throw new Error(String(response.status))
  const payload = (await response.json()) as {
    title?: string
    url?: string
    published_at?: string
    cover_image?: string
    social_image?: string
  }[]
  return (Array.isArray(payload) ? payload : [])
    .map((item) => ({
      url: (item.url ?? "").trim(),
      title: cleanTitle(item.title ?? ""),
      seenAt: parseFeedDate(item.published_at ?? ""),
      image: (item.cover_image || item.social_image || "").trim(),
      domain: "dev.to",
      country: "",
    }))
    .filter((item) => item.title && item.url)
}

/** The technology & science desk, three feeds at once. */
export function loadTechScience(limit = 24): Promise<Headline[]> {
  return cached(`tech:${limit}`, DEFAULT_TTL_MS, async () => {
    const { groups } = await settledGroups([loadHackerNews(10), loadDevTo(10), loadSpaceNews(10)])
    if (!groups.length) throw new Error("the tech desks did not respond")
    return dedupe(interleave(groups))
      .sort((a, b) => b.seenAt - a.seenAt)
      .slice(0, limit)
  })
}
