import * as React from "react"
import { ThemeProvider } from "next-themes"
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom"

import { Seo } from "@/components/seo"
import { AnalyticsGate } from "@/components/analytics-gate"
import { AppLayout } from "@/components/app-layout"
import { CatalogSplash } from "@/components/catalog-splash"
import { ErrorBoundary } from "@/components/error-boundary"
import { PlayerProvider } from "@/components/player/player-context"
import { Spinner } from "@/components/ui/spinner"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { CatalogProvider, useCatalog } from "@/lib/catalog"
import { isKnownAppPath } from "@/lib/routes"
import { useTvMode } from "@/hooks/use-tv-mode"
import { HomePage } from "@/routes/home"

// Every other page is code-split: the first load only carries the shell,
// the home page and the player — each route arrives on first visit as its
// own small chunk instead of inflating the one bundle everyone downloads.
const BrowsePage = React.lazy(() => import("@/routes/browse").then((m) => ({ default: m.BrowsePage })))
const WatchPage = React.lazy(() => import("@/routes/watch").then((m) => ({ default: m.WatchPage })))
const CountryTvPage = React.lazy(() => import("@/routes/country-tv").then((m) => ({ default: m.CountryTvPage })))
const FavouritesPage = React.lazy(() => import("@/routes/favourites").then((m) => ({ default: m.FavouritesPage })))
const NewsPage = React.lazy(() => import("@/routes/news").then((m) => ({ default: m.NewsPage })))
const SportsPage = React.lazy(() => import("@/routes/sports").then((m) => ({ default: m.SportsPage })))
const StatusPage = React.lazy(() => import("@/routes/status").then((m) => ({ default: m.StatusPage })))
const NotFoundPage = React.lazy(() => import("@/routes/not-found").then((m) => ({ default: m.NotFoundPage })))
const TvPreviewPage = React.lazy(() => import("@/routes/tv-preview").then((m) => ({ default: m.TvPreviewPage })))

function Shell() {
  const { status, progress, error } = useCatalog()
  const { pathname } = useLocation()
  // Device posture: televisions get the tv-mode class on every screen.
  useTvMode()
  // Invalid routes should not depend on a successful catalog download.
  if (!isKnownAppPath(pathname)) {
    return (
      <>
        <Seo />
        <React.Suspense fallback={<RouteLoading />}>
          <NotFoundPage />
        </React.Suspense>
      </>
    )
  }

  if (status === "loading") return <CatalogSplash progress={progress} />
  if (status === "error")
    return <CatalogSplash progress={0} error={error} onRetry={() => window.location.reload()} />

  return (
    <>
    <Seo />
    <React.Suspense fallback={<RouteLoading />}>
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="browse" element={<BrowsePage />} />
        <Route path="watch/:channelId" element={<WatchPage />} />
        <Route path="tv/:countrySlug" element={<CountryTvPage />} />
        <Route path="favourites" element={<FavouritesPage />} />
        <Route path="news" element={<NewsPage />} />
        <Route path="sports" element={<SportsPage />} />
        <Route path="status" element={<StatusPage />} />
        <Route path="tv-preview" element={<TvPreviewPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </React.Suspense>
    </>
  )
}

/** A quiet placeholder while a route's chunk arrives — the chrome stays. */
function RouteLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Spinner className="size-5 text-muted-foreground" />
    </div>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="live-tv-hub:theme">
      <TooltipProvider delayDuration={200}>
        <CatalogProvider>
          <BrowserRouter>
            <PlayerProvider>
              <Shell />
            </PlayerProvider>
          </BrowserRouter>
        </CatalogProvider>
        <Toaster position="bottom-center" richColors />
        <AnalyticsGate />
      </TooltipProvider>
    </ThemeProvider>
    </ErrorBoundary>
  )
}
