import assert from "node:assert/strict"
import { selectHeaderFallbacks, selectSources, sourceWarnings, unavailableSourceNote } from "../src/lib/playback.ts"
import type { Channel } from "../src/lib/iptv/types.ts"
import { documentPlayerRect } from "../src/lib/player-layout.ts"
import { assessConnection } from "../src/lib/network.ts"
const channel = { id: "test", name: "Test", country: "RW", categories: [], languages: [], sources: [
  { url: "https://example.com/live.m3u8", labels: ["Geo-blocked", "Not 24/7"], referrer: false, userAgent: false },
  { url: "http://example.com/live.m3u8", labels: [], referrer: false, userAgent: false },
  { url: "https://example.com/headers.m3u8", labels: [], referrer: true, userAgent: false },
] } as Channel
Object.defineProperty(globalThis, "window", { value: { isSecureContext: true }, configurable: true })
assert.equal(selectSources(channel, true).length, 1)
assert.equal(selectSources(channel, false).length, 2)
assert.deepEqual(
  selectHeaderFallbacks(channel, selectSources(channel, true)).map((source) => source.url),
  ["https://example.com/headers.m3u8"],
)
const mixedHeaderChannel = {
  ...channel,
  sources: [...channel.sources, { url: "http://example.com/header-http.m3u8", referrer: true }],
} as Channel
assert.deepEqual(
  selectHeaderFallbacks(mixedHeaderChannel, selectSources(mixedHeaderChannel, true)).map((source) => source.url),
  ["https://example.com/headers.m3u8"],
)
assert.equal(selectSources({ ...channel, sources: [channel.sources[1]] }, true).length, 0)
Object.defineProperty(globalThis, "window", { value: { isSecureContext: false }, configurable: true })
assert.equal(selectSources(channel, true).length, 2)
assert.deepEqual(
  selectHeaderFallbacks(channel, selectSources(channel, true)).map((source) => source.url),
  ["https://example.com/headers.m3u8"],
)

// Radio uses the same secure-browser rules as TV, while its catalog entry and
// original source array remain untouched.
const radio = {
  ...channel,
  id: "radio-test",
  categories: ["radio"],
  sources: [
    { url: "http://example.com/radio", labels: [] },
    { url: "https://example.com/radio", labels: [] },
    { url: "https://example.com/radio-header", referrer: true, labels: [] },
  ],
} as Channel
const originalRadioUrls = radio.sources.map((source) => source.url)
Object.defineProperty(globalThis, "window", { value: { isSecureContext: true }, configurable: true })
assert.deepEqual(selectSources(radio, true).map((source) => source.url), ["https://example.com/radio"])
assert.deepEqual(selectSources(radio, false).map((source) => source.url), [
  "https://example.com/radio",
  "https://example.com/radio-header",
])
assert.deepEqual(radio.sources.map((source) => source.url), originalRadioUrls)

const httpOnlyRadio = { ...radio, sources: [{ url: "http://example.com/radio-only", labels: [] }] } as Channel
assert.equal(selectSources(httpOnlyRadio, true).length, 0)
assert.match(unavailableSourceNote(httpOnlyRadio, true), /No secure browser-playable link/)
assert.ok(sourceWarnings(httpOnlyRadio.sources[0]).includes("insecure (http)"))

const headerOnly = {
  ...channel,
  sources: [{ url: "https://example.com/header-only", referrer: true, labels: [] }],
} as Channel
assert.match(unavailableSourceNote(headerOnly, true), /custom request headers/)

Object.defineProperty(globalThis, "window", { value: { isSecureContext: false }, configurable: true })
assert.deepEqual(selectSources(radio, true).map((source) => source.url), [
  "https://example.com/radio",
  "http://example.com/radio",
])

// Theater uses document coordinates: scrolling changes the viewport measurement,
// but the absolute page-slot rectangle remains anchored to the same document box.
const theaterSlot = { top: 73, left: 16, width: 1330, height: 748.125 }
assert.deepEqual(documentPlayerRect(theaterSlot, 0, 0), theaterSlot)
assert.deepEqual(
  documentPlayerRect({ ...theaterSlot, top: -227 }, 0, 300),
  theaterSlot,
)
assert.deepEqual(
  documentPlayerRect({ top: 20, left: 30, width: 640, height: 360 }, 10, 200),
  { top: 220, left: 40, width: 640, height: 360 },
)
// A failed throughput probe is inconclusive, not evidence of a 0 Mb/s link.
// In particular, it must not classify the connection as poor and suppress
// automatic source failover.
Object.defineProperty(globalThis, "window", {
  value: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
  configurable: true,
})
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true })
const originalFetch = globalThis.fetch
globalThis.fetch = (async () => {
  throw new Error("probe aborted")
}) as typeof fetch
try {
  assert.deepEqual(await assessConnection(), { quality: "unknown", mbps: null })
} finally {
  globalThis.fetch = originalFetch
}

console.log("Playback filtering, connection-probe fallback, source ordering, document layout and catalog preservation passed.")
