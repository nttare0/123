import type { Meta, SourceStats, StreamSource } from "@/lib/iptv/types"

/** The original Live TV Hub was built around the Great Lakes region — keep that focus. */
export const EAST_AFRICA = ["RW", "UG", "TZ", "KE", "BI", "CD", "SS", "ET", "SO", "ER", "DJ"]

/** Categories worth their own row on the home screen. */
export const HOME_CATEGORIES = ["news", "sports", "music", "movies", "radio"]

export function countryInfo(code: string, meta: Meta): { name: string; flag: string } {
  if (code === "INT") return { name: "International", flag: "🌍" }
  const found = meta.countries.find((c) => c.code === code)
  return { name: found?.name ?? code, flag: found?.flag ?? "🏳️" }
}

export function categoryName(id: string, meta: Meta): string {
  return meta.categories.find((c) => c.id === id)?.name ?? id
}

/** Source facts for ranking, available before the lazy streams file loads. */
export function sourceStats(channel: {
  srcStats?: SourceStats
  sources?: Pick<StreamSource, "url" | "quality" | "referrer" | "userAgent">[]
}): SourceStats {
  return channel.srcStats ?? {
    count: channel.sources?.length ?? 0,
    topQuality: channel.sources?.[0]?.quality,
    hasHttps: channel.sources?.some((s) => s.url.startsWith("https://")) ?? false,
    clean: channel.sources?.some((s) => !s.referrer && !s.userAgent) ?? false,
    cleanHttps:
      channel.sources?.some((s) => !s.referrer && !s.userAgent && s.url.startsWith("https://")) ?? false,
  }
}

/** A channel is playable when at least one source needs no custom request headers. */
export function isPlayable(channel: Parameters<typeof sourceStats>[0]): boolean {
  return sourceStats(channel).clean
}

/** Audio-only internet radio stations (as opposed to TV channels). */
export function isRadio(channel: { categories: string[] }): boolean {
  return channel.categories.includes("radio")
}

/** The TV channels a country page lists: playable, never mixed with radio. */
export function countryTvChannels<
  T extends { country: string; categories: string[] } & Partial<Parameters<typeof sourceStats>[0]>,
>(code: string, channels: T[]): T[] {
  return channels.filter((c) => c.country === code && !isRadio(c) && isPlayable(c))
}

/** Playable news channels — the News page lists only these, never radio. */
export function newsTvChannels<
  T extends { categories: string[] } & Partial<Parameters<typeof sourceStats>[0]>,
>(channels: T[]): T[] {
  return channels.filter((c) => c.categories.includes("news") && !isRadio(c) && isPlayable(c))
}

/** How many countries the catalog reaches (the "185 Countries" in titles). */
export function catalogCountryCount(channels: { country: string }[]): number {
  return new Set(channels.map((c) => c.country)).size
}

/** How many radio stations the catalog carries. */
export function radioCount(channels: { categories: string[] }[]): number {
  return channels.filter(isRadio).length
}
