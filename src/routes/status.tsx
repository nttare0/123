import * as React from "react"
import UptimeCard from "@/components/ui/uptime-card"
import { toCardServices, todayKey, type UptimeDoc } from "@/lib/uptime"

/**
 * Live status: a GitHub Actions probe records real checks every 10 minutes
 * into the `uptime` data branch (see scripts/uptime-probe.mjs), and this
 * page turns that history into the card. Falls back across raw.githubusercontent
 * and the GitHub API; honest about "no data yet" rather than faking bars.
 */
const RAW_URL = "https://raw.githubusercontent.com/nttare0/123/uptime/public/data/uptime.json"
const API_URL = "https://api.github.com/repos/nttare0/123/contents/public/data/uptime.json?ref=uptime"

async function fetchHistory(): Promise<UptimeDoc | "pending" | "unavailable"> {
  try {
    const res = await fetch(RAW_URL, { signal: AbortSignal.timeout(15_000) })
    if (res.ok) return (await res.json()) as UptimeDoc
    if (res.status !== 404) throw new Error(`HTTP ${res.status}`)
  } catch {
    /* fall through to the API */
  }
  try {
    const res = await fetch(API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 404) return "pending"
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const payload = (await res.json()) as { content?: string }
    if (!payload.content) return "pending"
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(payload.content.replace(/\n/g, "")), (c) => c.charCodeAt(0)),
    )
    return JSON.parse(json) as UptimeDoc
  } catch {
    return "unavailable"
  }
}

export function StatusPage() {
  const [history, setHistory] = React.useState<UptimeDoc | "loading" | "pending" | "unavailable">(
    "loading",
  )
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

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-semibold text-2xl">System status</h1>
      <p className="mt-1 text-muted-foreground text-sm">
        Real checks of Vunta's moving parts, recorded every 10 minutes.
      </p>
      {history === "loading" && (
        <p className="mt-6 text-muted-foreground text-sm">Loading live status…</p>
      )}
      {history === "pending" && (
        <p className="mt-6 text-muted-foreground text-sm">
          Waiting for the first probe run — bars appear within minutes of the first check.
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
            Probes every 10 minutes · 90-day history · times UTC · sampled streams follow
            broadcaster availability.
          </p>
        </>
      )}
    </div>
  )
}
