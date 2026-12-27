import type { Channel, StreamSource } from "@/lib/iptv/types"
import { isRadio } from "@/lib/collections"
import { httpsOnly } from "@/stores/settings"

function isClean(source: StreamSource): boolean {
  return !source.referrer && !source.userAgent
}

/** Clean HTTPS first, then other clean links, then header-dependent links. */
function sourceRank(source: StreamSource): number {
  const secure = source.url.startsWith("https://")
  if (isClean(source)) return secure ? 4 : 3
  return secure ? 2 : 1
}

/**
 * Keep only sources allowed by browser transport and the user's header filter.
 * This is deliberately a view over the catalog: sorting/filtering never mutates
 * channel.sources, so every original URL remains preserved in the catalog and
 * available for diagnostics.
 */
export function selectSources(channel: Channel, hideHeaderOnly: boolean): StreamSource[] {
  const secure = httpsOnly()
  return channel.sources
    .map((source, index) => ({ source, index }))
    .filter(({ source }) => {
      // Plain HTTP is mixed content on an HTTPS page. Radio needs the same
      // protection as TV; otherwise its HLS requests can be blocked by CSP.
      if (secure && !source.url.startsWith("https://")) return false
      if (hideHeaderOnly && !isClean(source)) return false
      return true
    })
    .sort((a, b) => sourceRank(b.source) - sourceRank(a.source) || a.index - b.index)
    .map(({ source }) => source)
}

/**
 * Last-resort sources hidden by the header filter. These are still direct
 * browser requests; the fallback merely gives links that may work without the
 * advertised custom headers a chance after the normal sources have failed.
 * The secure-context filtering in selectSources still applies.
 */
export function selectHeaderFallbacks(
  channel: Channel,
  visibleSources: StreamSource[],
): StreamSource[] {
  const visible = new Set(visibleSources)
  return selectSources(channel, false).filter(
    (source) => !visible.has(source) && (source.referrer || source.userAgent),
  )
}

/** Human-readable reason a source might not play in a browser. */
export function sourceWarnings(source: StreamSource): string[] {
  const warnings: string[] = []
  if (source.referrer) warnings.push("needs a Referer header")
  if (source.userAgent) warnings.push("needs a custom User-Agent")
  if (!source.url.startsWith("https://")) warnings.push("insecure (http)")
  if (source.labels?.includes("Geo-blocked")) warnings.push("possibly geo-blocked")
  if (source.labels?.includes("Not 24/7")) warnings.push("not broadcasting 24/7")
  return warnings
}

/** Explain an empty selection without blaming a working stream. */
export function unavailableSourceNote(channel: Channel, hideHeaderOnly: boolean): string {
  if (!channel.sources.length) return "No stream links are available for this channel."
  const secure = httpsOnly()
  const hasHttps = channel.sources.some((source) => source.url.startsWith("https://"))
  const hasCleanHttps = channel.sources.some(
    (source) => source.url.startsWith("https://") && isClean(source),
  )
  if (secure && !hasHttps) {
    return "No secure browser-playable link is available. The original links are still saved in the catalog."
  }
  if (hideHeaderOnly && !hasCleanHttps && channel.sources.some((source) => !isClean(source))) {
    return "These links need custom request headers, which a browser cannot set."
  }
  return "None of this channel's links play in your browser."
}

/** Which playback type a source uses — shown as a small badge on the player. */
export function streamTypeLabel(source: StreamSource | null, channel: Channel): string {
  if (!source) return ""
  const url = source.url.toLowerCase()
  if (/\.mpd(\?|#|$)/.test(url)) return "DASH"
  if (/\.(mp4|m4v)(\?|#|$)/.test(url)) return "MP4"
  if (/\.webm(\?|#|$)/.test(url)) return "WebM"
  if (/\.ts(\?|#|$)/.test(url)) return "TS"
  if (/\.(mp3|aac|ogg|oga|opus)(\?|#|$)/.test(url)) return "Audio"
  if (isRadio(channel)) return "Audio"
  return "HLS"
}
