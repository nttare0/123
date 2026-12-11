import * as React from "react"
import { Link, useParams } from "react-router-dom"

import { ChannelGrid } from "@/components/channel/channel-grid"
import { useCatalog } from "@/lib/catalog"
import { catalogCountryCount, countryInfo, countryTvChannels } from "@/lib/collections"
import { countrySlug } from "@/lib/seo-meta"

/** One country's TV channels on their own page: /tv/india, /tv/rwanda … */
export function CountryTvPage() {
  const { countrySlug: slug } = useParams()
  const { channels, meta, status } = useCatalog()

  const entry = React.useMemo(
    () => meta.countries.find((c) => countrySlug(c.name) === slug),
    [meta.countries, slug],
  )
  const tv = React.useMemo(
    () => (entry ? countryTvChannels(entry.code, channels) : []),
    [channels, entry],
  )
  const info = entry ? countryInfo(entry.code, meta) : null

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <nav aria-label="Breadcrumb" className="mb-3 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground">
          Home
        </Link>
        <span aria-hidden="true"> / </span>
        <Link to="/browse" className="hover:text-foreground">
          Channels
        </Link>
      </nav>

      {entry && info ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">
            <span aria-hidden="true">{info.flag}</span> Live TV from {info.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {status === "loading"
              ? "Loading channels…"
              : `${tv.length.toLocaleString("en-US")} free channels — no sign-up, plays in your browser.`}
            {" "}
            <Link
              to={`/browse?country=${entry.code}`}
              className="underline underline-offset-4 hover:text-foreground"
            >
              Filter in Browse
            </Link>
          </p>
          <div className="mt-5">
            <ChannelGrid channels={tv} />
          </div>
        </>
      ) : status === "loading" ? (
        <p className="text-sm text-muted-foreground">Loading channels…</p>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Country not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            No country matches this page.{" "}
            <Link to="/browse" className="underline underline-offset-4 hover:text-foreground">
              Browse all {catalogCountryCount(channels).toLocaleString("en-US")} countries
            </Link>
          </p>
        </>
      )}
    </div>
  )
}
