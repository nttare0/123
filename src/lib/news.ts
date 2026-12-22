/**
 * Latest-news headlines, fetched client-side from the GDELT Project's free
 * Document API (no key, CORS-open, publicly cacheable).
 * https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
 *
 * GDELT asks for at most one request per 5 seconds, so calls are queued.
 * Titles come back tokenised and wire copies repeat across outlets, so
 * headlines are cleaned and deduplicated before display. Any failure —
 * including a throttle, which browsers surface as a network error — is
 * treated as "no headlines for now".
 */

export interface Headline {
  url: string
  title: string
  /** epoch ms from GDELT's "last seen" stamp (YYYYMMDDTHHMMSSZ) */
  seenAt: number
  image: string
  domain: string
  country: string
}

export type HeadlineScope = "world" | "local"

interface RawArticle {
  url?: string
  title?: string
  seendate?: string
  socialimage?: string
  domain?: string
  sourcecountry?: string
}

const API = "https://api.gdeltproject.org/api/v2/doc/doc"

/**
 * GDELT's sourcecountry: operator speaks FIPS 10-4. Only the codes that
 * differ from ISO 3166-1 alpha-2 are listed (public gaze dataset mapping).
 */
const ISO_TO_FIPS: Record<string, string> = {
  AD: "AN",
  AG: "AC",
  AI: "AV",
  AQ: "AY",
  AS: "AQ",
  AT: "AU",
  AU: "CR",
  AW: "AA",
  AZ: "AJ",
  BA: "BK",
  BD: "BG",
  BF: "UV",
  BG: "BU",
  BH: "BA",
  BI: "BY",
  BJ: "BN",
  BL: "TB",
  BM: "BD",
  BN: "BX",
  BO: "BL",
  BS: "BF",
  BW: "BC",
  BY: "BO",
  BZ: "BH",
  CC: "CK",
  CD: "CG",
  CF: "CT",
  CG: "CF",
  CH: "SZ",
  CI: "IV",
  CK: "CW",
  CL: "CI",
  CN: "CH",
  CR: "CS",
  CW: "UC",
  CX: "KT",
  CZ: "EZ",
  DE: "GM",
  DK: "DA",
  DM: "DO",
  DO: "DR",
  DZ: "AG",
  EE: "EN",
  EH: "WI",
  ES: "SP",
  GA: "GB",
  GB: "UK",
  GD: "GJ",
  GE: "GG",
  GF: "FG",
  GM: "GA",
  GN: "GV",
  GQ: "EK",
  GS: "SX",
  GU: "GQ",
  GW: "PU",
  HN: "HO",
  HT: "HA",
  IE: "EI",
  IL: "IS",
  IQ: "IZ",
  IS: "IC",
  JP: "JA",
  KH: "CB",
  KI: "KR",
  KM: "CN",
  KN: "SC",
  KP: "KN",
  KR: "KS",
  KW: "KU",
  KY: "CJ",
  LB: "LE",
  LC: "ST",
  LI: "LS",
  LK: "CE",
  LR: "LI",
  LS: "LT",
  LT: "LH",
  LV: "LG",
  MA: "MO",
  MC: "MN",
  ME: "MJ",
  MF: "RN",
  MG: "MA",
  MH: "RM",
  MM: "BM",
  MN: "MG",
  MO: "MC",
  MP: "CQ",
  MQ: "MB",
  MS: "MH",
  MU: "MP",
  MW: "MI",
  NA: "WA",
  NE: "NG",
  NG: "NI",
  NI: "NU",
  NU: "NE",
  OM: "MU",
  PA: "PM",
  PF: "FP",
  PG: "PP",
  PH: "RP",
  PM: "SB",
  PN: "PC",
  PR: "RQ",
  PS: "WE",
  PT: "PO",
  PW: "PS",
  PY: "PA",
  RE: "JU",
  RS: "RI",
  RU: "RS",
  SB: "BP",
  SC: "SE",
  SD: "SU",
  SE: "SW",
  SG: "SN",
  SJ: "SV",
  SK: "LO",
  SN: "SG",
  SR: "NS",
  SS: "OD",
  ST: "TP",
  SV: "ES",
  SX: "NN",
  SZ: "WZ",
  TC: "TK",
  TD: "CD",
  TF: "FS",
  TG: "TO",
  TJ: "TI",
  TK: "TL",
  TL: "TT",
  TM: "TX",
  TN: "TS",
  TO: "TN",
  TR: "TU",
  TT: "TD",
  UA: "UP",
  UM: "WQ",
  VA: "VT",
  VG: "VI",
  VI: "VQ",
  VN: "VM",
  VU: "NH",
  YE: "YM",
  YT: "MF",
  ZA: "SF",
  ZM: "ZA",
  ZW: "ZI",
}

const CACHE_TTL_MS = 15 * 60 * 1000 // GDELT caches answers for 15 minutes
const MIN_GAP_MS = 5200 // one request per 5 seconds, per GDELT's guidance

function cacheKey(scope: HeadlineScope, countryCode: string): string {
  return `live-tv-hub:news:${scope}:${countryCode.toUpperCase()}`
}

/** The GDELT query for a scope: the world wire in English, or one country. */
export function headlinesQuery(scope: HeadlineScope, countryCode: string): string {
  if (scope === "world") return "sourcelang:eng"
  const cc = countryCode.toUpperCase()
  return `sourcecountry:${ISO_TO_FIPS[cc] ?? cc} sourcelang:eng`
}

export function headlinesUrl(scope: HeadlineScope, countryCode: string): string {
  const query = encodeURIComponent(headlinesQuery(scope, countryCode))
  return `${API}?query=${query}&mode=artlist&format=json&maxrecords=48&timespan=72h&sort=datedesc`
}

/** GDELT pads punctuation into words ("Think . Over") — undo that. */
export function cleanTitle(raw: string): string {
  return raw
    .replace(/\s+([.,;:!?)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/** Parse GDELT's "20261025T111500Z" into epoch ms (0 when unparsable). */
export function parseSeen(value: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value)
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : 0
}

/** Turn a GDELT artlist response into clean, deduplicated, newest-first headlines. */
export function parseArticles(json: unknown): Headline[] {
  const articles = (json as { articles?: RawArticle[] } | null)?.articles ?? []
  const seen = new Set<string>()
  const out: Headline[] = []
  for (const raw of articles) {
    const title = cleanTitle(raw.title ?? "")
    const url = (raw.url ?? "").trim()
    if (!title || !url) continue
    const key = title.toLowerCase()
    if (seen.has(key)) continue // the same wire copy on dozens of sites
    seen.add(key)
    out.push({
      url,
      title,
      seenAt: parseSeen(raw.seendate ?? ""),
      image: (raw.socialimage ?? "").trim(),
      domain: (raw.domain ?? "").trim(),
      country: (raw.sourcecountry ?? "").trim(),
    })
  }
  return out.sort((a, b) => b.seenAt - a.seenAt)
}

/** "just now", "12 min ago", "3 h ago", "2 d ago" — for the byline. */
export function formatSeen(ts: number, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  if (s < 90) return "just now"
  if (s < 5400) return `${Math.round(s / 60)} min ago`
  if (s < 172800) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

let callChain: Promise<unknown> = Promise.resolve()
let lastCallAt = 0
const inflight = new Map<string, Promise<Headline[]>>()

function readCache(key: string): Headline[] | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { fetchedAt?: number; items?: Headline[] }
    if (!parsed.fetchedAt || !Array.isArray(parsed.items)) return null
    if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null
    return parsed.items
  } catch {
    return null
  }
}

function writeCache(key: string, items: Headline[]): void {
  try {
    sessionStorage.setItem(key, JSON.stringify({ fetchedAt: Date.now(), items }))
  } catch {
    /* storage can be full or blocked */
  }
}

async function callGdelt(url: string): Promise<Headline[]> {
  callChain = callChain.then(() => {
    const gap = lastCallAt + MIN_GAP_MS - Date.now()
    return gap > 0 ? new Promise((resolve) => setTimeout(resolve, gap)) : undefined
  })
  await callChain
  lastCallAt = Date.now()
  const response = await fetch(url)
  if (!response.ok) throw new Error(`news ${response.status}`)
  return parseArticles(await response.json())
}

/**
 * Load headlines for a scope. Cached in sessionStorage for 15 minutes,
 * deduplicated in flight; rejects when the wire is unavailable so the page
 * can say so quietly.
 */
export function loadHeadlines(scope: HeadlineScope, countryCode: string): Promise<Headline[]> {
  const key = cacheKey(scope, countryCode)
  const cached = readCache(key)
  if (cached) return Promise.resolve(cached)
  const running = inflight.get(key)
  if (running) return running
  const request = callGdelt(headlinesUrl(scope, countryCode))
    .then((items) => {
      inflight.delete(key)
      writeCache(key, items)
      return items
    })
    .catch((error: unknown) => {
      inflight.delete(key)
      throw error
    })
  inflight.set(key, request)
  return request
}
