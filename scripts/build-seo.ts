import { mkdir, readFile, writeFile } from "node:fs/promises"

// Give crawlers and link previews correct Browse metadata before JavaScript runs.
const html = await readFile("dist/index.html", "utf8")
const browse = html
  .replace(/<title>.*?<\/title>/, "<title>Browse live TV channels | Zepvi</title>")
  .replace(/(<meta property="og:title" content=")[^"]*/, "$1Browse live TV channels | Zepvi")
  .replace(/(<link rel="canonical" href=")[^"]*/, "$1https://zepvi.vercel.app/browse")
  .replace(/(<meta property="og:url" content=")[^"]*/, "$1https://zepvi.vercel.app/browse")
  .replace(/(<meta name="twitter:title" content=")[^"]*/, "$1Browse live TV channels | Zepvi")
await mkdir("dist/browse", { recursive: true })
await writeFile("dist/browse/index.html", browse)

// And the Sports schedule page.
const sports = html
  .replace(/<title>.*?<\/title>/, "<title>Sports — live schedule | Zepvi</title>")
  .replace(/(<meta name="description" content=")[^"]*/, "$1Live sports schedule by day or week: multi-sport fixtures, scores and times, with one-click channel search. Schedule data from TheSportsDB.")
  .replace(/(<meta property="og:title" content=")[^"]*/, "$1Sports — live schedule | Zepvi")
  .replace(/(<link rel="canonical" href=")[^"]*/, "$1https://zepvi.vercel.app/sports")
  .replace(/(<meta property="og:url" content=")[^"]*/, "$1https://zepvi.vercel.app/sports")
  .replace(/(<meta name="twitter:title" content=")[^"]*/, "$1Sports — live schedule | Zepvi")
await mkdir("dist/sports", { recursive: true })
await writeFile("dist/sports/index.html", sports)
