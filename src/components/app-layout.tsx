import * as React from "react"
import { Outlet, useLocation, useNavigate } from "react-router-dom"

import { AppSidebar } from "@/components/app-sidebar"
import { CommandMenu } from "@/components/command-menu"
import { SeasonalBurst, SeasonalFavicon, SeasonalStrip, useSeasonalEvent } from "@/components/seasonal"
import { VideoStage } from "@/components/player/video-stage"
import { SettingsDialog } from "@/components/settings-dialog"
import { SiteHeader } from "@/components/site-header"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useTvMode } from "@/hooks/use-tv-mode"
import { useTvRemote } from "@/hooks/use-tv-remote"

export function AppLayout() {
  const [searchOpen, setSearchOpen] = React.useState(false)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const seasonal = useSeasonalEvent()
  const tv = useTvMode()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const openSearch = React.useCallback(() => setSearchOpen(true), [])
  const openSettings = React.useCallback(() => setSettingsOpen(true), [])

  /* The remote drives everything: arrows move, OK opens, Back returns to
     wherever you came from (or home, when the page was the first stop). */
  useTvRemote({
    enabled: tv,
    onBack: () => {
      if (pathname === "/") return
      const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
      if (idx > 0) navigate(-1)
      else navigate("/")
    },
  })

  /* On a television the first arrow press should land somewhere real, so
     every page opens with its first remote-ready item already focused —
     retried once, because some pages paint their items a beat later, and
     never stealing focus from wherever the viewer already is. */
  React.useEffect(() => {
    if (!tv) return
    const focusFirst = () => {
      const active = document.activeElement
      const free = !active || active === document.body
      if (!free) return
      const first = document.querySelector<HTMLElement>("[data-tv-item]")
      if (!first) return
      first.setAttribute("data-tv-focused", "true")
      first.focus({ preventScroll: true })
    }
    const t1 = window.setTimeout(focusFirst, 350)
    const t2 = window.setTimeout(focusFirst, 1000)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [tv, pathname])

  React.useEffect(() => {
    window.addEventListener("lth:open-palette", openSearch)
    return () => window.removeEventListener("lth:open-palette", openSearch)
  }, [openSearch])

  useHotkeys({
    "mod+k": openSearch,
    "/": (event) => {
      event.preventDefault()
      openSearch()
    },
  })

  return (
    <SidebarProvider defaultOpen={false}>
      <SeasonalFavicon event={seasonal} />
      <SeasonalStrip event={seasonal} />
      <AppSidebar onOpenSettings={openSettings} />
      <SidebarInset className="min-w-0">
        <SiteHeader />
        <Outlet />
      </SidebarInset>

      <VideoStage />
      <SeasonalBurst />

      <CommandMenu open={searchOpen} onOpenChange={setSearchOpen} onOpenSettings={openSettings} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </SidebarProvider>
  )
}
