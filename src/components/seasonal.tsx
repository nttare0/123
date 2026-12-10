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

/**
 * The seasonal look: ?season= preview overrides (sticky for the tab, so
 * navigating keeps the look; ?season=none returns to normal), otherwise
 * the real date window. Recomputed every minute for the date path.
 */
export function useSeasonalEvent(): SeasonalEvent | null {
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
  const chosen = urlOverride ?? readStoredOverride()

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

/** A tiny event hat for the brand tile. Parent must be relative. */
export function SeasonalHat({ event, className }: { event: SeasonalEvent | null; className?: string }) {
  if (!event) return null
  return (
    <span
      className={cn("pointer-events-none absolute -top-2.5 -right-2 z-10 size-5 rotate-[18deg]", className)}
      aria-hidden
    >
      {HATS[event.hat]}
    </span>
  )
}

/** A quiet pill that names the current seasonal moment. */
export function SeasonalBadge({ event }: { event: SeasonalEvent }) {
  return (
    <p className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
      <span aria-hidden>{event.emoji}</span>
      {event.label}
    </p>
  )
}

const CONFETTI_COLORS = ["#dc2626", "#f59e0b", "#22c55e", "#3b82f6", "#ec4899", "#a855f7"]

/**
 * Once per year (per device), the app wishes a happy new year — at midnight
 * if it is open, or on the first visit on New Year's Day.
 */
export function NewYearBurst() {
  const [params] = useSearchParams()
  const override = parseSeasonOverride(params.get("season")) ?? readStoredOverride()
  const preview = override === "new-year"
  const [show, setShow] = React.useState(false)

  React.useEffect(() => {
    // Preview (?season=new-year): show the burst on demand, without ever
    // consuming the once-a-year greeting.
    if (preview) {
      setShow(true)
      return
    }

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
  }, [preview])

  React.useEffect(() => {
    if (!show) return
    const t = window.setTimeout(() => setShow(false), 10_000)
    return () => window.clearTimeout(t)
  }, [show])

  if (!show) return null
  // The real burst fires on Jan 1; a December preview greets the incoming year.
  const now = new Date()
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear()
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-hidden"
      role="status"
      aria-live="polite"
    >
      <div className="absolute inset-0 bg-black/45" aria-hidden />
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute top-0 w-2 rounded-sm motion-safe:animate-[confetti-fall_linear_infinite]"
          style={{
            left: `${(i * 37) % 100}%`,
            height: 10 + (i % 3) * 6,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDuration: `${2.8 + (i % 5) * 0.7}s`,
            animationDelay: `${(i % 7) * 0.4}s`,
          }}
        />
      ))}
      <button
        type="button"
        onClick={() => setShow(false)}
        className="relative rounded-2xl border bg-background px-10 py-8 text-center shadow-2xl"
      >
        <div className="text-3xl font-semibold tracking-tight">Happy {year} 🎉</div>
        <div className="mt-1.5 text-sm text-muted-foreground">Wishing you a great year of watching.</div>
      </button>
    </div>
  )
}
