import { mkdir, readFile, writeFile } from "node:fs/promises"

// Give crawlers and link previews correct Browse metadata before JavaScript runs.
const html = await readFile("dist/index.html", "utf8")
const browse = html
  .replace(/<title>.*?<\/title>/, "<title>Browse live TV channels | Vunta</title>")
  .replace(/(<meta property="og:title" content=")[^"]*/, "$1Browse live TV channels | Vunta")
  .replace(/(<link rel="canonical" href=")[^"]*/, "$1https://zepvi.vercel.app/browse")
  .replace(/(<meta property="og:url" content=")[^"]*/, "$1https://zepvi.vercel.app/browse")
  .replace(/(<meta name="twitter:title" content=")[^"]*/, "$1Browse live TV channels | Vunta")
await mkdir("dist/browse", { recursive: true })
await writeFile("dist/browse/index.html", browse)

// And the Sports schedule page.
const sports = html
  .replace(/<title>.*?<\/title>/, "<title>Sports — live schedule | Vunta</title>")
  .replace(/(<meta name="description" content=")[^"]*/, "$1Live sports schedule by day or week: multi-sport fixtures, scores and times, with one-click channel search. Schedule data from TheSportsDB.")
  .replace(/(<meta property="og:title" content=")[^"]*/, "$1Sports — live schedule | Vunta")
  .replace(/(<link rel="canonical" href=")[^"]*/, "$1https://zepvi.vercel.app/sports")
  .replace(/(<meta property="og:url" content=")[^"]*/, "$1https://zepvi.vercel.app/sports")
  .replace(/(<meta name="twitter:title" content=")[^"]*/, "$1Sports — live schedule | Vunta")
await mkdir("dist/sports", { recursive: true })
await writeFile("dist/sports/index.html", sports)

// Full sitemap for Google Search Console: static pages plus every channel
// watch page that the default browse listing actually shows (count > 0 and
// at least one clean HTTPS source — the same srcStats predicate as search).
const data = JSON.parse(await readFile("public/data/channels.json", "utf8")) as {
  channels: { id: string; srcStats?: { count?: number; cleanHttps?: boolean } }[]
}
const locs = [
  "https://zepvi.vercel.app/",
  "https://zepvi.vercel.app/browse",
  "https://zepvi.vercel.app/sports",
  "https://zepvi.vercel.app/terms.html",
  "https://zepvi.vercel.app/privacy.html",
  "https://zepvi.vercel.app/cookies.html",
]
for (const channel of data.channels) {
  const s = channel.srcStats
  if (!s?.count || !s.cleanHttps) continue
  locs.push(`https://zepvi.vercel.app/watch/${channel.id}`)
}
if (locs.length < 8000) throw new Error(`sitemap suspiciously small: ${locs.length} URLs`)
const esc = (u: string) => u.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs
  .map((l) => `<url><loc>${esc(l)}</loc></url>`)
  .join("\n")}\n</urlset>\n`
await writeFile("dist/sitemap.xml", xml)
console.log(`sitemap.xml: ${locs.length} URLs`)
