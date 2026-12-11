/**
 * Titles and descriptions for every page, in one place so the runtime SEO
 * component, the prerender shells and the tests can never drift apart.
 *
 * Rules (enforced by scripts/test-seo.ts):
 * - titles ≤ 60 characters so search results don't cut them off
 * - descriptions 140–155 characters with a reason to visit
 * - main keywords first, brand "— Vunta" last
 * - zero-friction words ("free", "no sign-up", "in your browser")
 * - every channel title is unique
 */

export const BRAND = "Vunta"

export const titles = {
  home: "Watch Free Live TV Online in Your Browser — Vunta",
  browse: "Browse Free Live TV Channels Worldwide — Vunta",
  radio: "Browse Free Online Radio Stations Worldwide — Vunta",
  sports: "Watch Free Live Sports Scores & Fixtures — Vunta",
  status: "System Status & Uptime — Vunta",
  favourites: "Your Favourites — Vunta",
  notFound: "Page Not Found — Vunta",
} as const

export const descriptions = {
  home:
    "Watch free live TV from around the world in your browser — no sign-up, no app, no fees. News, sports, radio and more from 185 countries. Just press play.",
  browse:
    "Browse free live TV and radio from 185 countries in your browser — no sign-up, no app. Filter by country, category or language, then just press play.",
  radio:
    "Browse free online radio stations from every country in your browser — no sign-up, no app. Music, news and talk stream in one click, wherever you are.",
  sports:
    "Free live sports scores, fixtures and times in your browser — no sign-up. Today and the week ahead across many sports, with one-click channel search.",
  status:
    "Day-by-day uptime of Vunta's web app, playback, radio and party services — public probes and 90 days of history, free for anyone to check anytime.",
  favourites:
    "Your saved channels, kept in this browser only — free, private and no sign-up. Open a channel and tap the heart to keep it here for next time.",
  notFound:
    "That page is not here — but free live TV is. Browse thousands of channels in your browser, no sign-up needed. Search or head home to start watching.",
} as const

export interface TitleChannel {
  id: string
  name: string
  country: string
}

const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + "\u2026" : s)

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
