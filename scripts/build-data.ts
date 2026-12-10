/**
 * Catalog sync — pulls the iptv-org datasets, merges them into one flat,
 * player-ready JSON bundle and writes it to `public/data/`.
 *
 *   npm run data:sync                 # cache -> GitHub -> published API
 *   npm run data:sync -- --source api # force the published CDN
 *   npm run data:sync -- --source cache
 *
 * Sources, in the order they are tried:
 *   1. `data/raw/*.json`   — a local cache from a previous run (offline friendly)
 *   2. GitHub blob API    — the `gh-pages` branch of `iptv-org/api`, which is
 *                           exactly what https://iptv-org.github.io/api serves
 *   3. published API      — https://iptv-org.github.io/api/*.json
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { buildMeta, mergeCatalog } from "../src/lib/iptv/merge.ts"
import { compactChannel } from "../src/lib/iptv/normalize.ts"
import type { Channel, RawBundle, RawCategory } from "../src/lib/iptv/types.ts"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const RAW_DIR = path.join(ROOT, "data", "raw")
const OUT_DIR = path.join(ROOT, "public", "data")

const CDN = "https://iptv-org.github.io/api"
const GH_OWNER = "iptv-org"
const GH_REPO = "api"
const GH_REF = "gh-pages"

// Internet radio stations: CC0 playlists rebuilt weekly from the Radio
// Browser public directory (https://www.radio-browser.info).
const RADIO_OWNER = "AlonDrilich"
const RADIO_REPO = "radio-playlists"
const RADIO_REF = "main"
const RADIO_RAW_DIR = path.join(ROOT, "data", "raw-radio")

const FILES = [
  "channels",
  "feeds",
  "streams",
  "logos",
  "countries",
  "categories",
  "languages",
  "regions",
  "blocklist",
] as const

type FileKey = (typeof FILES)[number]

const args = process.argv.slice(2)
const sourceArg = args.find((a) => a.startsWith("--source"))?.split("=")[1] ?? "auto"
const quiet = args.includes("--quiet")

function log(...msg: unknown[]) {
  if (!quiet) console.log(...msg)
}

async function tryCache(name: FileKey): Promise<unknown[] | null> {
  try {
    const buf = await readFile(path.join(RAW_DIR, `${name}.json`), "utf8")
    return JSON.parse(buf) as unknown[]
  } catch {
    return null
  }
}

async function fromCdn(name: FileKey): Promise<unknown[]> {
  const res = await fetch(`${CDN}/${name}.json`, {
    headers: { accept: "application/json" },
  })
  if (!res.ok) throw new Error(`${CDN}/${name}.json -> HTTP ${res.status}`)
  return (await res.json()) as unknown[]
}

async function fromGitHub(): Promise<Record<string, unknown[]>> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
  }
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`

  const treeRes = await fetch(
    `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/git/trees/${GH_REF}?recursive=1`,
    { headers },
  )
  if (!treeRes.ok) throw new Error(`GitHub tree -> HTTP ${treeRes.status}`)
  const tree = (await treeRes.json()) as {
    tree: { path: string; sha: string; type: string }[]
  }
  const byPath = new Map(tree.tree.map((entry) => [entry.path, entry]))

  const out: Record<string, unknown[]> = {}
  for (const name of FILES) {
    const entry = byPath.get(`${name}.json`)
    if (!entry) throw new Error(`${name}.json not found in ${GH_OWNER}/${GH_REPO}@${GH_REF}`)
    const res = await fetch(
      `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/git/blobs/${entry.sha}`,
      { headers },
    )
    if (!res.ok) throw new Error(`GitHub blob ${name}.json -> HTTP ${res.status}`)
    const blob = (await res.json()) as { content: string; encoding: string }
    out[name] = JSON.parse(Buffer.from(blob.content, "base64").toString("utf8")) as unknown[]
    log(`  ✓ github ${name}.json (${out[name].length.toLocaleString()} records)`)
  }
  return out
}

interface RadioEntry {
  name: string
  logo?: string
  group?: string
  url: string
}

/** Parse the subset of M3U the radio-playlists repo emits (#EXTINF + stream URL). */
function parseM3U(text: string): RadioEntry[] {
  const out: RadioEntry[] = []
  let pending: Omit<RadioEntry, "url"> | null = null
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim()
    if (t.startsWith("#EXTINF")) {
      pending = {
        name: t.slice(t.lastIndexOf(",") + 1).trim(),
        logo: t.match(/tvg-logo="([^"]*)"/)?.[1] || undefined,
        group: t.match(/group-title="([^"]*)"/)?.[1] || undefined,
      }
    } else if (t && !t.startsWith("#") && pending) {
      out.push({ ...pending, url: t })
      pending = null
    }
  }
  return out
}

async function radioCache(rel: string): Promise<string | null> {
  try {
    return await readFile(path.join(RADIO_RAW_DIR, rel), "utf8")
  } catch {
    return null
  }
}

/**
 * Internet radio stations from AlonDrilich/radio-playlists (CC0; Radio Browser
 * public-domain data). Ships the top 500 most-voted stations; the genre
 * playlists are used only to tag them. Cache in `data/raw-radio/` first, then
 * the GitHub blobs API.
 */
async function syncRadios(raw: RawBundle): Promise<{ channels: Channel[]; categories: RawCategory[] }> {
  let topText = await radioCache("top/top-500.m3u")
  const genreFiles: { genre: string; text: string }[] = []
  const countryFiles: { code: string; text: string }[] = []
  try {
    for (const file of await readdir(path.join(RADIO_RAW_DIR, "genres"))) {
      const m = file.match(/^(.+)\.m3u$/)
      if (m) genreFiles.push({ genre: m[1], text: await radioCache(`genres/${file}`) ?? "" })
    }
    for (const file of await readdir(path.join(RADIO_RAW_DIR, "countries"))) {
      const m = file.match(/^([a-z]{2})\.m3u$/i)
      if (m) countryFiles.push({ code: m[1].toLowerCase(), text: await radioCache(`countries/${file}`) ?? "" })
    }
  } catch {
    /* no cache yet */
  }

  if (!topText || !genreFiles.length || !countryFiles.length) {
    const headers: Record<string, string> = {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
    }
    if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`
    const treeRes = await fetch(
      `https://api.github.com/repos/${RADIO_OWNER}/${RADIO_REPO}/git/trees/${RADIO_REF}?recursive=1`,
      { headers },
    )
    if (!treeRes.ok) throw new Error(`radio-playlists tree -> HTTP ${treeRes.status}`)
    const tree = (await treeRes.json()) as { tree: { path: string; sha: string; type: string }[] }

    const grab = async (rel: string): Promise<string> => {
      const entry = tree.tree.find((e) => e.path === rel)
      if (!entry) return ""
      const res = await fetch(`https://api.github.com/repos/${RADIO_OWNER}/${RADIO_REPO}/git/blobs/${entry.sha}`, { headers })
      if (!res.ok) throw new Error(`radio blob ${rel} -> HTTP ${res.status}`)
      const blob = (await res.json()) as { content: string; encoding: string }
      const text = Buffer.from(blob.content, "base64").toString("utf8")
      await mkdir(path.dirname(path.join(RADIO_RAW_DIR, rel)), { recursive: true })
      await writeFile(path.join(RADIO_RAW_DIR, rel), text)
      return text
    }

    topText = await grab("top/top-500.m3u")
    genreFiles.length = 0
    countryFiles.length = 0
    for (const entry of tree.tree) {
      const m = entry.path.match(/^genres\/(.+)\.m3u$/)
      if (m) genreFiles.push({ genre: m[1], text: await grab(entry.path) })
      const c = entry.path.match(/^countries\/([a-z]{2})\.m3u$/i)
      if (c) countryFiles.push({ code: c[1].toLowerCase(), text: await grab(entry.path) })
    }
    log(`  · fetched radio playlists from github:${RADIO_OWNER}/${RADIO_REPO}@${RADIO_REF}`)
  }

  const top = parseM3U(topText)
  const genreByUrl = new Map<string, Set<string>>()
  for (const g of genreFiles) {
    for (const e of parseM3U(g.text)) {
      const set = genreByUrl.get(e.url) ?? new Set<string>()
      set.add(g.genre)
      genreByUrl.set(e.url, set)
    }
  }

  const countryByName = new Map<string, string>()
  for (const c of raw.countries as unknown as { name: string; code: string }[]) {
    countryByName.set(c.name.toLowerCase(), c.code)
  }

  const cleanName = (n: string) =>
    n.replace(/\s*\|\s*(mp3|aac|ogg|opus)\s*$/i, "").replace(/\s+\d+k(\s+(aac|mp3|ogg|opus))?\s*$/i, "").trim() || n
  const slugify = (n: string) => (n.replace(/[^A-Za-z0-9]/g, "") || "station").slice(0, 48)

  const channels: Channel[] = []
  const seenUrls = new Set<string>()
  const seenIds = new Set<string>()
  const usedGenres = new Set<string>()
  type RadioEntry = (typeof top)[number]
  const addStation = (e: RadioEntry, countryOverride?: string) => {
    if (!e.url || seenUrls.has(e.url)) return false
    seenUrls.add(e.url)
    const name = cleanName(e.name)
    let id = `${slugify(name)}.radio`
    let n = 2
    while (seenIds.has(id)) id = `${slugify(name)}${n++}.radio`
    seenIds.add(id)
    const genres = [...(genreByUrl.get(e.url) ?? [])].sort()
    for (const g of genres) usedGenres.add(g)
    const country =
      countryOverride ??
      (e.group && e.group !== "Unknown" ? (countryByName.get(e.group.toLowerCase()) ?? "INT") : "INT")
    channels.push({
      id,
      name,
      country,
      categories: ["radio", ...genres],
      languages: [],
      altNames: [],
      logo: e.logo,
      sources: [{ url: e.url }],
    })
    return true
  }
  for (const e of top) addStation(e)
  // Every country gets representation: its top stations that are not already
  // in the global top list (country code is the playlist filename).
  for (const cf of countryFiles) {
    let added = 0
    for (const e of parseM3U(cf.text)) {
      if (added >= 25) break
      if (addStation(e, cf.code.toUpperCase())) added += 1
    }
  }

  const existing = new Set(raw.categories.map((c) => c.id))
  const categories: RawCategory[] = [
    { id: "radio", name: "Radio", description: "Internet radio stations" },
    ...[...usedGenres].sort().map((g) => ({
      id: g,
      name: g.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      description: "",
    })),
  ].filter((c) => !existing.has(c.id))
  return { channels, categories }
}

async function main() {
  const started = Date.now()
  log("▸ Syncing the iptv-org catalog…")

  const bundle: Partial<Record<FileKey, unknown[]>> = {}
  let usedSource = "cache"

  if (sourceArg === "cache") {
    for (const name of FILES) bundle[name] = (await tryCache(name)) ?? undefined
  } else if (sourceArg === "github" || sourceArg === "api") {
    usedSource = sourceArg
    if (sourceArg === "github") {
      Object.assign(bundle, await fromGitHub())
    } else {
      for (const name of FILES) {
        bundle[name] = await fromCdn(name)
        log(`  ✓ cdn ${name}.json (${bundle[name]?.length.toLocaleString()} records)`)
      }
    }
  } else {
    // auto: cache first, then GitHub (reachable from CI sandboxes), then the CDN
    for (const name of FILES) {
      const cached = await tryCache(name)
      if (cached) bundle[name] = cached
    }
    if (FILES.some((name) => !bundle[name])) {
      try {
        log("  · fetching from GitHub (iptv-org/api@gh-pages)")
        Object.assign(bundle, await fromGitHub())
        usedSource = "github"
      } catch (error) {
        log(`  · GitHub failed (${(error as Error).message}), falling back to ${CDN}`)
        for (const name of FILES) {
          if (!bundle[name]) bundle[name] = await fromCdn(name)
        }
        usedSource = "api"
      }
    }
  }

  const missing = FILES.filter((name) => !bundle[name]?.length)
  if (missing.length) {
    throw new Error(`Missing datasets: ${missing.join(", ")}. Run \`npm run data:sync\`.`)
  }

  // keep a local cache so the next sync can run offline
  await mkdir(RAW_DIR, { recursive: true })
  for (const name of FILES) {
    await writeFile(path.join(RAW_DIR, `${name}.json`), JSON.stringify(bundle[name]))
  }

  const generatedAt = new Date().toISOString()
  const raw = {
    channels: bundle.channels,
    feeds: bundle.feeds,
    streams: bundle.streams,
    logos: bundle.logos,
    countries: bundle.countries,
    categories: bundle.categories,
    languages: bundle.languages,
    regions: bundle.regions,
    blocklist: bundle.blocklist,
  } as unknown as RawBundle

  const { catalog, stats } = mergeCatalog(raw, {
    generatedAt,
    source: usedSource === "api" ? CDN : `github:${GH_OWNER}/${GH_REPO}@${GH_REF}`,
    upstream: "https://github.com/iptv-org/iptv",
  })
  const radio = await syncRadios(raw)
  if (radio.channels.length) {
    catalog.channels.push(...radio.channels)
    raw.categories.push(...radio.categories)
    log(`  ✓ radio: ${radio.channels.length} stations (${radio.categories.length - 1} genres)`)
  }
  const meta = buildMeta(raw, generatedAt)

  await mkdir(OUT_DIR, { recursive: true })
  // Stream URLs are only needed when something actually plays. Ship them in a
  // separate file that browsers fetch in the background, so first paint waits
  // on ~half the bytes and ~half the JSON.parse work.
  const streams: Record<string, { sources: Channel["sources"]; website?: string }> = {}
  const lightChannels = catalog.channels.map((channel) => {
    const { sources, website, ...rest } = channel
    streams[channel.id] = website ? { sources, website } : { sources }
    // Compact wire format: one-letter srcStats keys, empty arrays omitted.
    // src/lib/iptv/normalize.ts expands records back to full Channel objects.
    return compactChannel({
      ...rest,
      sources,
      srcStats: {
        count: sources.length,
        topQuality: sources[0]?.quality ?? undefined,
        hasHttps: sources.some((s) => s.url.startsWith("https://")),
        clean: sources.some((s) => !s.referrer && !s.userAgent),
        cleanHttps: sources.some((s) => !s.referrer && !s.userAgent && s.url.startsWith("https://")),
      },
    })
  })
  const channelsDoc = { ...catalog, channels: lightChannels }
  const streamsDoc = { generatedAt, streams }
  const channelsPath = path.join(OUT_DIR, "channels.json")
  const streamsPath = path.join(OUT_DIR, "streams.json")
  const metaPath = path.join(OUT_DIR, "meta.json")
  await writeFile(channelsPath, JSON.stringify(channelsDoc))
  await writeFile(streamsPath, JSON.stringify(streamsDoc))
  await writeFile(metaPath, JSON.stringify(meta))

  const kb = (n: number) => `${(n / 1024).toFixed(0)} kB`
  log("")
  log(`  channels            ${stats.channels.toLocaleString()}`)
  log(`  playable sources    ${stats.sources.toLocaleString()}`)
  log(`  countries           ${stats.countries}`)
  log(`  dropped (rtmp/srt)  ${stats.skippedUnsupportedProtocol}`)
  log(`  dropped (blocked)   ${stats.skippedBlocked}`)
  log(`  headers-only chans  ${stats.skippedHeadersOnly}`)
  log("")
  log(`  public/data/channels.json  ${kb(catalog.channels.length ? Buffer.byteLength(JSON.stringify(channelsDoc)) : 0)}`)
  log(`  public/data/streams.json   ${kb(Buffer.byteLength(JSON.stringify(streamsDoc)))}`)
  log(`  public/data/meta.json      ${kb(Buffer.byteLength(JSON.stringify(meta)))}`)
  log(`▸ Done in ${((Date.now() - started) / 1000).toFixed(1)}s`)
}

main().catch((error) => {
  console.error("✖ data:sync failed:", error instanceof Error ? error.message : error)
  process.exit(1)
})
