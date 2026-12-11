/**
 * Uptime probe — run by .github/workflows/uptime.yml every 10 minutes.
 *
 * Checks the real Vunta services and records the outcome into the rolling
 * history at public/data/uptime.json (kept on the `uptime` data branch so
 * probe commits never trigger site builds). Node 22, no dependencies.
 *
 *   node scripts/uptime-probe.mjs
 */
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const HISTORY = path.join(ROOT, "public/data/uptime.json")
const SITE = "https://zepvi.vercel.app"
const INTERVAL_MINUTES = 10
const KEEP_DAYS = 100
const MAX_EVENTS_PER_DAY = 10

/** One recorded check: mutates today's DayRecord for the service. */
export function recordCheck(doc, name, ok, note, date = new Date()) {
  doc.intervalMinutes = INTERVAL_MINUTES
  doc.services ??= {}
  const byDay = (doc.services[name] ??= {})
  const day = date.toISOString().slice(0, 10)
  const record = (byDay[day] ??= { checks: 0, fails: 0 })
  record.checks += 1
  if (!ok) {
    record.fails += 1
    record.events ??= []
    if (record.events.length < MAX_EVENTS_PER_DAY) {
      const time = date.toISOString().slice(11, 16)
      record.events.push(note ? [time, note] : [time])
    }
  }
  return record
}

/** Drop history older than KEEP_DAYS and any service with nothing left. */
export function trimHistory(doc, date = new Date()) {
  const cutoff = new Date(date.getTime() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)
  for (const [name, byDay] of Object.entries(doc.services ?? {})) {
    for (const day of Object.keys(byDay)) {
      if (day < cutoff) delete byDay[day]
    }
    if (Object.keys(byDay).length === 0) delete doc.services[name]
  }
}

async function probeWebApp() {
  const res = await fetch(`${SITE}/`, { signal: AbortSignal.timeout(15_000) })
  const body = await res.text()
  return res.ok && body.includes("Vunta")
    ? { ok: true }
    : { ok: false, note: `HTTP ${res.status}` }
}

async function probeCountryLookup() {
  const res = await fetch(`${SITE}/api/country`, { signal: AbortSignal.timeout(15_000) })
  const json = await res.json()
  return res.ok && Object.hasOwn(json, "country")
    ? { ok: true }
    : { ok: false, note: `HTTP ${res.status}` }
}

async function probeCatalog() {
  // Read the body instead of trusting content-length: HEAD responses can
  // omit that header when the edge compresses on the fly, which would
  // count as "0 bytes" and fail a perfectly healthy catalog.
  const res = await fetch(`${SITE}/data/channels.json`, { signal: AbortSignal.timeout(30_000) })
  const body = res.ok ? await res.text() : ""
  const length = body.length || Number(res.headers.get("content-length") ?? 0)
  return res.ok && length > 1_000_000
    ? { ok: true }
    : { ok: false, note: `HTTP ${res.status}, ${length} bytes` }
}

/** A sample of real TV + radio streams: at least half must answer. */
async function probeStreams() {
  const res = await fetch(`${SITE}/data/streams.json`, { signal: AbortSignal.timeout(30_000) })
  const doc = await res.json()
  const entries = Object.entries(doc.streams ?? {})
  const tv = entries.filter(([id]) => !id.endsWith(".radio")).map(([, e]) => e.sources?.[0]?.url)
  const radio = entries.filter(([id]) => id.endsWith(".radio")).map(([, e]) => e.sources?.[0]?.url)
  // Rotate the sample so one dead broadcaster never sticks to the status page.
  const slot = Math.floor(Date.now() / (INTERVAL_MINUTES * 60_000))
  const pick = (pool, k) => pool[(slot + k) % pool.length]
  const urls = [pick(tv, 0), pick(tv, 1), pick(radio, 0), pick(radio, 1)].filter(Boolean)

  let answered = 0
  const notes = []
  for (const url of urls) {
    try {
      const head = await fetch(url, {
        method: "GET",
        headers: { Range: "bytes=0-0" },
        signal: AbortSignal.timeout(10_000),
      })
      await head.body?.cancel()
      if (head.ok || head.status === 206) answered += 1
      else notes.push(String(head.status))
    } catch (err) {
      notes.push(err instanceof Error ? err.message.slice(0, 60) : "error")
    }
  }
  return answered * 2 >= urls.length
    ? { ok: true }
    : { ok: false, note: `${answered}/${urls.length} streams answered (${notes[0] ?? ""})` }
}

const SERVICES = [
  ["Web app", probeWebApp],
  ["Country lookup", probeCountryLookup],
  ["Catalog", probeCatalog],
  ["Streams", probeStreams],
]

async function main() {
  const doc = JSON.parse(await readFile(HISTORY, "utf8").catch(() => "{}"))
  const now = new Date()
  for (const [name, probe] of SERVICES) {
    let outcome
    try {
      outcome = await probe()
    } catch (err) {
      outcome = { ok: false, note: err instanceof Error ? err.message.slice(0, 60) : "error" }
    }
    recordCheck(doc, name, outcome.ok, outcome.note, now)
    console.log(`${outcome.ok ? "ok  " : "FAIL"} ${name}${outcome.note ? ` — ${outcome.note}` : ""}`)
  }
  trimHistory(doc, now)
  doc.generatedAt = now.toISOString()
  await writeFile(HISTORY, `${JSON.stringify(doc)}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main()
}
