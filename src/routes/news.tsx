import * as React from "react"
import { ArrowUpRight, Newspaper, RefreshCw } from "lucide-react"
import { Link } from "react-router-dom"

import { ChannelGrid } from "@/components/channel/channel-grid"
import { ArticleReader } from "@/components/news/article-reader"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useCatalog } from "@/lib/catalog"
import { countryInfo, newsTvChannels } from "@/lib/collections"
import { useDetectedCountry } from "@/lib/country"
import { formatSeen, loadHeadlines, type Headline } from "@/lib/news"
import { loadTechScience, loadWorldWire } from "@/lib/news-rss"
import { isListable } from "@/lib/search"
import { cn } from "@/lib/utils"
import { useSettings } from "@/stores/settings"

type Scope = "world" | "local" | "tech"

interface FeedState {
  status: "idle" | "loading" | "ready" | "failed"
  items: Headline[]
}

/** One headline card: opens the in-app reader, with the source one click away. */
function HeadlineCard({ item, onOpen }: { item: Headline; onOpen: (item: Headline) => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      data-tv-item=""
      onClick={() => onOpen(item)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onOpen(item)
        }
      }}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/40 hover:bg-accent/40"
    >
      {item.image ? (
        <img
          src={item.image}
          alt=""
          loading="lazy"
          className="aspect-video w-full bg-muted object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none"
          }}
        />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center bg-muted text-2xl" aria-hidden>
          <Newspaper className="size-7 text-muted-foreground/50" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="text-sm font-medium leading-snug group-hover:text-primary">{item.title}</h3>
        <p className="mt-auto flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
          <span className="min-w-0 truncate">
            {item.domain}
            {item.seenAt ? ` · ${formatSeen(item.seenAt)}` : ""}
          </span>
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={`Open at ${item.domain}`}
            title={`Open at ${item.domain}`}
            onClick={(e) => e.stopPropagation()}
            className="ml-auto shrink-0 rounded p-0.5 hover:text-foreground"
          >
            <ArrowUpRight className="size-3.5" />
          </a>
        </p>
      </div>
    </div>
  )
}

/**
 * Latest news: live headlines pulled in the browser, plus the catalog's
 * news channels to actually watch — the visitor's own country first.
 */
export function NewsPage() {
  const { index, meta } = useCatalog()
  const homeCountry = useSettings((s) => s.homeCountry)
  const hideHeaderOnly = useSettings((s) => s.hideHeaderOnly)
  const detectedCountry = useDetectedCountry(!homeCountry)
  const countryCode = (homeCountry || detectedCountry || "").toUpperCase()
  const country = countryCode ? countryInfo(countryCode, meta) : null

  const [scope, setScope] = React.useState<Scope>("world")
  const [feeds, setFeeds] = React.useState<Record<string, FeedState>>({})
  const [reading, setReading] = React.useState<Headline | null>(null)

  const load = React.useCallback((nextScope: Scope, cc: string) => {
    const key = `${nextScope}:${cc}`
    setFeeds((prev) => {
      if (prev[key] && prev[key].status !== "idle") return prev
      return { ...prev, [key]: { status: "loading", items: [] } }
    })
    const request =
      nextScope === "world" ? loadWorldWire() : nextScope === "tech" ? loadTechScience() : loadHeadlines("local", cc)
    request
      .then((items) => {
        setFeeds((prev) => ({ ...prev, [key]: { status: "ready", items } }))
      })
      .catch(() => {
        setFeeds((prev) => ({ ...prev, [key]: { status: "failed", items: [] } }))
      })
  }, [])

  // The wire on entry; the other desks load when first asked for.
  React.useEffect(() => {
    load("world", "")
  }, [load])

  const feedKey = `${scope}:${scope === "local" ? countryCode : ""}`
  const feed = feeds[feedKey] ?? { status: "idle", items: [] }
  const deskNote =
    scope === "world"
      ? "Publisher desks plus the global wire"
      : scope === "tech"
        ? "Technology and science desks"
        : country
          ? `Headlines published in ${country.name}`
          : "Local headlines"

  const newsChannels = React.useMemo(() => newsTvChannels(index.channels), [index.channels])
  const visible = React.useMemo(
    () => newsChannels.filter((c) => isListable(c, hideHeaderOnly)).slice(0, 24),
    [newsChannels, hideHeaderOnly],
  )
  const ordered = React.useMemo(() => {
    const local = visible.filter((c) => c.country === countryCode)
    const rest = visible.filter((c) => c.country !== countryCode)
    return [...local, ...rest]
  }, [visible, countryCode])

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Latest News</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Fresh headlines, then live news channels to watch — free, no sign-up, in your browser.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => {
            try {
              for (const key of Object.keys(sessionStorage)) {
                if (key.startsWith("live-tv-hub:news:") || key.startsWith("live-tv-hub:wire:")) {
                  sessionStorage.removeItem(key)
                }
              }
            } catch {
              /* ignore */
            }
            setFeeds({})
            load(scope, scope === "local" ? countryCode : "")
          }}
        >
          <RefreshCw className="size-3.5" /> Refresh
        </Button>
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {(["world", ...(country ? (["local"] as const) : []), "tech"] as Scope[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={scope === key}
            onClick={() => {
              setScope(key)
              load(key, countryCode)
            }}
            className={cn(
              "h-8 rounded-full border px-3.5 text-xs font-medium transition-colors",
              scope === key
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {key === "world" ? "World" : key === "tech" ? "Tech & Science" : (country?.name ?? "Local")}
          </button>
        ))}
        {feed.status === "ready" && feed.items.length > 0 ? (
          <span className="ml-auto text-[0.6875rem] text-muted-foreground">{deskNote}</span>
        ) : null}
      </div>

      <section className="mt-4" aria-label="Headlines">
        {feed.status === "failed" ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            The headlines wire is quiet right now. The live news channels below still work.
          </p>
        ) : feed.status === "ready" && feed.items.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            No recent headlines{country && scope === "local" ? ` from ${country.name}` : ""} right now.
          </p>
        ) : feed.items.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {feed.items.slice(0, 24).map((item) => (
              <HeadlineCard key={item.url} item={item} onOpen={setReading} />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="overflow-hidden rounded-xl border">
                <Skeleton className="aspect-video w-full rounded-none" />
                <div className="space-y-2 p-3">
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-3/5" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-10" aria-label="Live news channels">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Live news channels</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {newsChannels.length.toLocaleString("en-US")} free news channels
              {country ? ` — ${country.name} first` : ""}
            </p>
          </div>
          <Button variant="ghost" size="sm" asChild className="h-8 text-xs">
            <Link to="/browse?category=news">See all news channels</Link>
          </Button>
        </div>
        <div className="mt-4">
          <ChannelGrid channels={ordered} />
        </div>
      </section>

      <ArticleReader item={reading} onClose={() => setReading(null)} />
    </div>
  )
}
