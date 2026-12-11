import * as React from "react"
import { ArrowUpRight, ChevronRight, RefreshCw, Trophy } from "lucide-react"
import { Link } from "react-router-dom"

import { Skeleton } from "@/components/ui/skeleton"
import { fetchTodayEvents, formatKickoff, type SportsEvent } from "@/lib/sports"
import { cn } from "@/lib/utils"

const MAX_ROWS = 8

/** Live "sports today" list for the sidebar — client-side fetch, cached per day. */
export function SportsToday() {
  const [events, setEvents] = React.useState<SportsEvent[]>([])
  const [loading, setLoading] = React.useState(true)
  const [failed, setFailed] = React.useState(false)

  const load = React.useCallback((force = false) => {
    setLoading(true)
    fetchTodayEvents(force)
      .then((res) => {
        setEvents(res.events)
        setFailed(res.failed && res.events.length === 0)
      })
      .finally(() => setLoading(false))
  }, [])

  React.useEffect(() => {
    load()
  }, [load])

  return (
    <div className="mx-2 rounded-xl border border-sidebar-border/70 bg-background/40 p-3 group-data-[collapsible=icon]:hidden">
      <p className="mb-2 flex items-center gap-1.5 text-[0.625rem] font-medium tracking-wider text-muted-foreground uppercase">
        <Trophy className="size-3" /> Sports today
        {events.length > 0 ? <span className="ml-auto font-normal tabular-nums">{events.length}</span> : null}
      </p>

      {loading ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading today's sports schedule">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : failed ? (
        <div className="text-xs text-muted-foreground">
          <p>Couldn't load today's schedule.</p>
          <button
            type="button"
            onClick={() => load(true)}
            className="mt-1 inline-flex items-center gap-1 font-medium text-foreground hover:text-primary"
          >
            <RefreshCw className="size-3" /> Try again
          </button>
        </div>
      ) : events.length === 0 ? (
        <p className="text-xs text-muted-foreground">No big events scheduled today.</p>
      ) : (
        <>
          <ul className="space-y-1">
            {events.slice(0, MAX_ROWS).map((event) => (
              <li key={event.id}>
                <Link
                  to={`/browse?q=${encodeURIComponent(event.league || event.sport)}`}
                  className="flex items-baseline gap-2 rounded-md px-1 py-1 text-xs transition-colors hover:bg-sidebar-accent/60"
                  title={`${event.title} — ${event.league}`}
                >
                  <span className="w-11 shrink-0 tabular-nums text-muted-foreground">
                    {event.homeScore !== null ? `${event.homeScore}–${event.awayScore}` : formatKickoff(event.startTs)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{event.title}</span>
                    <span className="block truncate text-[0.625rem] text-muted-foreground">{event.league || event.sport}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {events.length > MAX_ROWS ? (
            <p className="mt-2 text-[0.625rem] text-muted-foreground">
              +{events.length - MAX_ROWS} more today
            </p>
          ) : null}
        </>
      )}

      <Link
        to="/sports"
        className="mt-2.5 flex items-center justify-between rounded-md border border-sidebar-border/70 px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-sidebar-accent/60"
      >
        See all sports <ChevronRight className="size-3.5" />
      </Link>

      <div
        className={cn(
          "mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-sidebar-border/70 pt-2",
          "text-[0.625rem] text-muted-foreground",
        )}
      >
        <a
          href="https://www.thesportsdb.com/free_sports_api"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-0.5 hover:text-foreground"
        >
          Schedule: TheSportsDB <ArrowUpRight className="size-2.5" />
        </a>
        <a
          href="https://www.api-football.com/news/post/how-ratelimit-works"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-0.5 hover:text-foreground"
        >
          Football data: API-Football <ArrowUpRight className="size-2.5" />
        </a>
      </div>
    </div>
  )
}
