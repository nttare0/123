import type { Channel, SourceStats, StreamSource } from "@/lib/iptv/types"

/**
 * Compact on-disk channel record (public/data/channels.json).
 *
 * The shipped catalog repeats ~14.7k records, so the wire format trades
 * readable key names for parse speed: srcStats uses one-letter keys with
 * 1/0 flags, and empty arrays are omitted. The loader (normalizeChannel)
 * expands records back into full {@link Channel} objects, so no consumer
 * ever sees the compact shape. scripts/build-data.ts writes this format;
 * scripts/compact-catalog.ts can rewrite an existing file in place.
 */
export interface CompactStats {
  /** count */
  n?: number
  /** topQuality */
  q?: string
  /** hasHttps */
  h?: 0 | 1
  /** clean */
  c?: 0 | 1
  /** cleanHttps */
  x?: 0 | 1
}

export type ShippedChannel = Omit<Channel, "sources" | "languages" | "srcStats"> & {
  languages?: string[]
  sources?: StreamSource[]
  srcStats?: SourceStats | CompactStats
}

export function expandStats(stats: SourceStats | CompactStats | undefined): SourceStats | undefined {
  if (!stats) return undefined
  if ("count" in stats) return stats
  return {
    count: stats.n ?? 0,
    topQuality: stats.q,
    hasHttps: stats.h === 1,
    clean: stats.c === 1,
    cleanHttps: stats.x === 1,
  }
}

/** Fill the fields the compact file omits. */
export function normalizeChannel(raw: ShippedChannel): Channel {
  return {
    ...raw,
    languages: raw.languages ?? [],
    sources: raw.sources ?? [],
    srcStats: expandStats(raw.srcStats),
  }
}

export function compactStats(stats: SourceStats | undefined): CompactStats | undefined {
  if (!stats) return undefined
  const out: CompactStats = { n: stats.count }
  if (stats.topQuality) out.q = stats.topQuality
  if (stats.hasHttps) out.h = 1
  if (stats.clean) out.c = 1
  if (stats.cleanHttps) out.x = 1
  return out
}

/** Shrink a full channel into the wire format (streams live in streams.json). */
export function compactChannel(channel: Channel): ShippedChannel {
  const { sources: _sources, languages, altNames, srcStats, ...rest } = channel
  return {
    ...rest,
    ...(altNames?.length ? { altNames } : {}),
    ...(languages.length ? { languages } : {}),
    ...(compactStats(srcStats) ? { srcStats: compactStats(srcStats) } : {}),
  }
}
