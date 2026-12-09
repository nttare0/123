import type { Channel, StreamSource } from "@/lib/iptv/types"
import { isRadio } from "@/lib/collections"
import { httpsOnly } from "@/stores/settings"

/** Keep only sources allowed by browser transport and the user's header filter. */
export function selectSources(channel: Channel, hideHeaderOnly: boolean): StreamSource[] {
  return channel.sources.filter((source) => {
    // Radio is an http-heavy medium: list every clean stream and let the
    // player label insecure ones, same as the TV catalog's warnings.
    if (httpsOnly() && !isRadio(channel) && !source.url.startsWith("https://")) return false
    if (hideHeaderOnly && (source.referrer || source.userAgent)) return false
    return true
  })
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
