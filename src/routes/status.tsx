import * as React from "react"
import UptimeCard from "@/components/ui/uptime-card"
import { toCardServices, todayKey, type UptimeDoc } from "@/lib/uptime"

/**
 * Live status: a GitHub Actions probe records real checks every 10 minutes
 * and publishes the rolling history to /data/uptime.json once a day (see
 * scripts/uptime-probe.mjs). Honest about "no data yet" and about the
 * daily lag rather than faking bars.
 */
type History = UptimeDoc | "loading" | "pending" | "unavailable"

async function fetchHistory(): Promise<History> {
  try {
    const res = await fetch("/data/uptime.json", { signal: AbortSignal.timeout(15_000) })
    if (res.status === 404) return "pending"
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as UptimeDoc
  } catch {
    return "unavailable"
  }
}

export function StatusPage() {
  const [history, setHistory] = React.useState<History>("loading")
  React.useEffect(() => {
    let alive = true
    void fetchHistory().then((doc) => alive && setHistory(doc))
    return () => {
      alive = false
    }
  }, [])

  const services =
    history !== "loading" && history !== "pending" && history !== "unavailable"
      ? toCardServices(history, 90, todayKey())
      : []
  const empty = services.length === 0

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-semibold text-2xl">System status</h1>
      <p className="mt-1 text-muted-foreground text-sm">
        Real checks of Vunta's moving parts, recorded every 10 minutes.
      </p>
      {history === "loading" && (
        <p className="mt-6 text-muted-foreground text-sm">Loading live status…</p>
      )}
      {(history === "pending" || (history !== "loading" && history !== "unavailable" && empty)) && (
        <p className="mt-6 text-muted-foreground text-sm">
          Waiting for the first daily publish — bars appear within a day of the first check.
        </p>
      )}
      {history === "unavailable" && (
        <p className="mt-6 text-muted-foreground text-sm">
          Live status is temporarily unavailable. The checks keep running; refresh shortly.
        </p>
      )}
      {services.length > 0 && (
        <>
          <UptimeCard
            className="mt-6"
            days={90}
            endDate={todayKey()}
            services={services}
            title="Vunta"
          />
          <p className="mt-3 text-muted-foreground text-xs">
            Probes every 10 minutes from CI (scheduled runs can lag) · history published daily
            (today's bars lag) · times UTC · sampled streams follow broadcaster availability.
          </p>
        </>
      )}
    </div>
  )
}
