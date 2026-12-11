/**
 * Real uptime data for the /status page.
 *
 * A GitHub Actions probe (scripts/uptime-probe.mjs) runs every 10 minutes,
 * records one check per service into a rolling JSON history, and publishes
 * that history to public/data/uptime.json on main once a day. The status
 * page turns it into UptimeCard's props. Times and day keys are UTC. Checks
 * are approximate impact minutes: one failed check ≈ one probe interval.
 */

export interface DayRecord {
  /** Probe runs seen this day. */
  checks: number
  /** Probe runs that failed this day. */
  fails: number
  /** [HH:MM UTC, note?] for the first failures of the day (capped). */
  events?: [string, string?][]
}

export interface UptimeDoc {
  generatedAt?: string
  intervalMinutes?: number
  /** service name → "YYYY-MM-DD" (UTC) → day record */
  services?: Record<string, Record<string, DayRecord>>
}

export type DayOutcome = "up" | "degraded" | "down"

export interface DaySummary {
  status: DayOutcome
  /** Approximate minutes of impact. */
  minutes: number
  title: string
  updates: { time: string; label: string; note?: string }[]
}

/** A day with no failures is up; mostly-failed days are down; the rest degrade. */
export function evaluateDay(record: DayRecord, intervalMinutes = 10): DaySummary {
  const minutes = Math.min(1440, record.fails * intervalMinutes)
  const updates = (record.events ?? []).map(([time, note]) => ({
    time,
    label: "Check failed",
    ...(note ? { note } : {}),
  }))
  if (record.fails === 0) {
    return { status: "up", minutes: 0, title: "All checks passed", updates }
  }
  const status: DayOutcome = record.fails * 2 >= record.checks ? "down" : "degraded"
  return {
    status,
    minutes,
    title: `${record.fails} of ${record.checks} checks failed`,
    updates,
  }
}

export function dayKeyOf(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** The YYYY-MM-DD key of day i (0 = oldest) in a window ending at endDate. */
export function dayKeyAt(endDate: string, days: number, i: number): string {
  const end = Date.parse(`${endDate}T00:00:00Z`)
  return dayKeyOf(new Date(end - (days - 1 - i) * 86_400_000))
}

/** Today (UTC) as YYYY-MM-DD — the card's endDate. */
export function todayKey(): string {
  return dayKeyOf(new Date())
}

export interface CardIncident {
  title: string
  status: "degraded" | "down"
  minutes: number
  updates: { time: string; label: string; note?: string }[]
}

export interface CardService {
  name: string
  incidents?: Record<number, CardIncident>
  missing?: number
}

/**
 * Map the recorded history onto the uptime card's window. Leading days
 * before a service's first check are "missing" (grey); a day inside the
 * window with no checks at all shows as a zero-minute "no data" incident
 * (amber) rather than pretending to be green.
 */
export function toCardServices(doc: UptimeDoc, days = 90, endDate = todayKey()): CardService[] {
  const interval = doc.intervalMinutes ?? 10
  return Object.entries(doc.services ?? {}).map(([name, byDay]) => {
    const incidents: Record<number, CardIncident> = {}
    let missing = 0
    let seen = false
    for (let i = 0; i < days; i++) {
      const record = byDay[dayKeyAt(endDate, days, i)]
      if (!record) {
        if (!seen) missing++
        else
          incidents[i] = {
            title: "No data recorded",
            status: "degraded",
            minutes: 0,
            updates: [],
          }
        continue
      }
      seen = true
      const summary = evaluateDay(record, interval)
      if (summary.status !== "up") {
        incidents[i] = {
          title: summary.title,
          status: summary.status,
          minutes: summary.minutes,
          updates: summary.updates,
        }
      }
    }
    return { name, incidents, missing }
  })
}
