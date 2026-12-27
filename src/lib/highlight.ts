export type HighlightPlayerSource =
  | { kind: "iframe"; src: string }
  | { kind: "video"; src: string }

/**
 * Turn a public highlight URL into a safe, in-page player source.
 *
 * Only known embeddable video hosts and direct browser-playable media files
 * are accepted. Arbitrary pages are never put in an iframe: some forbid
 * framing, and accepting them would make the result unreliable.
 */
export function getHighlightPlayerSource(value: string | null | undefined): HighlightPlayerSource | null {
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== "https:" || url.username || url.password) return null

  const host = url.hostname.toLowerCase().replace(/^www\./, "")
  const isYoutube = host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtube-nocookie.com" || host.endsWith(".youtube-nocookie.com")
  if (isYoutube || host === "youtu.be") {
    const pathMatch = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)
    const id = host === "youtu.be"
      ? url.pathname.split("/").filter(Boolean)[0]
      : url.searchParams.get("v") ?? pathMatch?.[1]
    if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) {
      return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0` }
    }
  }

  if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
    const id = url.pathname.match(/^\/(\d{6,12})(?:\/|$)/)?.[1]
    if (id) return { kind: "iframe", src: `https://player.vimeo.com/video/${id}?autoplay=1` }
  }

  if (/\.(?:mp4|webm|ogv|ogg)$/i.test(url.pathname)) {
    return { kind: "video", src: url.toString() }
  }
  return null
}
