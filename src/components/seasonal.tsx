import * as React from "react"
import { useSearchParams } from "react-router-dom"

import {
  crossedNewYear,
  effectiveEvent,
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

  return React.useMemo(() => effectiveEvent(chosen), [chosen, tick])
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
  thanksgiving: {
    chip: "bg-amber-700 text-white",
    strip: "bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700",
    subtitle: "Enjoy the feast — and something good to watch.",
    particles: [
      { glyph: "🍁", color: "" },
      { glyph: "🍂", color: "" },
      { glyph: "🦃", color: "" },
    ],
  },
  // Remembrance: no confetti, no colour — a mourning strip and a dark chip.
  kwibuka: {
    chip: "bg-purple-950 text-purple-100",
    strip: "bg-gradient-to-r from-neutral-950 via-purple-950 to-neutral-950",
    subtitle: "Remembering the victims of the 1994 Genocide against the Tutsi.",
    particles: [],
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
  pilgrim: (
    <svg viewBox="0 0 24 24" className="size-full">
      <rect x="1.5" y="14.2" width="21" height="2.8" rx="1.4" fill="#292524" />
      <path d="M5 15V7.5C5 6.7 5.7 6 6.5 6h11c.8 0 1.5.7 1.5 1.5V15Z" fill="#292524" />
      <rect x="8.8" y="9.2" width="6.4" height="2.4" rx="0.6" fill="#f59e0b" />
      <rect x="10.7" y="8.4" width="2.6" height="4" rx="0.6" fill="#fbbf24" />
      <rect x="11.5" y="9.5" width="1" height="1.8" fill="#292524" />
    </svg>
  ),
  // The Kwibuka Flame of Hope: a grey flame with a violet heart.
  flame: (
    <svg viewBox="0 0 24 24" className="size-full">
      <path
        d="M12 1.5c1.2 4.2 5.4 6.6 5.4 12.2a5.4 5.4 0 0 1-10.8 0c0-2.6 1.2-4.3 2.7-6 .8 1.6 1.7 2.5 2.7 3.4-.8-3.4-.9-6.7 0-9.6z"
        fill="#d4d4d8"
      />
      <path
        d="M12 10.5c.7 2.2 2.6 3.4 2.6 6.2a2.6 2.6 0 0 1-5.2 0c0-1.5.8-2.5 1.7-3.5.3.8.7 1.2 1.1 1.6-.3-1.7-.4-3-.2-4.3z"
        fill="#8b5cf6"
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

/**
 * During remembrance the browser tab itself changes: the favicon becomes
 * the flame, and it is restored the moment the window ends.
 */
export function SeasonalFavicon({ event }: { event: SeasonalEvent | null }) {
  const remember = event?.style === "remembrance"
  const saved = React.useRef<Map<HTMLLinkElement, string>>(new Map())

  React.useEffect(() => {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'))
    for (const link of links) {
      if (!saved.current.has(link)) saved.current.set(link, link.getAttribute("href") ?? "/favicon.svg")
      link.setAttribute("href", remember ? "/favicon-kwibuka.svg" : saved.current.get(link)!)
    }
    return () => {
      for (const link of links) link.setAttribute("href", saved.current.get(link)!)
    }
  }, [remember])

  return null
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
 * The festive welcome: greets you every time you enter during an event —
 * nothing to skip and no way around it (a real event cannot be hidden by
 * any URL). New Year also animates the midnight moment for sessions that
 * are already open.
 */
export function SeasonalBurst() {
  const event = useSeasonalEvent()
  const kind = event?.kind ?? null
  const [show, setShow] = React.useState(false)

  React.useEffect(() => {
    if (!kind) return
    setShow(true)

    if (kind !== "new-year") return
    let prev = new Date()
    const id = window.setInterval(() => {
      const now = new Date()
      if (crossedNewYear(prev, now)) setShow(true)
      prev = now
    }, 20_000)
    return () => window.clearInterval(id)
  }, [kind])

  React.useEffect(() => {
    if (!show) return
    const t = window.setTimeout(() => setShow(false), 10_000)
    return () => window.clearTimeout(t)
  }, [show])

  if (!show || !event) return null

  // Remembrance: a quiet flame and words — no confetti, no celebration.
  if (event.style === "remembrance") {
    return (
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center"
        role="status"
        aria-live="polite"
      >
        <div className="absolute inset-0 bg-black/70" aria-hidden />
        <button
          type="button"
          onClick={() => setShow(false)}
          className="relative max-w-sm rounded-3xl border border-purple-900/70 bg-neutral-950 px-10 py-9 text-center text-neutral-100 shadow-2xl"
        >
          <span className="mx-auto block size-16" aria-hidden>
            {HATS.flame}
          </span>
          <div className="mt-4 text-3xl font-semibold tracking-tight">Kwibuka</div>
          <div className="mt-2 text-sm leading-relaxed text-neutral-300">
            Remembering the victims of the 1994 Genocide against the Tutsi.
          </div>
          <div className="mt-3 text-xs uppercase tracking-[0.22em] text-purple-300">
            Remember · Unite · Renew
          </div>
          <div className="mt-1.5 text-xs text-neutral-400">Never again.</div>
        </button>
      </div>
    )
  }

  const theme = THEMES[event.kind]
  // On Jan 1 the greeting shows the new year; a December entry greets the incoming one.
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
      {theme.particles.length
        ? Array.from({ length: 30 }, (_, i) => {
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
          })
        : null}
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
