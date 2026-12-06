import assert from "node:assert/strict"
import { FALLBACK_MOVIES, loadSpotlight, mixSpotlight, normalizeAnime, normalizeMovies, shuffleItems } from "../src/lib/spotlight.ts"
const year = new Date().getUTCFullYear()
const movie = { id: "tt1234567", name: "Recent movie", releaseInfo: String(year), poster: "https://example.com/poster.jpg", background: "https://example.com/backdrop.jpg" }
const normalized = normalizeMovies({ metas: [movie, movie,
  { ...movie, id: "tt1", releaseInfo: String(year - 5) },
  { ...movie, id: "tt2", poster: "javascript:bad", background: null },
  { ...movie, id: "bad" },
  { ...movie, id: "tt3", releaseInfo: String(year + 1) },
] })
assert.deepEqual(normalized.map((m) => m.id), ["tt3", "tt1234567"])
assert.equal(normalized[1].image, movie.background)
assert.equal(normalized[1].url, "https://www.imdb.com/title/tt1234567/")
assert.deepEqual(normalizeMovies(null), [])
assert.equal(normalizeMovies({ metas: Array.from({ length: 25 }, (_, i) => ({ ...movie, id: `tt${1000 + i}` })) }).length, 25)
assert.deepEqual(FALLBACK_MOVIES.map((m) => m.title), ["Heart of the Beast", "Resident Evil", "Godzilla Minus Zero", "Wildwood"])
for (const item of FALLBACK_MOVIES) {
  assert.ok(item.curated)
  assert.ok(item.image.startsWith("/posters/"))
}
const original = globalThis.fetch
const originalNow = Date.now
let calls = 0
try {
  globalThis.fetch = async () => { calls++; throw new Error("offline") }
  await assert.rejects(loadSpotlight())
  globalThis.fetch = async (url, options) => {
    calls++
    assert.equal(String(url), "https://cinemeta-catalogs.strem.io/top/catalog/movie/top.json")
    assert.equal(options?.credentials, "omit")
    return new Response(JSON.stringify({ metas: [movie] }))
  }
  const [first, second] = await Promise.all([loadSpotlight(), loadSpotlight()])
  assert.equal(first.length, 1)
  assert.equal(first, second)
  assert.equal(calls, 2)
  await loadSpotlight()
  assert.equal(calls, 2)
  Date.now = () => originalNow() + 31 * 60 * 1000
  await loadSpotlight()
  assert.equal(calls, 3)
} finally {
  globalThis.fetch = original
  Date.now = originalNow
}
/* --- trending anime: Kitsu shape verified live ------------------------- */

const anime = normalizeAnime({
  data: [
    { id: "7442", attributes: { canonicalTitle: "Attack on Titan", slug: "attack-on-titan", startDate: "2013-04-07",
      posterImage: { large: "https://media.kitsu.app/x/large.jpg", medium: "https://media.kitsu.app/x/medium.jpg" },
      description: "Titans rise.\n\n(Source: MAL)", nsfw: false } },
    { id: "99", attributes: { canonicalTitle: "Explicit", slug: "explicit",
      posterImage: { large: "https://media.kitsu.app/e.jpg" }, nsfw: true } },            // NSFW dropped
    { id: "7442", attributes: { canonicalTitle: "Duplicate", slug: "duplicate",
      posterImage: { large: "https://media.kitsu.app/d.jpg" } } },                        // dedupe
    { id: "5", attributes: { canonicalTitle: "NoSlug",
      posterImage: { large: "https://media.kitsu.app/n.jpg" } } },                        // no slug → skip
    { id: "6", attributes: { canonicalTitle: "Insecure", slug: "insecure",
      posterImage: { large: "http://media.kitsu.app/i.jpg" } } },                         // http → skip
    { id: "7", attributes: { titles: { en: "Fallback Title" }, slug: "fallback-title",
      posterImage: { medium: "https://media.kitsu.app/f.jpg" } } },                       // title/poster fallbacks
  ],
})
assert.equal(anime.length, 2)
assert.deepEqual(anime.map((a) => a.id), ["kitsu-7442", "kitsu-7"])
assert.equal(anime[0].kind, "Anime")
assert.equal(anime[0].title, "Attack on Titan")
assert.equal(anime[0].year, 2013)
assert.equal(anime[0].url, "https://kitsu.io/anime/attack-on-titan/")
assert.equal(anime[0].description, "Titans rise. (Source: MAL)")
assert.equal(anime[1].title, "Fallback Title")
assert.equal(anime[1].image, "https://media.kitsu.app/f.jpg")
assert.equal(anime[1].year, undefined)
assert.deepEqual(normalizeAnime(null), [])
assert.deepEqual(normalizeAnime({ data: "nope" }), [])

/* --- auto-ordering: shuffle and mix ------------------------------------- */

const pool = [1, 2, 3, 4, 5, 6]
const shuffled = shuffleItems(pool)
assert.deepEqual([...pool], [1, 2, 3, 4, 5, 6])           // input untouched
assert.notStrictEqual(shuffled, pool)
assert.deepEqual(shuffled.toSorted((a, b) => a - b), pool) // same members
const zeroRandom = () => 0 // deterministic rng → deterministic order
assert.deepEqual(shuffleItems(pool, zeroRandom), [2, 3, 4, 5, 6, 1])

const movies = normalizeMovies({ metas: [{ id: "tt1", name: "M", releaseInfo: "2026", poster: "https://img/m.jpg" }] })
const mixed = mixSpotlight(movies, anime, Math.random)
assert.equal(mixed.length, movies.length + anime.length)
assert.ok(mixed.some((m) => m.kind === "Movie"))
assert.ok(mixed.some((m) => m.kind === "Anime"))
assert.equal(new Set(mixed.map((m) => m.id)).size, mixed.length) // no duplicates
assert.deepEqual(mixSpotlight([], [], zeroRandom), [])
assert.equal(mixSpotlight(movies, [], zeroRandom).length, movies.length) // anime failing → movies only

console.log("Spotlight: filtering, deduplication, safe URLs, retry, shared requests and cache expiry passed.")
console.log("Spotlight: trending anime parsing, NSFW filtering and auto-order mixing passed.")
