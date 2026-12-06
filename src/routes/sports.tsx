import * as React from "react"
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Trophy } from "lucide-react"
import { Link } from "react-router-dom"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  dayKey,
  fetchDayEvents,
  formatKickoff,
  shiftDay,
  type SportsEvent,
} from "@/lib/sports"

function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d, 12).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  })
}

function EventRow({ event }: { event: SportsEvent }) {
  const finished = event.homeScore !== null
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/40 px-3 py-2.5">
      <span className="w-14 shrink-0 text-center">
        {finished ? (
          <span className="block text-sm font-semibold tabular-nums">
            {event.homeScore}–{event.awayScore}
          </span>
        ) : (
          <span className="block text-sm font-medium tabular-nums">{formatKickoff(event.startTs)}</span>
        )}
        {event.status && event.status !== "NS" ? (
          <span className="mt-0.5 block text-[0.625rem] text-muted-foreground">{event.status}</span>
        ) : null}
      </span>

      <Link
        to={`/browse?q=${encodeURIComponent(event.league || event.sport)}`}
        className="min-w-0 flex-1 hover:text-primary"
        title={`Search channels for ${event.league || event.sport}`}
      >
        <span className="flex items-center gap-2">
          {event.leagueBadge ? (
            <img src={event.leagueBadge} alt="" className="size-4 shrink-0 rounded-sm object-contain" loading="lazy" />
          ) : null}
          <span className="truncate text-sm font-medium">{event.title}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{event.league || event.sport}</span>
          {event.league && event.sport && event.league !== event.sport ? (
            <>
              <span aria-hidden>·</span>
              <span className="truncate">{event.sport}</span>
            </>
          ) : null}
        </span>
      </Link>

      <div className="flex shrink-0 items-center gap-1.5">
        {event.status === "NS" || !event.status ? <Badge variant="outline" className="text-[0.625rem]">Upcoming</Badge> : null}
        {event.video ? (
          <a
            href={event.video}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[0.6875rem] text-muted-foreground transition-colors hover:text-foreground"
          >
            Highlights <ExternalLink className="size-3" />
          </a>
        ) : null}
      </div>
    </li>
  )
}

/** Full sports schedule page — day stepper over the same cached TheSportsDB feed. */
export function SportsPage() {
  const today = dayKey(new Date())
  const [day, setDay] = React.useState(today)
  const [events, setEvents] = React.useState<SportsEvent[]>([])
  const [loading, setLoading] = React.useState(true)
  const [failed, setFailed] = React.useState(false)

  const load = React.useCallback((d: string, force = false) => {
    setLoading(true)
    fetchDayEvents(d, force)
      .then((res) => {
        setEvents(res.events)
        setFailed(res.failed && res.events.length === 0)
      })
      .finally(() => setLoading(false))
  }, [])

  React.useEffect(() => {
    load(day)
  }, [day, load])

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
            <Trophy className="size-5 text-primary" /> Sports
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{dayLabel(day)}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" className="size-8" onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day">
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant={day === today ? "default" : "outline"}
            size="sm"
            onClick={() => setDay(today)}
            disabled={day === today}
          >
            Today
          </Button>
          <Button variant="outline" size="icon" className="size-8" onClick={() => setDay(shiftDay(day, 1))} aria-label="Next day">
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </header>

      <section className="mt-6" aria-busy={loading}>
        {loading ? (
          <div className="space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : failed ? (
          <div className="rounded-xl border border-border/60 px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground">Couldn't load the schedule for this day.</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => load(day, true)}>
              <RefreshCw className="size-3.5" /> Try again
            </Button>
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-xl border border-border/60 px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground">No big events scheduled this day.</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => setDay(shiftDay(day, 1))}>
              Check the next day
            </Button>
          </div>
        ) : (
          <ul className="space-y-2">
            {events.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-8 flex flex-wrap gap-x-4 gap-y-2 border-t border-border/60 pt-4 text-xs text-muted-foreground">
        <a
          href="https://www.thesportsdb.com/free_sports_api"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          Schedule data: TheSportsDB <ExternalLink className="size-3" />
        </a>
        <a
          href="https://www.api-football.com/news/post/how-ratelimit-works"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          Football data: API-Football <ExternalLink className="size-3" />
        </a>
        <span className="ml-auto">
          Times shown in your local timezone. Click a match to search channels.
        </span>
      </footer>
    </div>
  )
}
