import * as React from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { toast } from "sonner"

import { track } from "@vercel/analytics/react"

import {
  useHls,
  type PlayerError,
  type PlayerStatus,
  type QualityOption,
} from "@/hooks/use-hls"
import { useCatalog } from "@/lib/catalog"
import { isRadio } from "@/lib/collections"
import type { Channel, StreamSource } from "@/lib/iptv/types"
import { assessConnection } from "@/lib/network"
import { selectHeaderFallbacks, selectSources } from "@/lib/playback"
import { useLibrary } from "@/stores/library"
import { useSettings } from "@/stores/settings"

export type PlayerMode = "hidden" | "theater" | "mini"

/** How long a source may stay silent at startup before it counts as broken. */
const STARTUP_GRACE_MS = 15_000
/** How long mid-playback buffering may last before failing over. */
const STALL_GRACE_MS = 25_000

export interface PlayOptions {
  sourceIndex?: number
  /** Channel ids that ◀ / ▶ should walk through. */
  queue?: string[]
}

interface PlayerContextValue {
  channel: Channel | null
  sources: StreamSource[]
  source: StreamSource | null
  sourceIndex: number
  queue: string[]
  mode: PlayerMode

  status: PlayerStatus
  error: PlayerError | null
  levels: QualityOption[]
  currentLevel: number
  isNative: boolean
  mutedByPolicy: boolean
  blockedByPolicy: boolean
  isFullscreen: boolean
  volume: number
  muted: boolean
  /** Element in the page that the theater surface is glued to. */
  anchor: HTMLElement | null

  videoRef: React.RefObject<HTMLVideoElement | null>
  stageRef: React.RefObject<HTMLDivElement | null>

  play: (channelId: string, options?: PlayOptions) => void
  stop: () => void
  togglePlay: () => void
  selectSource: (index: number) => void
  retry: () => void
  setLevel: (index: number) => void
  setVolume: (value: number) => void
  toggleMute: () => void
  unmute: () => void
  toggleFullscreen: () => void
  nextChannel: () => void
  prevChannel: () => void
  setAnchor: (element: HTMLElement | null) => void
}

const PlayerContext = React.createContext<PlayerContextValue | null>(null)

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { getChannel, index, streamsReady } = useCatalog()
  const settings = useSettings()
  const setSettings = useSettings((s) => s.set)
  const addRecent = useLibrary((s) => s.addRecent)

  const [channelId, setChannelId] = React.useState<string | null>(null)
  const [sourceIndex, setSourceIndex] = React.useState(0)
  const [useFallbackSources, setUseFallbackSources] = React.useState(false)
  const [queue, setQueue] = React.useState<string[]>([])
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null)
  const [isFullscreen, setIsFullscreen] = React.useState(false)

  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const stageRef = React.useRef<HTMLDivElement | null>(null)
  const triedRef = React.useRef<Set<number>>(new Set())
  const lastRecentRef = React.useRef<string | null>(null)
  const reportRef = React.useRef<(error: PlayerError) => void>(() => {})
  const failoverPendingRef = React.useRef(false)
  const failoverTokenRef = React.useRef(0)
  const startedRef = React.useRef(false)
  const statusRef = React.useRef<PlayerStatus>("idle")

  const channel = channelId ? (getChannel(channelId) ?? null) : null

  const standardSources = React.useMemo(
    () => {
      // Recompute when the lazy stream URLs merge into the channel objects.
      void streamsReady
      return channel ? selectSources(channel, settings.hideHeaderOnly) : []
    },
    [channel, settings.hideHeaderOnly, streamsReady],
  )
  const fallbackSources = React.useMemo(() => {
    if (!channel || !settings.hideHeaderOnly) return []
    return selectHeaderFallbacks(channel, standardSources)
  }, [channel, settings.hideHeaderOnly, standardSources])
  const sources = useFallbackSources && fallbackSources.length ? fallbackSources : standardSources
  const safeIndex = sources.length ? Math.min(sourceIndex, sources.length - 1) : 0
  const source = sources[safeIndex] ?? null
  const attemptKey = `${channelId ?? ""}:${useFallbackSources ? "fallback" : "standard"}:${safeIndex}`

  const play = React.useCallback(
    (id: string, options?: PlayOptions) => {
      if (!getChannel(id)) {
        toast.error("That channel is not in the catalog")
        return
      }
      failoverTokenRef.current += 1
      triedRef.current = new Set()
      setUseFallbackSources(false)
      setChannelId(id)
      setSourceIndex(options?.sourceIndex ?? 0)
      if (options?.queue?.length) setQueue(options.queue)
      if (lastRecentRef.current !== id) {
        lastRecentRef.current = id
        addRecent(id)
      }
    },
    [addRecent, getChannel],
  )

  const stop = React.useCallback(() => {
    videoRef.current?.pause()
    failoverTokenRef.current += 1
    triedRef.current = new Set()
    setUseFallbackSources(false)
    setChannelId(null)
    setSourceIndex(0)
    setAnchor(null)
  }, [])

  /* --- source failover ------------------------------------------------ */
  /**
   * A source has stopped working (hls.js gave up, or the watchdog saw no
   * video). When the viewer's connection measures healthy the next mirror is
   * tried automatically; when the connection itself is slow, stay put and say
   * so — churning through every mirror would only make things worse.
   */
  const tryNextSource = React.useCallback(
    (reason: PlayerError) => {
      if (!channel || reason.kind === "unsupported") return
      triedRef.current.add(safeIndex)

      const next = sources.findIndex((_, i) => !triedRef.current.has(i))
      const giveUp = (error: PlayerError) => {
        track("playback_gave_up", { reason: reason.kind, source: safeIndex + 1, total: sources.length })
        reportRef.current(error)
      }

      if (!settings.autoFailover) {
        giveUp(reason)
        return
      }
      if (next === -1) {
        if (!useFallbackSources && fallbackSources.length) {
          // The normal list is exhausted. Give header-filtered HTTPS links one
          // direct-browser chance before declaring the channel unavailable.
          failoverTokenRef.current += 1
          triedRef.current = new Set()
          setUseFallbackSources(true)
          setSourceIndex(0)
          toast.info("Standard links failed — trying remaining catalog links", {
            description: channel.name,
            duration: 4000,
          })
          return
        }
        giveUp({
          ...reason,
          title: "No working source",
          detail: `Every listed source failed for this channel. ${reason.detail}`,
        })
        return
      }
      if (useFallbackSources) {
        // These are already last-resort attempts; don't let a rough speed
        // estimate prevent the remaining direct links from being tried.
        toast.warning(`Link ${safeIndex + 1} is not working — trying link ${next + 1}`, {
          description: channel.name,
          duration: 4000,
        })
        track("source_failover", { from: safeIndex + 1, to: next + 1, reason: reason.kind })
        setSourceIndex(next)
        return
      }
      if (failoverPendingRef.current) return
      failoverPendingRef.current = true
      const token = failoverTokenRef.current
      void assessConnection().then(({ quality, mbps }) => {
        failoverPendingRef.current = false
        if (token !== failoverTokenRef.current) return
        const speed = mbps != null ? `connection ≈ ${mbps.toFixed(1)} Mb/s` : null
        if (quality === "poor") {
          toast.warning("Your internet connection looks slow", {
            description: speed
              ? `Measured ${speed} — not switching sources automatically; the problem may be your link.`
              : "Not switching sources automatically; the problem may be your link.",
            duration: 6000,
          })
          giveUp(reason)
          return
        }
        toast.warning(`Link ${safeIndex + 1} is not working — trying link ${next + 1}`, {
          description: speed ? `${channel.name} · ${speed}` : channel.name,
          duration: 4000,
        })
        track("source_failover", { from: safeIndex + 1, to: next + 1, reason: reason.kind })
        setSourceIndex(next)
      })
    },
    [channel, safeIndex, settings.autoFailover, sources, fallbackSources, useFallbackSources],
  )

  const hls = useHls({
    src: source?.url ?? null,
    attemptKey,
    videoRef,
    autoPlay: settings.autoplay,
    preferNative: Boolean(channel?.categories.includes("radio")),
    onFatal: tryNextSource,
  })
  reportRef.current = hls.reportFatal
  statusRef.current = hls.status

  /* --- analytics ------------------------------------------------------ */
  // Count actual playback (not just opens) once per channel, and surface
  // autoplay-policy mutes/blocks so audio regressions are visible in prod.
  const watchedRef = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (hls.status === "playing" && channel && watchedRef.current !== channel.id) {
      watchedRef.current = channel.id
      track("channel_watch", { id: channel.id })
    }
  }, [channel, hls.status])
  React.useEffect(() => {
    if (hls.mutedByPolicy) track("autoplay_muted", {})
  }, [hls.mutedByPolicy])
  React.useEffect(() => {
    if (hls.blockedByPolicy) track("autoplay_blocked", {})
  }, [hls.blockedByPolicy])

  /* --- dead-source watchdog ------------------------------------------- */
  // Real playback progress is the source of truth. The status label can lag
  // or race the element's events ("buffering" while frames already flow),
  // which used to fail healthy sources over — so before declaring a source
  // dead, check that media has actually stopped arriving.
  const lastProgressRef = React.useRef(0)
  React.useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTime = () => {
      lastProgressRef.current = performance.now()
    }
    video.addEventListener("timeupdate", onTime)
    return () => video.removeEventListener("timeupdate", onTime)
  }, [])

  // Sources that "connect" but never produce media fail without ever raising
  // an hls.js error — treat a silent source as broken after a grace period.
  React.useEffect(() => {
    startedRef.current = false
  }, [attemptKey])

  React.useEffect(() => {
    if (hls.status === "playing") startedRef.current = true
  }, [hls.status])

  React.useEffect(() => {
    if (!channel || !source) return
    const status = hls.status
    if (status === "error" || status === "paused" || status === "playing") return
    const grace = startedRef.current ? STALL_GRACE_MS : STARTUP_GRACE_MS
    const timer = window.setTimeout(() => {
      const video = videoRef.current
      if (!video || video.paused) return
      const now = statusRef.current
      if (now === "playing" || now === "paused" || now === "error") return
      // Media arriving within the grace window means the stream is healthy,
      // whatever the status label says.
      if (video.currentTime > 0 && performance.now() - lastProgressRef.current < grace) return
      tryNextSource({
        kind: "network",
        title: "Stream is not responding",
        detail: "No audio or video has come through for a while. The broadcaster may be offline or overloaded.",
      })
    }, grace)
    return () => window.clearTimeout(timer)
  }, [attemptKey, channel, source, hls.status, tryNextSource])

  /* --- transport ------------------------------------------------------ */
  const togglePlay = React.useCallback(() => {
    const video = videoRef.current
    if (!video || !channel) return
    if (video.paused) video.play().catch(() => undefined)
    else video.pause()
  }, [channel])

  const selectSource = React.useCallback((i: number) => {
    failoverTokenRef.current += 1
    triedRef.current = new Set()
    setSourceIndex(i)
  }, [])

  const retry = React.useCallback(() => {
    failoverTokenRef.current += 1
    triedRef.current = new Set()
    hls.retry()
  }, [hls.retry])

  /* --- volume --------------------------------------------------------- */
  React.useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.volume = settings.volume
    video.muted = settings.muted || hls.mutedByPolicy
  }, [channelId, hls.mutedByPolicy, settings.muted, settings.volume, sourceIndex])

  const setVolume = React.useCallback(
    (value: number) => {
      const v = Math.min(1, Math.max(0, value))
      if (v > 0) hls.clearPolicyMute()
      setSettings({ volume: v, muted: v === 0 })
    },
    [hls.clearPolicyMute, setSettings],
  )
  const toggleMute = React.useCallback(() => {
    const video = videoRef.current
    if (settings.muted || hls.mutedByPolicy) {
      // Clear the policy mute first so the apply-effect can't re-mute us.
      hls.clearPolicyMute()
      setSettings({ muted: false, volume: settings.volume || 0.8 })
      if (video) {
        video.muted = false
        if (video.paused) video.play()?.catch(() => undefined)
      }
    } else {
      setSettings({ muted: true })
      if (video) video.muted = true
    }
  }, [hls.clearPolicyMute, hls.mutedByPolicy, setSettings, settings.muted, settings.volume, videoRef])
  const unmute = React.useCallback(() => {
    const video = videoRef.current
    hls.clearPolicyMute()
    setSettings({ muted: false, volume: settings.volume || 0.8 })
    if (video) {
      video.muted = false
      if (video.paused) video.play()?.catch(() => undefined)
    }
  }, [hls.clearPolicyMute, setSettings, settings.volume, videoRef])

  /* --- fullscreen ----------------------------------------------------- */
  type WebKitVideo = HTMLVideoElement & {
    webkitEnterFullscreen?: () => void
    webkitExitFullscreen?: () => void
    webkitDisplayingFullscreen?: boolean
  }

  /** On a phone, fullscreen means the show — landscape, edge to edge. */
  const lockLandscape = React.useCallback(() => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>
      }
      orientation?.lock?.("landscape")?.catch(() => undefined)
    } catch {
      /* orientation lock is a progressive enhancement */
    }
  }, [])

  const unlockOrientation = React.useCallback(() => {
    try {
      screen.orientation?.unlock?.()
    } catch {
      /* not supported everywhere */
    }
  }, [])

  const toggleFullscreen = React.useCallback(() => {
    const stage = stageRef.current
    const video = videoRef.current as WebKitVideo | null

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined)
      return
    }
    if (video?.webkitDisplayingFullscreen) {
      video.webkitExitFullscreen?.()
      return
    }

    // iPhone Safari has no element fullscreen; its native video player is the
    // one that rotates and fills the screen there — so hand the video over.
    if (stage?.requestFullscreen) {
      stage
        .requestFullscreen()
        .then(() => lockLandscape())
        .catch(() => {
          if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen()
          else toast.error("Fullscreen was blocked by the browser")
        })
    } else if (video?.webkitEnterFullscreen) {
      video.webkitEnterFullscreen()
    } else {
      toast.error("Fullscreen was blocked by the browser")
    }
  }, [lockLandscape, stageRef, videoRef])

  React.useEffect(() => {
    const onFullscreen = () => {
      const active = Boolean(document.fullscreenElement)
      setIsFullscreen(active)
      if (!active) unlockOrientation()
    }
    document.addEventListener("fullscreenchange", onFullscreen)

    // iPhone's native video fullscreen never fires fullscreenchange.
    const video = videoRef.current as WebKitVideo | null
    const onNativeEnter = () => setIsFullscreen(true)
    const onNativeExit = () => setIsFullscreen(false)
    video?.addEventListener("webkitbeginfullscreen", onNativeEnter)
    video?.addEventListener("webkitendfullscreen", onNativeExit)

    return () => {
      document.removeEventListener("fullscreenchange", onFullscreen)
      video?.removeEventListener("webkitbeginfullscreen", onNativeEnter)
      video?.removeEventListener("webkitendfullscreen", onNativeExit)
    }
  }, [unlockOrientation, videoRef])

  /* --- channel stepping ---------------------------------------------- */
  const effectiveQueue = React.useMemo(() => {
    if (!channel) return []
    // Stepping stays within the same medium: radio cycles radio, TV cycles TV.
    const radio = isRadio(channel)
    const match = (id: string) => {
      const c = index.byId.get(id)
      return !!c && isRadio(c) === radio
    }
    const scoped =
      queue.length > 1
        ? queue.filter(match)
        : (index.byCountry.get(channel.country) ?? []).map((c) => c.id).filter(match)
    if (scoped.length > 1) return scoped
    return index.channels.filter((c) => isRadio(c) === radio).map((c) => c.id)
  }, [channel, index, queue])

  const step = React.useCallback(
    (delta: number) => {
      if (!channelId || effectiveQueue.length < 2) return
      const at = effectiveQueue.indexOf(channelId)
      const nextAt = at === -1 ? 0 : (at + delta + effectiveQueue.length) % effectiveQueue.length
      navigate(`/watch/${encodeURIComponent(effectiveQueue[nextAt])}`)
    },
    [channelId, effectiveQueue, navigate],
  )

  const nextChannel = React.useCallback(() => step(1), [step])
  const prevChannel = React.useCallback(() => step(-1), [step])

  /* --- OS media controls --------------------------------------------- */
  React.useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return
    if (!channel) {
      navigator.mediaSession.metadata = null
      return
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: channel.name,
        artist: "Vunta",
        album: "Live TV",
        artwork: channel.logo ? [{ src: channel.logo, sizes: "512x512", type: "image/png" }] : [],
      })
      navigator.mediaSession.setActionHandler("play", () => togglePlay())
      navigator.mediaSession.setActionHandler("pause", () => togglePlay())
      navigator.mediaSession.setActionHandler("previoustrack", () => prevChannel())
      navigator.mediaSession.setActionHandler("nexttrack", () => nextChannel())
    } catch {
      /* media metadata is best-effort */
    }
  }, [channel, nextChannel, prevChannel, togglePlay])

  const mode: PlayerMode = !channelId
    ? "hidden"
    : location.pathname.startsWith("/watch/")
      ? "theater"
      : "mini"

  const value = React.useMemo<PlayerContextValue>(
    () => ({
      channel,
      sources,
      source,
      sourceIndex: safeIndex,
      queue: effectiveQueue,
      mode,
      status: hls.status,
      error: hls.error,
      levels: hls.levels,
      currentLevel: hls.currentLevel,
      isNative: hls.isNative,
      mutedByPolicy: hls.mutedByPolicy,
      blockedByPolicy: hls.blockedByPolicy,
      isFullscreen,
      volume: settings.volume,
      muted: settings.muted || hls.mutedByPolicy,
      anchor,
      videoRef,
      stageRef,
      play,
      stop,
      togglePlay,
      selectSource,
      retry,
      setLevel: hls.setLevel,
      setVolume,
      toggleMute,
      unmute,
      toggleFullscreen,
      nextChannel,
      prevChannel,
      setAnchor,
    }),
    [
      anchor,
      channel,
      effectiveQueue,
      hls,
      isFullscreen,
      mode,
      nextChannel,
      play,
      prevChannel,
      retry,
      safeIndex,
      selectSource,
      setVolume,
      settings.muted,
      settings.volume,
      source,
      sources,
      stop,
      toggleFullscreen,
      toggleMute,
      togglePlay,
      unmute,
    ],
  )

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
}

export function usePlayer(): PlayerContextValue {
  const context = React.useContext(PlayerContext)
  if (!context) throw new Error("usePlayer must be used inside <PlayerProvider>")
  return context
}
