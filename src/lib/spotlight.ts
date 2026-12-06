export interface SpotlightItem {
  id: string
  title: string
  /** Release year only: the catalog may not provide an exact release date. */
  year?: number
  curated?: boolean
  image: string
  /** Tile/mobile-sized variant when the host exposes one; feeds `srcset`. */
  imageSmall?: string
  url: string
  description?: string
  kind: "Movie" | "Anime"
}

function imageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  try { return new URL(value).protocol === "https:" ? value : null } catch { return null }
}

export function normalizeMovies(data: unknown, now = new Date()): SpotlightItem[] {
  const metas = (data as { metas?: unknown } | null)?.metas
  if (!Array.isArray(metas)) return []
  const seen = new Set<string>()
  return metas.flatMap((movie): SpotlightItem[] => {
    if (!movie || typeof movie !== "object") return []
    const id = movie.imdb_id ?? movie.id
    const year = Number(String(movie.releaseInfo ?? movie.year ?? "").match(/^\d{4}/)?.[0])
    const image = imageUrl(movie.background) ?? imageUrl(movie.poster)
    if (typeof id !== "string" || !/^tt\d+$/.test(id) || seen.has(id) ||
        typeof movie.name !== "string" || !movie.name.trim() || !image ||
        !year || year < now.getUTCFullYear() - 1 || year > now.getUTCFullYear() + 1) return []
    seen.add(id)
    return [{ id, title: movie.name.trim(), year, image,
      imageSmall: image.includes("/background/medium/") ? image.replace("/background/medium/", "/background/small/") : undefined,
      url: `https://www.imdb.com/title/${id}/`,
      description: typeof movie.description === "string" ? movie.description.replace(/<[^>]*>/g, " ").trim() : undefined,
      kind: "Movie" }]
  }).sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
}

let cached: { expires: number; items: SpotlightItem[] } | undefined
let pending: Promise<SpotlightItem[]> | undefined

/** Public Cinemeta metadata only: no key, server, embeds or playback sources. */
export function loadSpotlight(): Promise<SpotlightItem[]> {
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.items)
  if (pending) return pending
  pending = fetch("https://cinemeta-catalogs.strem.io/top/catalog/movie/top.json", {
    signal: AbortSignal.timeout(12000),
    credentials: "omit",
  }).then(async (response) => {
    if (!response.ok) throw new Error("Movie catalog unavailable")
    const items = normalizeMovies(await response.json())
    if (!items.length) throw new Error("No recent movies available")
    cached = { expires: Date.now() + 30 * 60 * 1000, items }
    return items
  }).finally(() => { pending = undefined })
  return pending
}

/**
 * Trending anime from Kitsu's free public API (no key), parsed to the same
 * shape as movies. NSFW entries are dropped. Shape verified live against
 * https://kitsu.io/api/edge/trending/anime.
 */
export function normalizeAnime(data: unknown): SpotlightItem[] {
  const rows = (data as { data?: unknown } | null)?.data
  if (!Array.isArray(rows)) return []
  const seen = new Set<string>()
  return rows.flatMap((row): SpotlightItem[] => {
    const entry = row as { id?: unknown; attributes?: Record<string, unknown> }
    const attrs = entry?.attributes
    if (!attrs || typeof attrs !== "object") return []
    const id = typeof entry.id === "string" ? entry.id : ""
    const titles = (attrs.titles ?? {}) as Record<string, unknown>
    const title =
      (typeof attrs.canonicalTitle === "string" && attrs.canonicalTitle.trim()) ||
      (typeof titles.en === "string" && titles.en.trim()) ||
      ""
    const slug = typeof attrs.slug === "string" ? attrs.slug : ""
    const posters = (attrs.posterImage ?? {}) as Record<string, unknown>
    const image = imageUrl(posters.large) ?? imageUrl(posters.medium) ?? imageUrl(posters.original)
    if (!id || seen.has(id) || !title || !slug || !image || attrs.nsfw === true) return []
    seen.add(id)
    const year = Number(String(attrs.startDate ?? "").match(/^\d{4}/)?.[0]) || undefined
    const raw = typeof attrs.description === "string" ? attrs.description
      : typeof attrs.synopsis === "string" ? attrs.synopsis : ""
    const small = image.replace(/\/(?:large|original)\./, "/small.")
    return [{
      id: `kitsu-${id}`, title, year, image,
      imageSmall: small !== image ? small : undefined,
      url: `https://kitsu.io/anime/${encodeURIComponent(slug)}/`,
      description: raw ? raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : undefined,
      kind: "Anime",
    }]
  })
}

/** Fisher-Yates shuffle — the spotlight order should never repeat predictably. */
export function shuffleItems<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = out[i]
    out[i] = out[j]
    out[j] = swap
  }
  return out
}

/** Mix movies and anime into one auto-ordered rotation (either can come first). */
export function mixSpotlight(
  movies: SpotlightItem[],
  anime: SpotlightItem[],
  random: () => number = Math.random,
): SpotlightItem[] {
  return shuffleItems([...movies, ...anime], random)
}

/* --- trending anime loader (same cache discipline as movies) ------------ */

let cachedAnime: { expires: number; items: SpotlightItem[] } | undefined
let pendingAnime: Promise<SpotlightItem[]> | undefined

/** Public Kitsu metadata only: no key, server, embeds or playback sources. */
export function loadAnime(): Promise<SpotlightItem[]> {
  if (cachedAnime && cachedAnime.expires > Date.now()) return Promise.resolve(cachedAnime.items)
  if (pendingAnime) return pendingAnime
  pendingAnime = fetch("https://kitsu.io/api/edge/trending/anime", {
    signal: AbortSignal.timeout(12000),
    credentials: "omit",
  }).then(async (response) => {
    if (!response.ok) throw new Error("Anime catalog unavailable")
    const items = normalizeAnime(await response.json())
    if (!items.length) throw new Error("No trending anime available")
    cachedAnime = { expires: Date.now() + 30 * 60 * 1000, items }
    return items
  }).finally(() => { pendingAnime = undefined })
  return pendingAnime
}

/** Bundled original title artwork remains available when the network is offline. */
export const FALLBACK_MOVIES: SpotlightItem[] = [
  ["heart-of-the-beast", "Heart of the Beast"],
  ["resident-evil", "Resident Evil"],
  ["godzilla-minus-zero", "Godzilla Minus Zero"],
  ["wildwood", "Wildwood"],
].map(([slug, title]) => ({
  id: `curated-${slug}`, title, image: `/posters/${slug}.svg`, kind: "Movie", curated: true,
  url: `https://www.imdb.com/find/?q=${encodeURIComponent(title)}`,
  description: "A curated movie pick. Check title details for release and availability information.",
}))
