import UptimeCard, { type UptimeService } from "@/components/ui/uptime-card"

/** Sample history so every state is visible; swap in real data when we have it. */
const SERVICES: UptimeService[] = [
  {
    name: "Web app",
    incidents: {
      55: {
        title: "Slow first loads after a deploy",
        status: "degraded",
        minutes: 12,
        updates: [
          { time: "11:05", label: "Investigating", note: "First paint doubled for some regions." },
          { time: "11:17", label: "Resolved", note: "Rolled back the asset split." },
        ],
      },
    },
  },
  {
    name: "Playback",
    incidents: {
      31: {
        title: "Streams failing to start",
        status: "down",
        minutes: 24,
        updates: [
          { time: "20:10", label: "Investigating" },
          { time: "20:22", label: "Identified", note: "A bad cache rule poisoned channel data." },
          { time: "20:34", label: "Resolved", note: "Purged the cache; playback recovered." },
        ],
      },
    },
  },
  {
    name: "Radio",
    missing: 8,
    incidents: {
      12: {
        title: "Station list not refreshing",
        status: "degraded",
        minutes: 35,
        updates: [
          { time: "08:40", label: "Monitoring", note: "Upstream playlist lagging." },
          { time: "09:15", label: "Resolved" },
        ],
      },
    },
  },
  { name: "Parties" },
]

export function StatusPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-semibold text-2xl">System status</h1>
      <p className="mt-1 text-muted-foreground text-sm">
        Health of Vunta's moving parts, day by day.
      </p>
      <UptimeCard
        className="mt-6"
        days={90}
        endDate={new Date().toISOString().slice(0, 10)}
        services={SERVICES}
        title="Vunta"
      />
      <p className="mt-3 text-muted-foreground text-xs">
        Sample data — shows how Vunta reports service health.
      </p>
    </div>
  )
}
