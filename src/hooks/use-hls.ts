import * as React from "react"
import type HlsT from "hls.js"
import type { HlsConfig } from "hls.js"

type HlsModule = typeof import("hls.js")
let hlsModulePromise: Promise<HlsModule> | null = null

/** hls.js is only needed once a stream actually plays — keep it out of the first load. */
function loadHlsModule(): Promise<HlsModule> {
  return (hlsModulePromise ??= import("hls.js"))
}

type DashModule = typeof import("dashjs")
let dashModulePromise: Promise<DashModule> | null = null

/** dash.js (MPEG-DASH) is even rarer than hls.js — load it only for .mpd streams. */
function loadDashModule(): Promise<DashModule> {
  return (dashModulePromise ??= import("dashjs"))
}

export type PlayerStatus = "idle" | "loading" | "buffering" | "playing" | "paused" | "error"

export interface QualityOption {
  index: number
  label: string
  height: number
  bitrate: number
}

export interface PlayerError {
  kind: "network" | "media" | "unsupported" | "unknown"
  title: string
  detail: string
}

export interface UseHlsOptions {
  src: string | null
  /** Reload even when two attempts happen to use the same URL. */
  attemptKey?: string
  videoRef: React.RefObject<HTMLVideoElement | null>
  autoPlay?: boolean
  /** Play plain audio/video streams (MP3, AAC, …) with the native pipeline instead of hls.js. */
  preferNative?: boolean
  /** Called once per source when hls.js gives up — used to fail over to the next URL. */
  onFatal?: (error: PlayerError) => void
}

const HLS_CONFIG: Partial<HlsConfig> = {
  enableWorker: true,
  backBufferLength: 30,
  manifestLoadingTimeOut: 12_000,
  manifestLoadingMaxRetry: 2,
  manifestLoadingRetryDelay: 1_000,
  levelLoadingTimeOut: 12_000,
  levelLoadingMaxRetry: 2,
  fragLoadingTimeOut: 20_000,
  fragLoadingMaxRetry: 3,
  fragLoadingRetryDelay: 1_000,
  startFragPrefetch: true,
  // Live TV: stay close to the live edge but keep slack for shaky links.
  liveSyncDurationCount: 3,
  liveMaxLatencyDurationCount: 10,
}

export function useHls({ src, attemptKey, videoRef, autoPlay = true, preferNative = false, onFatal }: UseHlsOptions) {
  const [status, setStatus] = React.useState<PlayerStatus>("idle")
  const [error, setError] = React.useState<PlayerError | null>(null)
  const [levels, setLevels] = React.useState<QualityOption[]>([])
  const [currentLevel, setCurrentLevel] = React.useState(-1)
  const [isNative, setIsNative] = React.useState(false)
  const [mutedByPolicy, setMutedByPolicy] = React.useState(false)
  const [blockedByPolicy, setBlockedByPolicy] = React.useState(false)
  const [nonce, setNonce] = React.useState(0)

  const hlsRef = React.useRef<HlsT | null>(null)
  const recoveryRef = React.useRef({ network: 0, media: 0 })
  const fatalRef = React.useRef(false)
  const onFatalRef = React.useRef(onFatal)
  onFatalRef.current = onFatal

  const fail = React.useCallback((next: PlayerError) => {
    if (fatalRef.current) return
    fatalRef.current = true
    setStatus("error")
    setError(next)
    onFatalRef.current?.(next)
  }, [])

  const attemptPlay = React.useCallback(() => {
    const video = videoRef.current
    if (!video || !autoPlay) return
    video.play()?.catch((err: unknown) => {
      // Only the autoplay policy justifies a muted retry. An AbortError means a
      // newer load took over (source switch) — muting here is what killed audio.
      if (!(err instanceof DOMException && err.name === "NotAllowedError")) return
      video.muted = true
      video
        .play()
        ?.then(() => setMutedByPolicy(true))
        .catch(() => setBlockedByPolicy(true))
    })
  }, [autoPlay, videoRef])

  /** User asked for sound: forget the policy mute so the UI and element agree. */
  const clearPolicyMute = React.useCallback(() => {
    setMutedByPolicy(false)
    setBlockedByPolicy(false)
  }, [])

  React.useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (!src) {
      setStatus("idle")
      setError(null)
      setLevels([])
      return
    }

    fatalRef.current = false
    recoveryRef.current = { network: 0, media: 0 }
    setStatus("loading")
    setError(null)
    setLevels([])
    setCurrentLevel(-1)
    setMutedByPolicy(false)
    setBlockedByPolicy(false)

    let hls: HlsT | null = null
    let disposed = false

    const isHlsUrl = /\.m3u8(\?|#|$)/i.test(src)
    const isDashUrl = /\.mpd(\?|#|$)/i.test(src)
    // Direct media files (MP4/WebM/TS video, MP3/AAC/Ogg audio) play via the
    // media element too — hls.js and dash.js only parse manifests and would
    // fail them with a parse error.
    const isDirectMedia = /\.(mp4|webm|ogv|ts|mkv|mp3|aac|ogg|oga|opus)(\?|#|$)/i.test(src)

    /* --- MPEG-DASH (dash.js) ----------------------------------------- */
    if (isDashUrl) {
      let dash: { destroy: () => void } | null = null
      void loadDashModule().then(({ MediaPlayer }) => {
        if (disposed) return
        const player = MediaPlayer().create()
        dash = player
        let started = false
        video.addEventListener("playing", () => (started = true), { once: true })
        player.on(MediaPlayer.events.ERROR, () => {
          // Before playback starts an error is fatal (fail over to the next
          // source); once running, dash.js recovers segment hiccups itself.
          if (disposed || started) return
          fail({
            kind: "network",
            title: "Stream unreachable",
            detail: "The broadcaster's server did not respond. It may be offline, geo-blocked, or refusing browser requests.",
          })
        })
        player.initialize(video, src, autoPlay)
        attemptPlay()
      })
      return () => {
        disposed = true
        try {
          dash?.destroy()
        } catch {
          /* ignore */
        }
        video.removeAttribute("src")
        try {
          video.load()
        } catch {
          /* ignore */
        }
      }
    }

    /* --- plain streams (radio MP3/AAC/Ogg, MP4/WebM/TS video) --------- */
    if ((preferNative || isDirectMedia) && !isHlsUrl) {
      setIsNative(true)
      video.src = src
      attemptPlay()
      return () => {
        disposed = true
        video.removeAttribute("src")
        try {
          video.load()
        } catch {
          /* ignore */
        }
      }
    }

    void loadHlsModule().then(({ default: Hls, ErrorTypes, Events }) => {
    if (disposed) return

    if (Hls.isSupported()) {
      setIsNative(false)
      hls = new Hls(HLS_CONFIG)
      hlsRef.current = hls

      hls.on(Events.MANIFEST_PARSED, () => {
        if (!hls) return
        setLevels(
          hls.levels
            .map((level, index) => ({
              index,
              height: level.height,
              bitrate: level.bitrate,
              label:
                level.name ||
                (level.height
                  ? `${level.height}p`
                  : `${Math.round(level.bitrate / 1000)} kbps`),
            }))
            .filter(
              (option, index, all) =>
                all.findIndex((o) => o.height === option.height && o.bitrate === option.bitrate) ===
                index,
            )
            .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate),
        )
        attemptPlay()
      })

      hls.on(Events.LEVEL_SWITCHED, (_event, data) => setCurrentLevel(data.level))

      hls.on(Events.ERROR, (_event, data) => {
        if (!data.fatal) return
        const kind =
          data.type === ErrorTypes.NETWORK_ERROR
            ? "network"
            : data.type === ErrorTypes.MEDIA_ERROR
              ? "media"
              : "unknown"

        if (kind === "network" && recoveryRef.current.network < 2 && hls) {
          recoveryRef.current.network += 1
          // A fatal manifest load is not resumed by startLoad(): without a
          // MANIFEST_LOADING event there is no request left to resume. Reload
          // the source so the existing retry limit eventually reaches failover.
          hls.loadSource(src)
          return
        }
        if (kind === "media" && recoveryRef.current.media < 2 && hls) {
          recoveryRef.current.media += 1
          hls.recoverMediaError()
          return
        }

        fail({
          kind,
          title:
            kind === "network"
              ? "Stream unreachable"
              : kind === "media"
                ? "Playback error"
                : "This stream cannot be played here",
          detail:
            kind === "network"
              ? "The broadcaster's server did not respond. It may be offline, geo-blocked, or refusing browser requests."
              : data.error?.message || data.details || "The media pipeline failed and could not recover.",
        })
      })

      hls.loadSource(src)
      hls.attachMedia(video)
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // Safari / iOS: native HLS
      setIsNative(true)
      video.src = src
      attemptPlay()
    } else {
      fail({
        kind: "unsupported",
        title: "HLS is not supported in this browser",
        detail: "Try Chrome, Edge, Firefox or Safari to watch live streams.",
      })
    }
    })

    return () => {
      disposed = true
      if (hls) {
        hls.destroy()
        if (hlsRef.current === hls) hlsRef.current = null
      }
      video.removeAttribute("src")
      try {
        video.load()
      } catch {
        /* ignore */
      }
    }
  }, [attemptKey, attemptPlay, fail, nonce, preferNative, src, videoRef])

  /* --- element-level state ------------------------------------------- */
  React.useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onPlaying = () => {
      setStatus("playing")
      setBlockedByPolicy(false)
      // Healthy again: drop any error overlay a watchdog or transient failure
      // left behind, and let future failures notify again.
      fatalRef.current = false
      setError(null)
    }
    const onWaiting = () => setStatus((s) => (s === "error" ? s : "buffering"))
    const onPause = () => setStatus((s) => (s === "error" || s === "buffering" ? s : "paused"))
    const onLoaded = () => setStatus((s) => (s === "loading" ? "buffering" : s))
    const onError = () => {
      if (isNative) {
        fail({
          kind: "network",
          title: "Stream unreachable",
          detail: "This playlist could not be loaded. It may be offline or geo-blocked.",
        })
      }
    }

    video.addEventListener("playing", onPlaying)
    video.addEventListener("waiting", onWaiting)
    video.addEventListener("pause", onPause)
    video.addEventListener("loadedmetadata", onLoaded)
    video.addEventListener("error", onError)
    return () => {
      video.removeEventListener("playing", onPlaying)
      video.removeEventListener("waiting", onWaiting)
      video.removeEventListener("pause", onPause)
      video.removeEventListener("loadedmetadata", onLoaded)
      video.removeEventListener("error", onError)
    }
  }, [fail, isNative, src, videoRef])

  const setLevel = React.useCallback((index: number) => {
    const hls = hlsRef.current
    if (!hls) return
    hls.currentLevel = index
    setCurrentLevel(index)
  }, [])

  const retry = React.useCallback(() => {
    fatalRef.current = false
    recoveryRef.current = { network: 0, media: 0 }
    setError(null)
    setNonce((n) => n + 1)
  }, [])

  /** Surface a failure decided outside hls.js (e.g. a stall watchdog). Unlike the internal fail path this never re-notifies onFatal. */
  const reportFatal = React.useCallback((next: PlayerError) => {
    if (fatalRef.current) return
    fatalRef.current = true
    setStatus("error")
    setError(next)
  }, [])

  return {
    status,
    error,
    levels,
    currentLevel,
    setLevel,
    isNative,
    mutedByPolicy,
    blockedByPolicy,
    clearPolicyMute,
    retry,
    reportFatal,
  }
}
