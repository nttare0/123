import * as React from "react"

import type { Catalog, Channel, Meta } from "./iptv/types"
import { normalizeChannel, type ShippedChannel } from "./iptv/normalize"
import { buildIndex, type CatalogIndex } from "./search"

const EMPTY_META: Meta = {
  generatedAt: "",
  countries: [],
  categories: [],
  languages: [],
  regions: [],
}

const EMPTY_INDEX: CatalogIndex = {
  channels: [],
  byId: new Map(),
  byCountry: new Map(),
  byCategory: new Map(),
  haystack: new Map(),
  countryCounts: new Map(),
  categoryCounts: new Map(),
  totalSources: 0,
}

interface CatalogContextValue {
  status: "loading" | "ready" | "error"
  error: string | null
  /** 0 → 1 while the snapshot downloads. */
  progress: number
  channels: Channel[]
  index: CatalogIndex
  meta: Meta
  generatedAt: string
  getChannel: (id: string | undefined | null) => Channel | undefined
  /** True once stream URLs (the lazy streams.json) are merged into the channels. */
  streamsReady: boolean
}

const CatalogContext = React.createContext<CatalogContextValue | null>(null)

interface StreamsDoc {
  streams: Record<string, { sources: Channel["sources"]; website?: string }>
}

/* Stream URLs live in their own file so first paint waits on far fewer bytes.
 * The request starts as soon as the catalog is ready and merges in place. */
let streamsDocPromise: Promise<StreamsDoc | null> | null = null
function fetchStreamsDoc(): Promise<StreamsDoc | null> {
  streamsDocPromise ??= fetchJson("/data/streams.json")
    .then((raw) => raw as StreamsDoc)
    .catch(() => null)
  return streamsDocPromise
}

async function fetchJson(url: string, onProgress?: (ratio: number) => void): Promise<unknown> {
  // 60s bound so a stalled download lands on the error + Retry screen instead
  // of an endless splash; generous enough for slow-but-healthy connections.
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)

  const total = Number(res.headers.get("content-length") ?? 0)
  if (!res.body || !total) {
    const data = await res.json()
    onProgress?.(1)
    return data
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = ""
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    received += value.byteLength
    text += decoder.decode(value, { stream: true })
    onProgress?.(Math.min(0.99, received / total))
  }
  onProgress?.(1)
  return JSON.parse(text + decoder.decode())
}

export function CatalogProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<CatalogContextValue["status"]>("loading")
  const [error, setError] = React.useState<string | null>(null)
  const [progress, setProgress] = React.useState(0)
  const [catalog, setCatalog] = React.useState<Catalog | null>(null)
  const [streamsReady, setStreamsReady] = React.useState(false)
  const [meta, setMeta] = React.useState<Meta>(EMPTY_META)

  React.useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const [metaData, catalogData] = await Promise.all([
          fetchJson("/data/meta.json", (ratio) => !cancelled && setProgress(ratio * 0.08)),
          fetchJson("/data/channels.json", (ratio) => !cancelled && setProgress(0.08 + ratio * 0.92)),
        ])
        if (cancelled) return
        setMeta(metaData as Meta)
        const doc = catalogData as Omit<Catalog, "channels"> & { channels: ShippedChannel[] }
        setCatalog({ ...doc, channels: doc.channels.map(normalizeChannel) })
        setProgress(1)
        setStatus("ready")
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : String(err))
        setStatus("error")
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  /* Merge lazy stream URLs into the channel objects once both sides exist. */
  React.useEffect(() => {
    if (status !== "ready" || !catalog) return
    let active = true
    void fetchStreamsDoc().then((doc) => {
      if (!active) return
      if (doc) {
        for (const channel of catalog.channels) {
          const entry = doc.streams[channel.id]
          if (!entry) continue
          channel.sources = entry.sources
          if (entry.website) channel.website = entry.website
        }
      }
      // Flip even when the fetch failed so consumers can tell "loaded but
      // empty" from "still coming" and surface their own error states.
      setStreamsReady(true)
    })
    return () => {
      active = false
    }
  }, [catalog, status])

  const index = React.useMemo(
    () => (catalog ? buildIndex(catalog.channels, meta) : EMPTY_INDEX),
    [catalog, meta],
  )

  const getChannel = React.useCallback(
    (id: string | undefined | null) => (id ? index.byId.get(id) : undefined),
    [index],
  )

  const value = React.useMemo<CatalogContextValue>(
    () => ({
      status,
      error,
      progress,
      channels: catalog?.channels ?? [],
      index,
      meta,
      generatedAt: catalog?.generatedAt ?? "",
      getChannel,
      streamsReady,
    }),
    [catalog, error, getChannel, index, meta, progress, status, streamsReady],
  )

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog(): CatalogContextValue {
  const context = React.useContext(CatalogContext)
  if (!context) throw new Error("useCatalog must be used inside <CatalogProvider>")
  return context
}
