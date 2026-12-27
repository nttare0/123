import assert from "node:assert/strict"
import { selectSources, sourceWarnings, unavailableSourceNote } from "../src/lib/playback.ts"
import type { Channel } from "../src/lib/iptv/types.ts"
import { clampPlayerRect, fitPlayerRect } from "../src/lib/player-layout.ts"
const channel = { id: "test", name: "Test", country: "RW", categories: [], languages: [], sources: [
  { url: "https://example.com/live.m3u8", labels: ["Geo-blocked", "Not 24/7"], referrer: false, userAgent: false },
  { url: "http://example.com/live.m3u8", labels: [], referrer: false, userAgent: false },
  { url: "https://example.com/headers.m3u8", labels: [], referrer: true, userAgent: false },
] } as Channel
Object.defineProperty(globalThis, "window", { value: { isSecureContext: true }, configurable: true })
assert.equal(selectSources(channel, true).length, 1)
assert.equal(selectSources(channel, false).length, 2)
assert.equal(selectSources({ ...channel, sources: [channel.sources[1]] }, true).length, 0)
Object.defineProperty(globalThis, "window", { value: { isSecureContext: false }, configurable: true })
assert.equal(selectSources(channel, true).length, 2)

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

// Theater geometry stays inside the available viewport, including the sticky
// header and the current player column, without changing its aspect ratio.
const theaterBounds = { top: 73, left: 16, right: 1344, bottom: 670 }
assert.deepEqual(
  fitPlayerRect({ top: 73, left: 16, width: 1328, height: 747 }, theaterBounds),
  { top: 73, left: 16, width: 1061.3333333333333, height: 597 },
)
assert.deepEqual(
  fitPlayerRect({ top: 73, left: 16, width: 960, height: 540 }, {
    top: 73,
    left: 16,
    right: 976,
    bottom: 670,
  }),
  { top: 73, left: 16, width: 960, height: 540 },
)
assert.deepEqual(
  fitPlayerRect({ top: -20, left: -30, width: 100, height: 50 }, { top: 10, left: 10, right: 390, bottom: 290 }),
  { top: 10, left: 10, width: 100, height: 50 },
)
assert.deepEqual(
  fitPlayerRect({ top: 100, left: 100, width: 800, height: 600 }, { top: 0, left: 0, right: 400, bottom: 300 }),
  { top: 0, left: 0, width: 400, height: 300 },
)
assert.deepEqual(
  fitPlayerRect({ top: 0, left: 0, width: 200, height: 100 }, { top: 10, left: 10, right: 390, bottom: 290 }),
  { top: 10, left: 10, width: 200, height: 100 },
)
assert.deepEqual(
  clampPlayerRect({ top: -20, left: -30, width: 100, height: 50 }, 400, 300),
  { top: 0, left: 0, width: 100, height: 50 },
)
console.log("Playback filtering: HTTPS, radio safety, source ordering, viewport layout and catalog preservation passed.")
