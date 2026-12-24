/**
 * Titles and descriptions for every page, in one place so the runtime SEO
 * component, the prerender shells and the tests can never drift apart.
 *
 * Rules (enforced by scripts/test-seo.ts):
 * - titles ≤ 60 characters so search results don't cut them off
 * - descriptions 140–155 characters with a reason to visit
 * - main keywords first, brand "— Vunta" last
 * - zero-friction words ("free", "no sign-up", "in your browser")
 * - counts and country numbers come from the catalog, rounded the way
 *   ranking directory pages do it ("10,000+", "185 Countries")
 * - every channel and country title is unique
 */

export const BRAND = "Vunta"

export const titles = {
  home: "Watch Free Live TV Online in Your Browser — Vunta",
  sports: "Watch Free Live Sports Scores & Fixtures — Vunta",
  status: "System Status & Uptime — Vunta",
  favourites: "Your Favourites — Vunta",
  tvPreview: "Vunta on Your TV — Interactive Preview — Vunta",
  notFound: "Page Not Found — Vunta",
} as const

export const descriptions = {
  sports:
    "Free live sports scores, fixtures and times in your browser — no sign-up. Today and the week ahead across many sports, with one-click channel search.",
  status:
    "Day-by-day uptime of Vunta's web app, playback, radio and party services — public probes and 90 days of history, free for anyone to check anytime.",
  favourites:
    "Your saved channels, kept in this browser only — free, private and no sign-up. Open a channel and tap the heart to keep it here for next time.",
  tvPreview:
    "See how Vunta looks and works on a television: the real site runs in TV mode inside a TV frame, with a working remote. Arrows move, OK opens, Back returns.",
  notFound:
    "That page is not here — but free live TV is. Browse thousands of channels in your browser, no sign-up needed. Search or head home to start watching.",
} as const

/** "10,000+" style: floor to the leading digit so counts don't rot daily. */
export function roundedCount(n: number): string {
  const magnitude = 10 ** Math.max(0, String(Math.floor(n)).length - 2)
  const floored = Math.floor(n / magnitude) * magnitude
  return `${floored.toLocaleString("en-US")}+`
}

export const browseTitle = (countries: number) =>
  `Watch Free Live TV Channels from ${countries} Countries — ${BRAND}`

export const radioTitle = (stations: number) =>
  `Listen to ${roundedCount(stations)} Free Online Radio Stations — ${BRAND}`

export const newsTitle = (newsChannels: number) =>
  `Latest News & ${roundedCount(newsChannels)} Live News Channels Online Free — ${BRAND}`

export const newsDescription = (newsChannels: number) =>
  `Read the latest world news headlines and watch ${roundedCount(newsChannels)} live news channels online free — no sign-up, in your browser. News from every country, all day.`

export const homeDescription = (countries: number) =>
  `Watch free live TV from around the world in your browser — no sign-up, no app, no fees. News, sports, radio and more from ${countries} countries. Just press play.`

export const browseDescription = (countries: number) =>
  `Browse free live TV and radio from ${countries} countries in your browser — no sign-up, no app. Filter by country, category or language, then just press play.`

export const radioDescription =
  "Browse free online radio stations from every country in your browser — no sign-up, no app. Music, news and talk stream in one click, wherever you are."

/** URL slug for a country name: "United Arab Emirates" → "united-arab-emirates". */
export const countrySlug = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + "\u2026" : s)

/**
 * "Watch 756 Free Live TV Channels from India — Vunta": counts and country
 * names both vary, so longer combinations fall back to shorter patterns —
 * never past 60 characters, never truncated names at the top tier.
 */
export function countryTitle(name: string, channels: number): string {
  const k = channels.toLocaleString("en-US")
  const full = `Watch ${k} Free Live TV Channels from ${name} — ${BRAND}`
  if (full.length <= 60) return full
  const shorter = `Watch ${k} Free TV Channels from ${name} — ${BRAND}`
  if (shorter.length <= 60) return shorter
  return `Watch Free Live TV from ${cut(name, 28)} — ${BRAND}`
}

/**
 * Country pages: 140–155 characters whatever the name and count. The tail
 * shrinks as the name and count grow (three measured tiers), and names are
 * capped at 32 characters so even "South Georgia and the South Sandwich
 * Islands" lands inside the window.
 */
export function countryDescription(name: string, channels: number): string {
  const k = channels.toLocaleString("en-US")
  const label = cut(name, 32)
  const v = k.length + label.length
  const tail =
    v <= 13
      ? " in your browser — no sign-up, no app, no fees. Press play and start streaming instantly on any device."
      : v <= 28
        ? " in your browser — no sign-up, no app. Press play and stream instantly with reliable mirrors."
        : " in your browser — no sign-up, no app. Just press play and stream instantly, free."
  return `Watch ${k} free live TV channels from ${label}${tail}`
}

export interface TitleChannel {
  id: string
  name: string
  country: string
}

/**
 * "Watch <name> Live Free (<CC>) #n — Vunta": unique for every channel,
 * ≤ 60 characters even for the longest names (country code + tie number
 * disambiguate channels that share a name).
 */
export function channelTitles(all: TitleChannel[]): Map<string, string> {
  const byBase = new Map<string, TitleChannel[]>()
  for (const c of all) {
    const base = `Watch ${cut(c.name, 25)} Live Free (${c.country})`
    const group = byBase.get(base)
    if (group) group.push(c)
    else byBase.set(base, [c])
  }
  const out = new Map<string, string>()
  for (const [base, group] of byBase) {
    group.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    group.forEach((c, i) => {
      out.set(c.id, `${base}${group.length > 1 ? ` #${i + 1}` : ""} \u2014 ${BRAND}`)
    })
  }
  return out
}

/**
 * 140–155 characters whatever the channel name: short names get the longer
 * tail, names at the cap (22 chars incl. the ellipsis) get the shorter one.
 */
export function channelDescription(name: string): string {
  const short = name.length <= 12
  const label = cut(name, 22)
  return short
    ? `Watch ${label} live free in your browser — no sign-up, no app, no fees. Press play and start streaming instantly on any device, with reliable mirrors.`
    : `Watch ${label} live free in your browser — no sign-up, no app, no fees. Press play and start streaming instantly with reliable mirrors.`
}
