/**
 * In-app article reader: the publisher's own words, fetched through the same
 * CORS bridges as the wire and extracted with a readability-lite pass.
 *
 * Everything shown is the publisher's content — attribution and a link to
 * the original article are part of the view, and the reader never pretends
 * otherwise. When extraction fails, the reader says so and sends the reader
 * to the source instead.
 */

import { cleanTitle } from "@/lib/news"
import { loadPageHtml } from "@/lib/news-rss"

export interface ArticleContent {
  title: string
  byline: string
  image: string
  /** sanitised, whitelist-only HTML of the article body */
  bodyHtml: string
  textLength: number
}

const BLOCKED_TAGS =
  "script,style,noscript,iframe,form,button,nav,header,footer,aside,svg,video,audio,canvas,template,figure figcaption"

/** Elements whose content is article text when present (publisher habits). */
const BODY_SELECTORS = [
  "article",
  '[itemprop="articleBody"]',
  ".article-body",
  ".article__body",
  ".article-content",
  ".article__content",
  ".story-body",
  ".story__body",
  ".storycontent",
  ".post-content",
  ".entry-content",
  ".content-article",
  ".article-text",
]

const ALLOWED_TAGS = new Set([
  "p", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "em", "strong", "b", "i",
  "a", "img", "figure", "figcaption", "br",
])

const VOID_TAGS = new Set(["img", "br"])

/**
 * Whitelist sanitiser for the article body: only safe structural tags survive,
 * only http(s) hrefs/srcs survive, and every other attribute (style, class,
 * on*) is dropped. String-based so it runs in the browser and in tests alike.
 */
export function sanitizeHtml(html: string): string {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "")
  return withoutComments.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (match, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase()
    if (!ALLOWED_TAGS.has(tag)) return "" // unwrap: the text inside still shows
    if (match.startsWith("</")) return VOID_TAGS.has(tag) ? "" : `</${tag}>`
    const attrs: string[] = []
    if (tag === "a") {
      const href = /href\s*=\s*("([^"]*)"|'([^']*)')/i.exec(rawAttrs)
      const value = (href?.[2] ?? href?.[3] ?? "").trim()
      if (/^https?:\/\//i.test(value)) {
        attrs.push(`href="${value.replace(/"/g, "&quot;")}" target="_blank" rel="noreferrer noopener"`)
      }
    }
    if (tag === "img") {
      const src = /src\s*=\s*("([^"]*)"|'([^']*)')/i.exec(rawAttrs)
      const value = (src?.[2] ?? src?.[3] ?? "").trim()
      if (!/^https:\/\//i.test(value)) return ""
      const alt = /alt\s*=\s*("([^"]*)"|'([^']*)')/i.exec(rawAttrs)
      const altText = (alt?.[2] ?? alt?.[3] ?? "").replace(/"/g, "&quot;")
      attrs.push(`src="${value.replace(/"/g, "&quot;")}" alt="${altText}" loading="lazy"`)
    }
    if (tag === "img" && !attrs.length) return ""
    return `<${tag}${attrs.length ? ` ${attrs.join(" ")}` : ""}>`
  })
}

/** Pick the densest readable container when no known selector matches. */
function densestBlock(doc: Document): Element | null {
  let best: Element | null = null
  let bestScore = 0
  for (const candidate of Array.from(doc.querySelectorAll("div,section,article,main"))) {
    const paragraphs = candidate.querySelectorAll("p")
    if (paragraphs.length < 3) continue
    const text = (candidate.textContent ?? "").replace(/\s+/g, " ").trim()
    if (text.length < 400) continue
    // Prefer many paragraphs in little chrome: density, not just volume.
    const chrome = candidate.querySelectorAll("a").length
    const score = text.length / (1 + chrome * 0.6)
    if (score > bestScore) {
      bestScore = score
      best = candidate
    }
  }
  return best
}

function metaContent(doc: Document, selector: string): string {
  return (doc.querySelector(selector)?.getAttribute("content") ?? "").trim()
}

/**
 * Read an article out of a publisher's page. Returns null when the page has
 * no readable body — the caller then sends the reader to the source.
 */
export function extractArticle(html: string): ArticleContent | null {
  const doc = new DOMParser().parseFromString(html, "text/html")
  for (const junk of Array.from(doc.querySelectorAll(BLOCKED_TAGS))) junk.remove()

  let container: Element | null = null
  for (const selector of BODY_SELECTORS) {
    const found = doc.querySelector(selector)
    if (found && (found.textContent ?? "").trim().length > 200) {
      container = found
      break
    }
  }
  if (!container) container = densestBlock(doc)
  if (!container) return null

  // Keep the readable body's structure; drop everything that is not words.
  const bodyHtml = sanitizeHtml(container.innerHTML)
  const text = (container.textContent ?? "").replace(/\s+/g, " ").trim()
  if (text.length < 200) return null

  const title = cleanTitle(
    metaContent(doc, 'meta[property="og:title"]') ||
      doc.querySelector("h1")?.textContent ||
      doc.title ||
      "",
  )
  const byline =
    metaContent(doc, 'meta[name="author"]') ||
    metaContent(doc, 'meta[property="article:author"]') ||
    (doc.querySelector('[rel="author"], .byline, .author-name')?.textContent ?? "").trim()
  const image =
    metaContent(doc, 'meta[property="og:image"]') ||
    (container.querySelector("img")?.getAttribute("src") ?? "")

  return {
    title,
    byline,
    image: /^https:\/\//i.test(image) ? image : "",
    bodyHtml,
    textLength: text.length,
  }
}

/** Fetch and extract one article. Rejects when no bridge or no body. */
export async function loadArticle(url: string): Promise<ArticleContent> {
  const html = await loadPageHtml(url)
  const article = extractArticle(html)
  if (!article) throw new Error("no readable body")
  return article
}
