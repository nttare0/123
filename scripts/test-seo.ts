/**
 * SEO rules: titles ≤ 60 characters with keywords first and "— Vunta" last,
 * descriptions 140–155 characters with a reason to visit, zero-friction
 * wording, and a unique title for every channel page.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import { titles, descriptions, channelTitles, channelDescription } from "../src/lib/seo-meta.ts"

const BRAND_SUFFIX = "\u2014 Vunta"

// Fixed pages.
for (const [key, title] of Object.entries(titles)) {
  assert.ok(title.length <= 60, `title "${key}" too long: ${title.length}`)
  assert.ok(title.endsWith(BRAND_SUFFIX), `title "${key}" must end with "${BRAND_SUFFIX}"`)
}
for (const [key, desc] of Object.entries(descriptions)) {
  assert.ok(desc.length >= 140 && desc.length <= 155, `description "${key}" length ${desc.length}`)
}
for (const key of ["home", "browse", "radio", "sports"] as const) {
  const desc = descriptions[key].toLowerCase()
  assert.ok(desc.includes("free"), `${key} description must say free`)
  assert.ok(desc.includes("no sign-up"), `${key} description must say no sign-up`)
  assert.ok(desc.includes("browser"), `${key} description must say in your browser`)
}

// Channel pages over the real catalog.
const data = JSON.parse(readFileSync("public/data/channels.json", "utf8")) as {
  channels: { id: string; name: string; country: string }[]
}
const map = channelTitles(data.channels)
assert.equal(map.size, data.channels.length)
const seen = new Set<string>()
for (const c of data.channels) {
  const title = map.get(c.id)
  assert.ok(title, `missing title for ${c.id}`)
  assert.ok(title.length <= 60, `channel title too long (${title.length}): ${title}`)
  assert.ok(!seen.has(title), `duplicate channel title: ${title}`)
  seen.add(title)
  const desc = channelDescription(c.name)
  assert.ok(desc.length >= 140 && desc.length <= 155, `channel description length ${desc.length} for ${c.name}`)
  assert.ok(desc.toLowerCase().includes("free") && desc.toLowerCase().includes("no sign-up"))
}

// Legal pages ship their own metadata.
for (const file of ["terms", "privacy", "cookies", "report"]) {
  const html = readFileSync(`public/${file}.html`, "utf8")
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""
  const desc = html.match(/name="description"\s+content="([^"]*)"/)?.[1] ?? ""
  assert.ok(title.length <= 60 && title.endsWith(BRAND_SUFFIX), `${file}: bad title "${title}"`)
  assert.ok(desc.length >= 140 && desc.length <= 155, `${file}: description length ${desc.length}`)
}

console.log(`seo: ok (titles ≤60, descriptions 140–155, ${map.size} unique channel titles)`)
