import * as React from "react"
import { useLocation } from "react-router-dom"
import { useCatalog } from "@/lib/catalog"
import { catalogCountryCount, countryTvChannels, newsTvChannels, radioCount } from "@/lib/collections"
import {
  titles,
  descriptions,
  browseTitle,
  browseDescription,
  newsTitle,
  newsDescription,
  radioTitle,
  radioDescription,
  homeDescription,
  countrySlug,
  countryTitle,
  countryDescription,
  channelTitles,
  channelDescription,
} from "@/lib/seo-meta"

/** Route metadata for JS-capable crawlers. Legal pages are static HTML. */
export function Seo() {
  const { pathname, search } = useLocation()
  const { getChannel, index, meta } = useCatalog()
  React.useEffect(() => {
    const watch = pathname.startsWith("/watch/")
    let id = ""
    try { id = decodeURIComponent(pathname.slice(7)) } catch { /* unknown URL */ }
    const channel = watch ? getChannel(id) : undefined
    const tvSlug = pathname.startsWith("/tv/") ? pathname.slice(4) : ""
    const tvCountry = tvSlug ? meta.countries.find((c) => countrySlug(c.name) === tvSlug) : undefined
    const tvCount = tvCountry ? countryTvChannels(tvCountry.code, index.channels).length : 0
    const countries = catalogCountryCount(index.channels)
    const newsCount = newsTvChannels(index.channels).length
    const title = pathname === "/" ? titles.home
      : pathname === "/browse" ? (search.includes("category=radio") ? radioTitle(radioCount(index.channels)) : browseTitle(countries))
      : channel ? channelTitles(index.channels).get(channel.id) ?? `Watch ${channel.name} Live Free — Vunta`
      : tvCountry ? countryTitle(tvCountry.name, tvCount)
      : pathname === "/news" ? newsTitle(newsCount)
      : pathname === "/sports" ? titles.sports
      : pathname === "/status" ? titles.status
      : pathname === "/tv-preview" ? titles.tvPreview
      : pathname === "/favourites" ? titles.favourites : titles.notFound
    const description = channel ? channelDescription(channel.name)
      : tvCountry ? countryDescription(tvCountry.name, tvCount)
      : pathname === "/sports" ? descriptions.sports
      : pathname === "/status" ? descriptions.status
      : pathname === "/news" ? newsDescription(newsCount)
      : pathname === "/browse" ? (search.includes("category=radio") ? radioDescription : browseDescription(countries))
      : pathname === "/favourites" ? descriptions.favourites
      : pathname === "/tv-preview" ? descriptions.tvPreview
      : pathname === "/" ? homeDescription(countries)
      : descriptions.notFound
    document.title = title
    const set = (selector: string, attribute: string, value: string) => document.querySelector(selector)?.setAttribute(attribute, value)
    set('meta[name="description"]', 'content', description)
    set('meta[name="twitter:title"]', 'content', title)
    set('meta[name="twitter:description"]', 'content', description)
    set('meta[property="og:title"]', 'content', title)
    set('meta[property="og:description"]', 'content', description)
    // Each production URL stands on its own: canonicals and structured data
    // follow the host the page is served from (previews fall back to the
    // primary URL).
    const origin = window.location.origin === "https://vunta.vercel.app"
      ? "https://vunta.vercel.app"
      : window.location.origin === "https://zepvi.vercel.app"
        ? "https://zepvi.vercel.app"
        : "https://zepvi.vercel.app"
    const canonical = `${origin}${pathname === "/browse" ? "/browse" : pathname}`
    set('link[rel="canonical"]', 'href', canonical)
    set('meta[property="og:url"]', 'content', canonical)
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
    if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.append(robots) }
    robots.content = pathname === "/" || pathname === "/sports" || pathname === "/news" || (pathname === "/browse" && !search) || (watch && channel) || Boolean(tvCountry) ? "index,follow" : "noindex,follow"

    // Route-level structured data (schema.org) so search engines and
    // AI assistants understand what each page is.
    const ld = pathname === "/"
      ? { "@context": "https://schema.org", "@graph": [
          { "@type": "WebSite", name: "Vunta", url: `${origin}/`, description: "Live TV. Less noise. Your channels, worldwide.", inLanguage: "en",
            potentialAction: { "@type": "SearchAction", target: `${origin}/browse?q={search_term_string}`, "query-input": "required name=search_term_string" } },
          { "@type": "WebApplication", name: "Vunta", url: `${origin}/`, applicationCategory: "EntertainmentApplication", operatingSystem: "Web", isAccessibleForFree: true },
        ] }
      : pathname === "/browse"
        ? { "@context": "https://schema.org", "@type": "CollectionPage", name: "Browse live TV channels", url: `${origin}/browse`,
            isPartOf: { "@type": "WebSite", name: "Vunta", url: `${origin}/` } }
        : pathname === "/sports"
          ? { "@context": "https://schema.org", "@type": "CollectionPage", name: "Sports — live schedule", url: `${origin}/sports`,
              description: "Live sports schedule by day: fixtures, scores and times.",
              isPartOf: { "@type": "WebSite", name: "Vunta", url: `${origin}/` } }
          : pathname === "/news"
            ? { "@context": "https://schema.org", "@type": "CollectionPage", name: "Latest News", url: `${origin}/news`,
                description: "Latest world news headlines and live news channels to watch free.",
                isPartOf: { "@type": "WebSite", name: "Vunta", url: `${origin}/` } }
            : channel
          ? { "@context": "https://schema.org", "@type": "WebPage", name: `${channel.name} — Watch live | Vunta`, url: canonical,
              about: { "@type": "BroadcastChannel", name: channel.name, description: `Watch ${channel.name} live through Vunta's public channel catalog.` },
              breadcrumb: { "@type": "BreadcrumbList", itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
                { "@type": "ListItem", position: 2, name: "Browse", item: `${origin}/browse` },
                { "@type": "ListItem", position: 3, name: channel.name },
              ] } }
          : null
    let ldScript = document.querySelector<HTMLScriptElement>("script[data-route-ld]")
    if (ld) {
      if (!ldScript) {
        ldScript = document.createElement("script")
        ldScript.type = "application/ld+json"
        ldScript.setAttribute("data-route-ld", "")
        document.head.append(ldScript)
      }
      ldScript.textContent = JSON.stringify(ld)
    } else {
      ldScript?.remove()
    }
  }, [pathname, search, getChannel])
  return null
}
