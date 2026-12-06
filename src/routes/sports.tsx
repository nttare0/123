import * as React from "react"
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Trophy } from "lucide-react"
import { Link } from "react-router-dom"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  dayKey,
  fetchDayEvents,
  fetchDayPreview,
  formatKickoff,
  shiftDay,
  WEEK_SPORTS,
  weekDays,
  type SportsEvent,
} from "@/lib/sports"
import { cn } from "@/lib/utils"

interface DayState {
  preview: SportsEvent[]
  events: SportsEvent[] | null
  loading: boolean
  failed: boolean
}

const EMPTY_DAY: DayState = { preview: [], events: null, loading: true, failed: false }

function dayLabel(day: string, style: "long" | "short" = "long"): string {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d, 12).toLocaleDateString(undefined, style === "long"
    ? { weekday: "long", month: "long", day: "numeric" }
    : { weekday: "short", month: "short", day: "numeric" })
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

/** Compact row for week columns. */
function WeekEventRow({ event }: { event: SportsEvent }) {
  return (
    <li>
      <Link
        to={`/browse?q=${encodeURIComponent(event.league || event.sport)}`}
        className="flex items-baseline gap-2 rounded-md px-1.5 py-1 text-xs transition-colors hover:bg-sidebar-accent/60"
        title={`${event.title} — ${event.league}`}
      >
        <span className="w-10 shrink-0 tabular-nums text-muted-foreground">
          {event.homeScore !== null ? `${event.homeScore}–${event.awayScore}` : formatKickoff(event.startTs)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{event.title}</span>
          <span className="block truncate text-[0.625rem] text-muted-foreground">{event.league || event.sport}</span>
        </span>
      </Link>
    </li>
  )
}

export function SportsPage() {
  const today = dayKey(new Date())
  const [view, setView] = React.useState<"day" | "week">("day")
  const [day, setDay] = React.useState(today)
  const [weekAnchor, setWeekAnchor] = React.useState(today)
  const [sportFilter, setSportFilter] = React.useState("")
  const [dayState, setDayState] = React.useState<DayState>(EMPTY_DAY)
  const [weekState, setWeekState] = React.useState<Record<string, DayState>>({})
  const genRef = React.useRef(0)

  /* --- day view: quick preview first, then the full multi-sport merge --- */
  React.useEffect(() => {
    if (view !== "day") return
    const gen = ++genRef.current
    setDayState(EMPTY_DAY)
    setSportFilter("")
    void fetchDayPreview(day).then((res) => {
      if (genRef.current !== gen) return
      setDayState((s) => (s.events ? s : { ...s, preview: res.events, loading: true, failed: res.failed && s.events === null }))
    })
    void fetchDayEvents(day).then((res) => {
      if (genRef.current !== gen) return
      setDayState({ preview: res.events, events: res.events, loading: false, failed: res.failed && res.events.length === 0 })
    })
  }, [day, view])

  /* --- week view: previews for all days, then major-sport merges -------- */
  React.useEffect(() => {
    if (view !== "week") return
    const gen = ++genRef.current
    const days = weekDays(weekAnchor)
    setWeekState(Object.fromEntries(days.map((d) => [d, EMPTY_DAY])))
    for (const d of days) {
      void fetchDayPreview(d).then((res) => {
        if (genRef.current !== gen) return
        setWeekState((s) => (s[d]?.events ? s : { ...s, [d]: { ...s[d], preview: res.events, failed: res.failed && !s[d]?.events } }))
      })
      void fetchDayEvents(d, false, WEEK_SPORTS).then((res) => {
        if (genRef.current !== gen) return
        setWeekState((s) => ({
          ...s,
          [d]: { preview: res.events, events: res.events, loading: false, failed: res.failed && res.events.length === 0 },
        }))
      })
    }
  }, [weekAnchor, view])

  const week = weekDays(weekAnchor)
  const weekStart = week[0]
  const weekEnd = week[6]
  const loadedDays = week.filter((d) => weekState[d]?.events).length

  const dayEvents = (dayState.events ?? dayState.preview) as SportsEvent[]
  const sportsPresent = [...new Set(dayEvents.map((e) => e.sport).filter(Boolean))].sort()
  const filteredEvents = sportFilter ? dayEvents.filter((e) => e.sport === sportFilter) : dayEvents

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
            <Trophy className="size-5 text-primary" /> Sports
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {view === "day" ? dayLabel(day) : `${dayLabel(weekStart, "short")} – ${dayLabel(weekEnd, "short")}`}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-lg border border-border/70 p-0.5">
            {(["day", "week"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors",
                  view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={view === "day" ? "Previous day" : "Previous week"}
            onClick={() => (view === "day" ? setDay(shiftDay(day, -1)) : setWeekAnchor(shiftDay(weekStart, -7)))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant={day === today && (view === "day" || weekAnchor === today) ? "default" : "outline"}
            size="sm"
            disabled={day === today && (view === "day" || weekAnchor === today)}
            onClick={() => {
              setDay(today)
              setWeekAnchor(today)
            }}
          >
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={view === "day" ? "Next day" : "Next week"}
            onClick={() => (view === "day" ? setDay(shiftDay(day, 1)) : setWeekAnchor(shiftDay(weekStart, 7)))}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </header>

      {view === "day" ? (
        <section className="mt-6" aria-busy={dayState.loading}>
          {sportsPresent.length > 1 ? (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {[{ sport: "", label: `All sports` }, ...sportsPresent.map((s) => ({ sport: s, label: s }))].map((chip) => (
                <button
                  key={chip.sport || "all"}
                  type="button"
                  onClick={() => setSportFilter(chip.sport)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    sportFilter === chip.sport
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/70 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          ) : null}

          {dayState.loading && filteredEvents.length === 0 ? (
            <div className="space-y-2.5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          ) : dayState.failed && filteredEvents.length === 0 ? (
            <div className="rounded-xl border border-border/60 px-4 py-8 text-center">
              <p className="text-sm text-muted-foreground">Couldn't load the schedule for this day.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => void fetchDayEvents(day, true).then((res) => setDayState({ preview: res.events, events: res.events, loading: false, failed: res.failed && res.events.length === 0 }))}>
                <RefreshCw className="size-3.5" /> Try again
              </Button>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="rounded-xl border border-border/60 px-4 py-8 text-center">
              <p className="text-sm text-muted-foreground">No big events scheduled this day.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setDay(shiftDay(day, 1))}>
                Check the next day
              </Button>
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredEvents.map((event) => (
                <EventRow key={event.id} event={event} />
              ))}
            </ul>
          )}
          {dayState.loading && filteredEvents.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">Loading more sports…</p>
          ) : null}
        </section>
      ) : (
        <section className="mt-6">
          <p className="mb-3 text-xs text-muted-foreground">
            {loadedDays < 7 ? `Filling in… ${loadedDays}/7 days loaded (the free API allows a few requests at a time)` : "Week loaded — click a day for the full multi-sport list."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
            {week.map((d) => {
              const state = weekState[d] ?? EMPTY_DAY
              const events = (state.events ?? state.preview) as SportsEvent[]
              return (
                <div key={d} className={cn("rounded-xl border border-border/60 bg-card/40 p-2.5", d === today && "border-primary/50")}>
                  <button
                    type="button"
                    onClick={() => {
                      setDay(d)
                      setView("day")
                    }}
                    className="mb-1.5 flex w-full items-baseline justify-between rounded-md px-1 py-0.5 text-left transition-colors hover:bg-sidebar-accent/60"
                    title={`Open ${dayLabel(d)}`}
                  >
                    <span className="text-xs font-semibold">{dayLabel(d, "short")}</span>
                    {d === today ? <Badge variant="secondary" className="text-[0.5625rem]">Today</Badge> : null}
                  </button>
                  {state.loading && events.length === 0 ? (
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-full" />
                      <Skeleton className="h-3.5 w-5/6" />
                    </div>
                  ) : events.length === 0 ? (
                    <p className="px-1 py-1 text-[0.6875rem] text-muted-foreground">No events</p>
                  ) : (
                    <ul className="space-y-0.5">
                      {events.slice(0, 10).map((event) => (
                        <WeekEventRow key={event.id} event={event} />
                      ))}
                      {events.length > 10 ? (
                        <li className="px-1.5 pt-1 text-[0.625rem] text-muted-foreground">+{events.length - 10} more</li>
                      ) : null}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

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
        <span className="ml-auto max-w-md text-right">
          Times in your local timezone. The free API returns a limited selection per sport and day;
          week view covers the major sports first — click a day for the full list.
        </span>
      </footer>
    </div>
  )
}
