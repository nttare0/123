import * as React from "react"
import { useSearchParams } from "react-router-dom"

import {
  crossedNewYear,
  currentEvent,
  eventFor,
  markNyeSeen,
  nyeSeen,
  parseSeasonOverride,
  type SeasonalEvent,
  type SeasonalKind,
  type SeasonalOverride,
} from "@/lib/seasonal"
import { cn } from "@/lib/utils"

const OVERRIDE_KEY = "seasonal:override"

function readStoredOverride(): SeasonalOverride | null {
  try {
    return parseSeasonOverride(sessionStorage.getItem(OVERRIDE_KEY))
  } catch {
    return null
  }
}

/** The effective ?season= preview override (URL wins; sticky for the tab). */
export function useSeasonalOverride(): SeasonalOverride | null {
  const [params] = useSearchParams()
  const urlOverride = parseSeasonOverride(params.get("season"))
  React.useEffect(() => {
    if (!urlOverride) return
    try {
      sessionStorage.setItem(OVERRIDE_KEY, urlOverride)
    } catch {
      /* ignore */
    }
  }, [urlOverride])
  return urlOverride ?? readStoredOverride()
}

/**
 * The seasonal look: ?season= preview overrides (sticky for the tab;
 * ?season=none returns to normal), otherwise the real date window.
 * Recomputed every minute for the date path.
 */
export function useSeasonalEvent(): SeasonalEvent | null {
  const chosen = useSeasonalOverride()

  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60_000)
    return () => window.clearInterval(id)
  }, [])

  return React.useMemo(() => {
    if (chosen === "none") return null
    if (chosen) return eventFor(chosen)
    return currentEvent()
  }, [chosen, tick])
}

/* Per-event look: greeting chip, top strip, big greeting and falling particles. */
interface Theme {
  chip: string
  strip: string
  subtitle: string
  particles: { glyph: string | null; color: string }[]
}

const THEMES: Record<SeasonalKind, Theme> = {
  christmas: {
    chip: "bg-red-600 text-white",
    strip: "bg-gradient-to-r from-red-600 via-green-500 to-red-600",
    subtitle: "Wishing you warm holidays and great watching.",
    particles: [
      { glyph: "❄", color: "#ffffff" },
      { glyph: "✦", color: "#bbf7d0" },
      { glyph: "❅", color: "#e0f2fe" },
    ],
  },
  halloween: {
    chip: "bg-orange-600 text-white",
    strip: "bg-gradient-to-r from-orange-500 via-purple-600 to-orange-500",
    subtitle: "Spooky good watching tonight.",
    particles: [
      { glyph: "🦇", color: "" },
      { glyph: "✦", color: "#fdba74" },
      { glyph: "✦", color: "#d8b4fe" },
    ],
  },
  "new-year": {
    chip: "bg-amber-500 text-white",
    strip: "bg-gradient-to-r from-amber-400 via-pink-500 to-sky-500",
    subtitle: "Wishing you a great year of watching.",
    particles: [
      { glyph: null, color: "#dc2626" },
      { glyph: null, color: "#f59e0b" },
      { glyph: null, color: "#22c55e" },
      { glyph: null, color: "#3b82f6" },
      { glyph: null, color: "#ec4899" },
      { glyph: null, color: "#a855f7" },
    ],
  },
  valentines: {
    chip: "bg-pink-600 text-white",
    strip: "bg-gradient-to-r from-rose-500 via-pink-500 to-rose-500",
    subtitle: "Sharing the love with great channels.",
    particles: [
      { glyph: "♥", color: "#fb7185" },
      { glyph: "♥", color: "#f9a8d4" },
      { glyph: "❤", color: "#fecdd3" },
    ],
  },
}

const HATS: Record<SeasonalEvent["hat"], React.ReactNode> = {
  santa: (
    <svg viewBox="0 0 24 24" className="size-full">
      <path d="M4.5 14 12 2.5 19.5 14Z" fill="#dc2626" />
      <rect x="2.5" y="13.2" width="19" height="4" rx="2" fill="#f8fafc" />
      <circle cx="12" cy="2.8" r="2.2" fill="#f8fafc" />
    </svg>
  ),
  witch: (
    <svg viewBox="0 0 24 24" className="size-full">
      <path d="M2.5 15 12 2 21.5 15Z" fill="#7c3aed" />
      <rect x="1" y="14.2" width="22" height="3.2" rx="1.6" fill="#18181b" />
      <rect x="7" y="11" width="10" height="2.4" rx="1" fill="#18181b" />
    </svg>
  ),
  party: (
    <svg viewBox="0 0 24 24" className="size-full">
      <path d="M5 15.5 12 2.5 19 15.5Z" fill="#f59e0b" />
      <circle cx="12" cy="2.8" r="2.1" fill="#ef4444" />
    </svg>
  ),
  heart: (
    <svg viewBox="0 0 24 24" className="size-full">
      <path
        d="M12 21s-7-4.5-9-9c-1.2-2.8.6-6 3.6-6 2 0 3.5 1.2 5.4 3.4C13.9 6.2 15.4 5 17.4 5c3 0 4.8 3.2 3.6 6-2 4.5-9 10-9 10z"
        fill="#ec4899"
      />
    </svg>
  ),
}

/** An event hat for the brand tile. Parent must be relative. */
export function SeasonalHat({ event, className }: { event: SeasonalEvent | null; className?: string }) {
  if (!event) return null
  return (
    <span
      className={cn(
        "pointer-events-none absolute -top-3 -right-2.5 z-10 size-7 rotate-[18deg] drop-shadow-md",
        className,
      )}
      aria-hidden
    >
      {HATS[event.hat]}
    </span>
  )
}

/** The festive greeting chip — vibrant so it reads at a glance. */
export function SeasonalBadge({ event }: { event: SeasonalEvent }) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold text-white shadow-md",
        THEMES[event.kind].chip,
      )}
    >
      <span aria-hidden>{event.emoji}</span>
      {event.label}
    </p>
  )
}

/** A thin festive gradient across the very top of the window. */
export function SeasonalStrip({ event }: { event: SeasonalEvent | null }) {
  if (!event) return null
  return <div aria-hidden className={cn("fixed inset-x-0 top-0 z-[70] h-1.5", THEMES[event.kind].strip)} />
}

/**
 * The festive welcome: greets you when you enter during an event. A preview
 * (?season=…) shows it every time; a real window shows it once a day, and
 * New Year keeps its midnight moment (once per year, per device).
 */
export function SeasonalBurst() {
  const event = useSeasonalEvent()
  const override = useSeasonalOverride()
  const preview = override !== null && override !== "none"
  const kind = event?.kind ?? null
  const [show, setShow] = React.useState(false)

  React.useEffect(() => {
    if (!kind) return

    if (preview) {
      setShow(true)
      return
    }

    if (kind === "new-year") {
      const maybeShow = () => {
        const now = new Date()
        if (currentEvent(now)?.kind !== "new-year") return
        if (now.getMonth() !== 0 || now.getDate() !== 1) return
        if (nyeSeen(now.getFullYear())) return
        markNyeSeen(now.getFullYear())
        setShow(true)
      }

      maybeShow()

      let prev = new Date()
      const id = window.setInterval(() => {
        const now = new Date()
        if (crossedNewYear(prev, now)) maybeShow()
        prev = now
      }, 20_000)
      return () => window.clearInterval(id)
    }

    // Real windows: greet once per day per device.
    const key = `seasonal:welcome:${kind}:${new Date().toISOString().slice(0, 10)}`
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, "1")
    } catch {
      /* private mode: just show it */
    }
    setShow(true)
  }, [kind, preview])

  React.useEffect(() => {
    if (!show) return
    const t = window.setTimeout(() => setShow(false), 10_000)
    return () => window.clearTimeout(t)
  }, [show])

  if (!show || !event) return null
  const theme = THEMES[event.kind]
  // The real burst fires on Jan 1; a December preview greets the incoming year.
  const now = new Date()
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear()
  const title = event.kind === "new-year" ? `Happy ${year} 🎉` : `${event.label} ${event.emoji}`
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-hidden"
      role="status"
      aria-live="polite"
    >
      <div className="absolute inset-0 bg-black/45" aria-hidden />
      {Array.from({ length: 30 }, (_, i) => {
        const spec = theme.particles[i % theme.particles.length]
        return (
          <span
            key={i}
            aria-hidden
            className={cn(
              "absolute top-0 motion-safe:animate-[confetti-fall_linear_infinite]",
              spec.glyph ? "text-2xl leading-none" : "w-2 rounded-sm",
            )}
            style={{
              left: `${(i * 37) % 100}%`,
              ...(spec.glyph
                ? { color: spec.color || undefined }
                : { height: 10 + (i % 3) * 6, background: spec.color }),
              animationDuration: `${2.8 + (i % 5) * 0.7}s`,
              animationDelay: `${(i % 7) * 0.4}s`,
            }}
          >
            {spec.glyph}
          </span>
        )
      })}
      <button
        type="button"
        onClick={() => setShow(false)}
        className="relative rounded-3xl border bg-background px-12 py-10 text-center shadow-2xl"
      >
        <div className="text-4xl font-bold tracking-tight">{title}</div>
        <div className="mt-2 text-sm text-muted-foreground">{theme.subtitle}</div>
      </button>
    </div>
  )
}
