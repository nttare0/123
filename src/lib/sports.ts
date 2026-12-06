import { track } from "@vercel/analytics/react"

/**
 * Live sports schedule, fetched client-side from TheSportsDB's free v1 API
 * (documented free key `123`, 30 req/min).
 * https://www.thesportsdb.com/free_sports_api
 *
 * Rate-limit etiquette follows the API-Football guide the user linked:
 * cache aggressively per day, respect 429, back off progressively.
 * https://www.api-football.com/news/post/how-ratelimit-works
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
  events: SportsEvent[]
}

interface CacheShape {
  days: Record<string, DayCache>
}

const API_BASE = "https://www.thesportsdb.com/api/v1/json/123"
const CACHE_KEY = "live-tv-hub:sports"
const CACHE_TTL_MS = 30 * 60 * 1000 // refetch at most twice an hour per day
const RETRY_AFTER_429_MS = 60 * 60 * 1000 // back off a full hour on 429
const MAX_CACHED_DAYS = 14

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
    /* keep the cache bounded: drop the oldest days beyond the cap */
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

/**
 * Events for one local day. Served from cache when fresh; on network failure
 * or 429 the last known list is returned with `failed`, and the API is not
 * called again until the back-off window passes. `force` ignores both.
 */
export async function fetchDayEvents(day: string, force = false): Promise<SportsResult> {
  const cache = readCache()
  const entry = cache.days[day]

  if (!force && entry && !entry.failed && Date.now() - entry.fetchedAt < CACHE_TTL_MS) {
    return { events: entry.events, day, fromCache: true, failed: false }
  }
  if (!force && entry?.failed && Date.now() - entry.fetchedAt < RETRY_AFTER_429_MS) {
    return { events: entry.events, day, fromCache: true, failed: true }
  }

  try {
    const res = await fetch(`${API_BASE}/eventsday.php?d=${day}`, {
      headers: { Accept: "application/json" },
    })
    if (res.status === 429) {
      writeDay(day, { fetchedAt: Date.now(), failed: true, events: entry?.events ?? [] })
      return { events: entry?.events ?? [], day, fromCache: true, failed: true }
    }
    if (!res.ok) throw new Error(`sports ${res.status}`)
    const body = (await res.json()) as { events: Record<string, unknown>[] | null }
    const events = (body.events ?? [])
      .map(parseEvent)
      .filter((e): e is SportsEvent => e !== null)
      .sort((a, b) => (a.startTs ?? Infinity) - (b.startTs ?? Infinity))
    writeDay(day, { fetchedAt: Date.now(), failed: false, events })
    track("sports_loaded", {})
    return { events, day, fromCache: false, failed: false }
  } catch {
    writeDay(day, { fetchedAt: Date.now(), failed: true, events: entry?.events ?? [] })
    return { events: entry?.events ?? [], day, fromCache: true, failed: true }
  }
}

/** Today's events for the viewer's local day (used by the sidebar). */
export async function fetchTodayEvents(force = false): Promise<SportsResult> {
  return fetchDayEvents(dayKey(new Date()), force)
}
