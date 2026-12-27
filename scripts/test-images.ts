/**
 * Image URL shrinking + source-stats fallbacks (no network needed).
 */
import assert from "node:assert/strict"

import { isPlayable, sourceStats } from "../src/lib/collections"
import { isListable } from "../src/lib/search"
import type { Channel } from "../src/lib/iptv/types"
import { shrunkLogo } from "../src/lib/format"

// --- shrunkLogo -----------------------------------------------------------

// imgur: attach the 320px thumbnail suffix.
assert.equal(
  shrunkLogo("https://i.imgur.com/R7FCaB5.png"),
  "https://i.imgur.com/R7FCaB5m.png",
)
assert.equal(
  shrunkLogo("https://i.imgur.com/8mAJuut.jpeg"),
  "https://i.imgur.com/8mAJuutm.jpeg",
)

// wikimedia thumbs: cap big rasterisations at 256px.
assert.equal(
  shrunkLogo("https://upload.wikimedia.org/wikipedia/commons/thumb/5/52/AXN_logo.svg/960px-AXN_logo.svg.png"),
  "https://upload.wikimedia.org/wikipedia/commons/thumb/5/52/AXN_logo.svg/256px-AXN_logo.svg.png",
)

// Already-small thumbs and non-thumb URLs pass through untouched.
assert.equal(
  shrunkLogo("https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/X.png/128px-X.png"),
  "https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/X.png/128px-X.png",
)
assert.equal(
  shrunkLogo("https://upload.wikimedia.org/wikipedia/commons/2/29/WFTV_logo.svg"),
  "https://upload.wikimedia.org/wikipedia/commons/2/29/WFTV_logo.svg",
)

// Unknown hosts and empties are safe.
assert.equal(shrunkLogo("https://static.example.com/logo.png"), "https://static.example.com/logo.png")
assert.equal(shrunkLogo(undefined), undefined)

// --- sourceStats fallbacks ------------------------------------------------

const channel = (sources: Channel["sources"], srcStats?: Channel["srcStats"]): Channel => ({
  id: "x.xx",
  name: "X",
  country: "XX",
  categories: [],
  languages: [],
  sources,
  srcStats,
})

// Precomputed stats win (light catalog before streams.json merges).
const precomputed = channel(
  [],
  { count: 4, topQuality: "1080p", hasHttps: true, clean: true, cleanHttps: true },
)
assert.deepEqual(sourceStats(precomputed), { count: 4, topQuality: "1080p", hasHttps: true, clean: true, cleanHttps: true })
assert.equal(isPlayable(precomputed), true)
assert.equal(isListable(precomputed, true), true)

// Without them, derive from the sources themselves (tests, full catalog).
const derived = channel([
  { url: "https://a.example/live.m3u8", quality: "720p" },
  { url: "http://b.example/live.m3u8", referrer: true },
])
assert.equal(sourceStats(derived).count, 2)
assert.equal(sourceStats(derived).topQuality, "720p")
assert.equal(sourceStats(derived).hasHttps, true)
assert.equal(sourceStats(derived).cleanHttps, true)
assert.equal(isPlayable(derived), true)

// A channel with zero sources is never listable, stats or not.
assert.equal(isListable(channel([]), false), false)

const headersOnly = channel([{ url: "https://a.example/live.m3u8", userAgent: true }])
assert.equal(isPlayable(headersOnly), false)

// Listing must agree with the player's secure-context source filtering. In
// particular, an HTTP-only radio station is not playable on an HTTPS page.
const radio = (sources: Channel["sources"]): Channel => ({ ...channel(sources), categories: ["radio"] })
const httpRadio = radio([{ url: "http://a.example/radio" }])
const httpsHeaderRadio = radio([{ url: "https://a.example/radio", referrer: true }])
Object.defineProperty(globalThis, "window", { value: { isSecureContext: true }, configurable: true })
assert.equal(isListable(httpRadio, true), false)
assert.equal(isListable(httpRadio, false), false)
assert.equal(isListable(httpsHeaderRadio, true), false)
assert.equal(isListable(httpsHeaderRadio, false), true)
Object.defineProperty(globalThis, "window", { value: { isSecureContext: false }, configurable: true })
assert.equal(isListable(httpRadio, true), true)

console.log("test-images: ok")
