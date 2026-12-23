import { mkdir, readFile, writeFile } from "node:fs/promises"
import { expandStats } from "../src/lib/iptv/normalize.ts"
import { countryTvChannels, catalogCountryCount, newsTvChannels } from "../src/lib/collections.ts"
import {
  titles,
  descriptions,
  homeDescription,
  browseTitle,
  browseDescription,
  newsTitle,
  newsDescription,
  channelTitles,
  channelDescription,
  countrySlug,
  countryTitle,
  countryDescription,
} from "../src/lib/seo-meta.ts"

// Give crawlers and link previews correct metadata before JavaScript runs.
const html = await readFile("dist/index.html", "utf8")

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

// index.html wraps some meta attributes across lines — a [^>] class cannot
// cross a tag's closing ">", so this stays inside the target tag.
const meta = (key: string) => new RegExp(`(<meta[^>]*(?:name|property)="${key}"[^>]*content=")[^"]*`)
const setMeta = (doc: string, key: string, value: string) => doc.replace(meta(key), `$1${esc(value)}`)

/** Build a prerendered page shell with per-page metadata. Strings must stay in sync with src/components/seo.tsx. */
const shell = (opts: { title: string; description: string; path: string }): string => {
  const url = `https://zepvi.vercel.app${opts.path}`
  let doc = html.replace(/<title>.*?<\/title>/s, `<title>${esc(opts.title)}</title>`)
  doc = setMeta(doc, "description", opts.description)
  doc = setMeta(doc, "og:title", opts.title)
  doc = setMeta(doc, "og:description", opts.description)
  doc = setMeta(doc, "twitter:title", opts.title)
  doc = setMeta(doc, "twitter:description", opts.description)
  doc = doc.replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
  doc = setMeta(doc, "og:url", url)
  return doc
}

// Every channel watch page the default browse listing shows (count > 0 and
// at least one clean HTTPS source — the same srcStats predicate as search):
// prerendered titles/descriptions plus a sitemap, so Google Search Console
// sees real per-page metadata on the first crawl instead of a blank SPA shell.
const data = JSON.parse(await readFile("public/data/channels.json", "utf8")) as {
  channels: {
    id: string
    name: string
    country: string
    categories: string[]
    srcStats?: Parameters<typeof expandStats>[0]
  }[]
}
// Expand the compact stats first: the collections helpers read the
// expanded shape, which is what the runtime catalog carries.
const expanded = data.channels.map((c) => ({ ...c, srcStats: expandStats(c.srcStats) }))
const listable = expanded.filter((c) => {
  const stats = c.srcStats
  return stats?.count && stats.cleanHttps
})
// Titles over the full catalog so the tie numbers match the runtime exactly.
const watchTitles = channelTitles(expanded)

// One page per country that has TV channels (the static /tv/… pages).
const metaData = JSON.parse(await readFile("public/data/meta.json", "utf8")) as {
  countries: { name: string; code: string }[]
}
const countryPages: { path: string; title: string; description: string }[] = []
for (const entry of metaData.countries) {
  const tv = countryTvChannels(entry.code, expanded)
  if (!tv.length) continue
  const slug = countrySlug(entry.name)
  countryPages.push({
    path: `/tv/${slug}`,
    title: countryTitle(entry.name, tv.length),
    description: countryDescription(entry.name, tv.length),
  })
}
for (const page of countryPages) {
  await mkdir(`dist${page.path}`, { recursive: true })
  await writeFile(
    `dist${page.path}/index.html`,
    shell({ title: page.title, description: page.description, path: page.path }),
  )
}

// The Sports schedule page.
await mkdir("dist/sports", { recursive: true })
await writeFile(
  "dist/sports/index.html",
  shell({
    title: titles.sports,
    description: descriptions.sports,
    path: "/sports",
  }),
)

// The Latest News page.
{
  const newsCount = newsTvChannels(expanded).length
  await mkdir("dist/news", { recursive: true })
  await writeFile(
    "dist/news/index.html",
    shell({
      title: newsTitle(newsCount),
      description: newsDescription(newsCount),
      path: "/news",
    }),
  )
}

// The Browse page.
await mkdir("dist/browse", { recursive: true })
await writeFile(
  "dist/browse/index.html",
  shell({
    title: browseTitle(catalogCountryCount(expanded)),
    description: browseDescription(catalogCountryCount(expanded)),
    path: "/browse",
  }),
)

// The Home page. Its shell was never rewritten before, so the static
// fallback description in index.html (with a stale country count) was what
// crawlers and link previews actually received. Now the real count ships.
await writeFile(
  "dist/index.html",
  shell({
    title: titles.home,
    description: homeDescription(catalogCountryCount(expanded)),
    path: "/",
  }),
)

// Each production URL gets its own sitemap listing its own URLs.
const pages = [
  "/",
  "/browse",
  "/news",
  "/sports",
  "/terms.html",
  "/privacy.html",
  "/cookies.html",
  ...countryPages.map((p) => p.path),
  ...listable.map((c) => `/watch/${c.id}`),
]
if (pages.length < 8000) throw new Error(`sitemap suspiciously small: ${pages.length} URLs`)
const lastmod = new Date().toISOString().slice(0, 10)
const xml = (origin: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
    .map((p) => `<url><loc>${esc(origin + p)}</loc><lastmod>${lastmod}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`
await writeFile("dist/sitemap-zepvi.xml", xml("https://zepvi.vercel.app"))
await writeFile("dist/sitemap-vunta.xml", xml("https://vunta.vercel.app"))
console.log(`sitemap.xml: ${pages.length} URLs per host`)

// Prerender watch pages in batches to avoid file-descriptor exhaustion.
for (let i = 0; i < listable.length; i += 500) {
  await Promise.all(
    listable.slice(i, i + 500).map(async (c) => {
      await mkdir(`dist/watch/${c.id}`, { recursive: true })
      await writeFile(
        `dist/watch/${c.id}/index.html`,
        shell({
          title: watchTitles.get(c.id) ?? `Watch ${c.name} Live Free — Vunta`,
          description: channelDescription(c.name),
          path: `/watch/${c.id}`,
        }),
      )
    }),
  )
}
console.log(`watch pages prerendered: ${listable.length}`)
