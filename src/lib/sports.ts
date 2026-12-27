import { track } from "@vercel/analytics/react"

/**
 * Live sports schedule, fetched client-side from TheSportsDB's free v1 API
 * (documented free key `123`).
 * https://www.thesportsdb.com/free_sports_api
 *
 * The free key returns at most 3 events per call and the unfiltered day call
 * favours a single sport, so one day is assembled from many calls: the plain
 * day call plus one call per sport (each capped at 3). Calls run through a
 * rate-limited queue (max 20 per 65s, under the documented 30 req/min free
 * limit, per the API-Football rate-limit guide) and results are cached per
 * day. https://www.api-football.com/news/post/how-ratelimit-works
 */

export interface SportsEvent {
  id: string
  sport: string
  league: string
  leagueBadge: string | null
  title: string
  home: string | null
  away: string | null
  /** epoch ms (UTC), null when the API gave no parseable time */
  startTs: number | null
  status: string
  homeScore: number | null
  awayScore: number | null
  video: string | null
}

interface DayCache {
  fetchedAt: number
  failed: boolean
  /** merged multi-sport list (null until the first fetch completes) */
  events: SportsEvent[] | null
  /** cheap unfiltered top-of-day list, available before the full pass */
  preview: SportsEvent[]
  /** which sports the merged list covers; null = the full SPORT_FILTERS set */
  sports: string[] | null
  /** whether the highlight feed has been merged into this cached list */
  highlightsFetched?: boolean
}

interface CacheShape {
  days: Record<string, DayCache>
}

const API_BASE = "https://www.thesportsdb.com/api/v1/json/123"
const CACHE_KEY = "live-tv-hub:sports"
const CACHE_TTL_MS = 30 * 60 * 1000 // refetch at most twice an hour per day
const RETRY_AFTER_429_MS = 60 * 60 * 1000 // back off a full hour on 429
const MAX_CACHED_DAYS = 14

/**
 * Sports queried per day (TheSportsDB `strSport` values). Each call brings up
 * to 3 events of that sport, so this list is what "other sports" can show —
 * anything the free API provides for these sports appears.
 */
export const SPORT_FILTERS = [
  "Soccer",
  "Basketball",
  "American Football",
  "Baseball",
  "Ice Hockey",
  "Tennis",
  "Golf",
  "Rugby",
  "Cricket",
  "Motorsport",
  "Fighting",
  "Boxing",
  "MMA",
  "Cycling",
  "Volleyball",
]

/** Sports fetched for every day of the week view (rate-limit budget). */
export const WEEK_SPORTS = [
  "Soccer",
  "Basketball",
  "American Football",
  "Baseball",
  "Ice Hockey",
  "Tennis",
  "Motorsport",
  "Fighting",
]

/* --- rate-limited fetch queue ------------------------------------------ */
/* The free key allows ~30 requests/minute; stay well under it. */

const MAX_PER_WINDOW = 20
const WINDOW_MS = 65_000
let windowStart = 0
let windowUsed = 0

async function acquireSlot(): Promise<void> {
  while (true) {
    const now = Date.now()
    if (now - windowStart >= WINDOW_MS) {
      windowStart = now
      windowUsed = 0
    }
    if (windowUsed < MAX_PER_WINDOW) {
      windowUsed++
      return
    }
    await new Promise((resolve) => setTimeout(resolve, windowStart + WINDOW_MS - now + 50))
  }
}

async function apiFetch(path: string): Promise<Response> {
  await acquireSlot()
  // A hung request must not hold a rate-limit slot — fail and let the
  // day-level `failed` handling offer a retry.
  return fetch(`${API_BASE}/${path}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  })
}

/* --- pure helpers ------------------------------------------------------- */

/** Local calendar day key (the schedule is per-day). */
export function dayKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/** Calendar arithmetic on a day key ("2026-11-30", +1) → "2026-12-01". */
export function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number)
  return dayKey(new Date(y, m - 1, d + delta))
}

/** The Monday→Sunday day keys of the week containing `day`. */
export function weekDays(day: string): string[] {
  const [y, m, d] = day.split("-").map(Number)
  const date = new Date(y, m - 1, d)
  const mondayOffset = (date.getDay() + 6) % 7 // getDay: Sun=0 → Mon=0..Sun=6
  const monday = new Date(y, m - 1, d - mondayOffset)
  return Array.from({ length: 7 }, (_, i) => dayKey(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)))
}

/** Merge per-sport results: dedupe by id, sort by kickoff. */
export function mergeSportEvents(lists: SportsEvent[][]): SportsEvent[] {
  const byId = new Map<string, SportsEvent>()
  for (const list of lists) {
    for (const event of list) {
      const existing = byId.get(event.id)
      if (!existing) {
        byId.set(event.id, event)
      } else if (!existing.video && event.video) {
        // A schedule row and a highlight row can describe the same match.
        // Keep the schedule details and fill in the playable video.
        byId.set(event.id, { ...existing, video: event.video })
      }
    }
  }
  return [...byId.values()].sort((a, b) => (a.startTs ?? Infinity) - (b.startTs ?? Infinity))
}

/** Parse one raw TheSportsDB event (shape verified against the live API). */
export function parseEvent(raw: Record<string, unknown>): SportsEvent | null {
  const id = String(raw.idEvent ?? "")
  const title = String(raw.strEvent ?? "").trim()
  if (!id || !title) return null

  const dateEvent = String(raw.dateEvent ?? "")
  const timeUtc = String(raw.strTime ?? "")
  let startTs: number | null = null
  if (dateEvent) {
    const parsed = Date.parse(`${dateEvent}T${timeUtc || "00:00:00"}Z`)
    if (!Number.isNaN(parsed)) startTs = parsed
  }

  const score = (v: unknown): number | null => {
    const n = Number(v)
    return v === null || v === undefined || Number.isNaN(n) ? null : n
  }

  return {
    id,
    sport: String(raw.strSport ?? ""),
    league: String(raw.strLeague ?? ""),
    leagueBadge: (raw.strLeagueBadge as string | null) ?? null,
    title,
    home: (raw.strHomeTeam as string | null) ?? null,
    away: (raw.strAwayTeam as string | null) ?? null,
    startTs,
    status: String(raw.strStatus ?? ""),
    homeScore: score(raw.intHomeScore),
    awayScore: score(raw.intAwayScore),
    video: (raw.strVideo as string | null) || null,
  }
}

/**
 * The highlights feed has a smaller shape than the schedule feed. Keep the
 * match identity and video, while leaving unknown schedule fields empty so
 * it can be merged with a normal event by id.
 */
export function parseHighlight(raw: Record<string, unknown>): SportsEvent | null {
  const id = String(raw.idEvent ?? "")
  const title = String(raw.strEvent ?? "").trim()
  if (!id || !title) return null
  return {
    id,
    sport: String(raw.strSport ?? ""),
    league: String(raw.strLeague ?? ""),
    leagueBadge: null,
    title,
    home: null,
    away: null,
    startTs: null,
    status: "",
    homeScore: null,
    awayScore: null,
    video: (raw.strVideo as string | null) || null,
  }
}

/** "14:30" in the viewer's local time, or "—" when unknown. */
export function formatKickoff(startTs: number | null): string {
  if (startTs === null) return "—"
  return new Date(startTs).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
}

export interface SportsResult {
  events: SportsEvent[]
  day: string
  fromCache: boolean
  failed: boolean
}

/* --- per-day cache ------------------------------------------------------ */

function readCache(): CacheShape {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CacheShape>
      return { days: parsed.days ?? {} }
    }
  } catch {
    /* corrupt or unavailable storage — start fresh */
  }
  return { days: {} }
}

function writeDay(day: string, entry: DayCache) {
  try {
    const cache = readCache()
    cache.days[day] = entry
    const keys = Object.keys(cache.days)
    if (keys.length > MAX_CACHED_DAYS) {
      keys
        .sort((a, b) => cache.days[a].fetchedAt - cache.days[b].fetchedAt)
        .slice(0, keys.length - MAX_CACHED_DAYS)
        .forEach((k) => delete cache.days[k])
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    /* storage full — we simply refetch next time */
  }
}

/* --- in-flight dedupe (sidebar + page share one request per day) -------- */

const inflightFull = new Map<string, Promise<SportsResult>>()
const inflightPreview = new Map<string, Promise<SportsResult>>()

/** Does the cached merge already cover the wanted sports? */
function covers(cached: DayCache, wanted: string[]): boolean {
  if (cached.sports === null) return true
  return wanted.every((s) => cached.sports!.includes(s))
}

async function fetchJson<T = { events: Record<string, unknown>[] | null }>(path: string): Promise<T | null> {
  try {
    const res = await apiFetch(path)
    if (res.status === 429) throw new Error("429")
    if (!res.ok) throw new Error(`sports ${res.status}`)
    return (await res.json()) as T
  } catch {
    return null
  }
}

function parseList(body: { events: Record<string, unknown>[] | null } | null): SportsEvent[] {
  return (body?.events ?? []).map(parseEvent).filter((e): e is SportsEvent => e !== null)
}

function parseHighlights(body: { tvhighlights: Record<string, unknown>[] | null } | null): SportsEvent[] {
  return (body?.tvhighlights ?? []).map(parseHighlight).filter((e): e is SportsEvent => e !== null)
}

/**
 * Cheap first pass: the unfiltered day call (3 events, whichever sport the
 * API surfaces first). Cached as the day's preview; superseded by the full
 * multi-sport pass.
 */
export function fetchDayPreview(day: string): Promise<SportsResult> {
  const cached = readCache().days[day]
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return Promise.resolve({
      events: cached.events ?? cached.preview,
      day,
      fromCache: true,
      failed: cached.failed,
    })
  }
  const existing = inflightPreview.get(day) ?? inflightFull.get(day)
  if (existing) return existing

  const promise = (async (): Promise<SportsResult> => {
    const body = await fetchJson(`eventsday.php?d=${day}`)
    const preview = parseList(body)
    const failed = body === null
    const prev = readCache().days[day]
    writeDay(day, {
      fetchedAt: failed ? (prev?.fetchedAt ?? Date.now()) : Date.now(),
      failed,
      events: prev?.events ?? null,
      preview,
      sports: prev?.sports ?? null,
      highlightsFetched: prev?.highlightsFetched ?? false,
    })
    return { events: preview, day, fromCache: false, failed }
  })()
  inflightPreview.set(day, promise)
  promise.finally(() => inflightPreview.delete(day))
  return promise
}

/**
 * Merged multi-sport pass for one day: the unfiltered top-of-day call plus
 * one call per requested sport (the free key caps each at 3 results), merged,
 * deduped and sorted. Repeated calls accumulate sport coverage in the cache.
 * Pass `sports` (e.g. WEEK_SPORTS) for a cheaper subset.
 */
export function fetchDayEvents(day: string, force = false, sports: string[] = SPORT_FILTERS): Promise<SportsResult> {
  const cached = readCache().days[day]
  if (!force && cached?.events && cached.highlightsFetched === true && covers(cached, sports) && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return Promise.resolve({ events: cached.events, day, fromCache: true, failed: false })
  }
  if (!force && cached?.failed && cached.highlightsFetched !== undefined && Date.now() - cached.fetchedAt < RETRY_AFTER_429_MS) {
    return Promise.resolve({ events: cached.events ?? cached.preview, day, fromCache: true, failed: true })
  }
  const key = `${day}|${sports.join(",")}`
  const existing = inflightFull.get(key)
  if (existing) return existing

  const promise = (async (): Promise<SportsResult> => {
    /* Start the highlight lookup alongside the schedule preview. */
    const highlightPromise = fetchJson<{ tvhighlights: Record<string, unknown>[] | null }>(
      `eventshighlights.php?d=${day}`,
    )
    /* the unfiltered call surfaces sports outside the filter list (3 results) */
    const previewResult = await fetchDayPreview(day)
    const fresh = cached && !cached.failed && Date.now() - cached.fetchedAt < CACHE_TTL_MS
    const wanted = sports.filter((s) => !fresh || !covers(cached!, [s]))
    const [highlightBody, bodies] = await Promise.all([
      highlightPromise,
      Promise.all(
        wanted.map((s) => fetchJson(`eventsday.php?d=${day}&s=${encodeURIComponent(s)}`)),
      ),
    ])
    const anyOk = bodies.some((b) => b !== null) || !previewResult.failed || highlightBody !== null
    const events = mergeSportEvents([
      previewResult.events,
      ...(cached?.events ? [cached.events] : []),
      parseHighlights(highlightBody),
      ...bodies.map(parseList),
    ])
    writeDay(day, {
      fetchedAt: Date.now(),
      failed: !anyOk,
      events: anyOk ? events : (cached?.events ?? null),
      preview: previewResult.events.length > 0 ? previewResult.events : (cached?.preview ?? []),
      sports: anyOk
        ? [...new Set([...(cached?.sports ?? []), ...wanted])]
        : (cached?.sports ?? null),
      highlightsFetched: highlightBody !== null,
    })
    if (anyOk) track("sports_loaded", {})
    return { events, day, fromCache: false, failed: !anyOk }
  })()
  inflightFull.set(key, promise)
  promise.finally(() => inflightFull.delete(key))
  return promise
}

/** Today's full multi-sport list (used by the sidebar). */
export async function fetchTodayEvents(force = false): Promise<SportsResult> {
  return fetchDayEvents(dayKey(new Date()), force)
}
