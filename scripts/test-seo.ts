/**
 * SEO rules: titles ≤ 60 characters with keywords first and "— Vunta" last,
 * descriptions 140–155 characters with a reason to visit, zero-friction
 * wording, and a unique title for every channel and country page.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import {
  titles,
  descriptions,
  browseTitle,
  browseDescription,
  newsTitle,
  newsDescription,
  radioTitle,
  radioDescription,
  homeDescription,
  roundedCount,
  countrySlug,
  countryTitle,
  countryDescription,
  channelTitles,
  channelDescription,
} from "../src/lib/seo-meta.ts"
import {
  catalogCountryCount,
  countryTvChannels,
  newsTvChannels,
  radioCount,
} from "../src/lib/collections.ts"
import { expandStats } from "../src/lib/iptv/normalize.ts"
import { isKnownAppPath } from "../src/lib/routes.ts"

const BRAND_SUFFIX = "\u2014 Vunta"
const checkTitle = (title: string, key: string) => {
  assert.ok(title.length <= 60, `title "${key}" too long (${title.length}): ${title}`)
  assert.ok(title.endsWith(BRAND_SUFFIX), `title "${key}" must end with "${BRAND_SUFFIX}"`)
}
const checkDesc = (desc: string, key: string) => {
  assert.ok(desc.length >= 140 && desc.length <= 155, `description "${key}" length ${desc.length}`)
}

// Fixed pages.
for (const [key, title] of Object.entries(titles)) checkTitle(title, key)
for (const [key, desc] of Object.entries(descriptions)) checkDesc(desc, key)

// Count-driven pages, computed from the real catalog below.
const data = JSON.parse(readFileSync("public/data/channels.json", "utf8")) as {
  channels: {
    id: string
    name: string
    country: string
    categories: string[]
    srcStats?: Parameters<typeof expandStats>[0]
  }[]
}
const channels = data.channels.map((c) => ({ ...c, srcStats: expandStats(c.srcStats) }))
const countries = catalogCountryCount(channels)
const radios = radioCount(channels)
const news = newsTvChannels(channels).length

checkTitle(browseTitle(countries), "browse")
checkTitle(radioTitle(radios), "radio")
checkTitle(newsTitle(news), "news")
checkDesc(homeDescription(countries), "home")
checkDesc(browseDescription(countries), "browse")
checkDesc(descriptions.sports, "sports")
checkDesc(radioDescription, "radio")
checkDesc(newsDescription(news), "news")
assert.ok(homeDescription(countries).toLowerCase().includes("no sign-up"))
assert.ok(browseDescription(countries).toLowerCase().includes("no sign-up"))
assert.ok(newsDescription(news).toLowerCase().includes("no sign-up"))
assert.ok(newsDescription(news).toLowerCase().includes("in your browser"))
assert.equal(roundedCount(radios).endsWith("+"), true)
assert.ok(isKnownAppPath("/tv/india") && isKnownAppPath("/tv/united-arab-emirates"))
assert.equal(isKnownAppPath("/tv"), false)
assert.equal(isKnownAppPath("/news"), true)

// Channel pages over the real catalog.
const map = channelTitles(channels)
assert.equal(map.size, channels.length)
const seen = new Set<string>()
for (const c of channels) {
  const title = map.get(c.id)
  assert.ok(title, `missing title for ${c.id}`)
  checkTitle(title, c.id)
  assert.ok(!seen.has(title), `duplicate channel title: ${title}`)
  seen.add(title)
  const desc = channelDescription(c.name)
  checkDesc(desc, c.name)
  assert.ok(desc.toLowerCase().includes("free") && desc.toLowerCase().includes("no sign-up"))
}

// Country pages: unique slugs, ≤ 60 titles, 140–155 descriptions.
const meta = JSON.parse(readFileSync("public/data/meta.json", "utf8")) as {
  countries: { name: string; code: string }[]
}
const slugs = new Set<string>()
let countryPages = 0
for (const entry of meta.countries) {
  const tv = countryTvChannels(entry.code, channels)
  if (!tv.length) continue
  countryPages++
  const slug = countrySlug(entry.name)
  assert.ok(slug && !slugs.has(slug), `bad or duplicate slug: ${entry.name} → ${slug}`)
  slugs.add(slug)
  const title = countryTitle(entry.name, tv.length)
  checkTitle(title, entry.name)
  assert.ok(!seen.has(title), `country title collides: ${title}`)
  seen.add(title)
  checkDesc(countryDescription(entry.name, tv.length), entry.name)
}
assert.ok(countryPages > 150, `expected most countries to have pages, got ${countryPages}`)

// Legal pages ship their own metadata.
for (const file of ["terms", "privacy", "cookies", "report"]) {
  const html = readFileSync(`public/${file}.html`, "utf8")
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""
  const desc = html.match(/name="description"\s+content="([^"]*)"/)?.[1] ?? ""
  checkTitle(title, file)
  checkDesc(desc, file)
}

console.log(`seo: ok (titles ≤60, descriptions 140–155, ${map.size} channel + ${countryPages} country + ${news} news pages)`)

