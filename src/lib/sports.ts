import { track } from "@vercel/analytics/react"

/**
 * Live sports schedule in the sidebar, fetched client-side from TheSportsDB's
 * free v1 API (documented free key `123`, 30 req/min).
 * https://www.thesportsdb.com/free_sports_api
 *
 * Rate-limit etiquette follows the API-Football guide the user linked:
 * cache aggressively, respect 429, back off progressively.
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

interface CacheShape {
  day: string
  fetchedAt: number
  failed: boolean
  events: SportsEvent[]
}

const API_BASE = "https://www.thesportsdb.com/api/v1/json/123"
const CACHE_KEY = "live-tv-hub:sports"
const CACHE_TTL_MS = 30 * 60 * 1000 // refetch at most twice an hour
const RETRY_AFTER_429_MS = 60 * 60 * 1000 // back off a full hour on 429

/** Local calendar day key (the schedule is per-day). */
export function dayKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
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

function readCache(): CacheShape | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as CacheShape) : null
  } catch {
    return null
  }
}

function writeCache(cache: CacheShape) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    /* storage full — we simply refetch next time */
  }
}

function markFailure(day: string, events: SportsEvent[]) {
  writeCache({ day, fetchedAt: Date.now(), failed: true, events })
}

/**
 * Today's events for the viewer's local day. Served from cache when fresh;
 * on network failure or 429 the last known list is returned with `failed`,
 * and the API is not called again until the back-off window passes.
 * Pass `force` to ignore cache/back-off (manual retry button).
 */
export async function fetchTodayEvents(force = false): Promise<SportsResult> {
  const day = dayKey(new Date())
  const cache = readCache()

  if (!force && cache && cache.day === day && !cache.failed && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return { events: cache.events, day, fromCache: true, failed: false }
  }
  if (!force && cache?.failed && Date.now() - cache.fetchedAt < RETRY_AFTER_429_MS) {
    return { events: cache.events, day, fromCache: true, failed: true }
  }

  try {
    const res = await fetch(`${API_BASE}/eventsday.php?d=${day}`, {
      headers: { Accept: "application/json" },
    })
    if (res.status === 429) {
      markFailure(day, cache?.events ?? [])
      return { events: cache?.events ?? [], day, fromCache: true, failed: true }
    }
    if (!res.ok) throw new Error(`sports ${res.status}`)
    const body = (await res.json()) as { events: Record<string, unknown>[] | null }
    const events = (body.events ?? [])
      .map(parseEvent)
      .filter((e): e is SportsEvent => e !== null)
      .sort((a, b) => (a.startTs ?? Infinity) - (b.startTs ?? Infinity))
    writeCache({ day, fetchedAt: Date.now(), failed: false, events })
    track("sports_loaded", {})
    return { events, day, fromCache: false, failed: false }
  } catch {
    markFailure(day, cache?.events ?? [])
    return { events: cache?.events ?? [], day, fromCache: true, failed: true }
  }
}
