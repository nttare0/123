import * as React from "react"
import { useNavigate } from "react-router-dom"

import { CountryPicker } from "@/components/country-picker"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { useCatalog } from "@/lib/catalog"
import { useDetectedCountry } from "@/lib/country"
import { formatDate } from "@/lib/format"
import { analyticsAllowed } from "@/lib/privacy"
import { useSettings } from "@/stores/settings"

function Row({
  title,
  description,
  children,
  htmlFor,
}: {
  title: string
  description?: string
  children: React.ReactNode
  htmlFor?: string
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0 space-y-0.5">
        <Label htmlFor={htmlFor} className="text-sm font-medium">
          {title}
        </Label>
        {description ? (
          <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  )
}

export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const settings = useSettings()
  const set = useSettings((s) => s.set)
  const { index, generatedAt } = useCatalog()
  const navigate = useNavigate()
  const detectedCountry = useDetectedCountry(open)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Stored on this device only.</DialogDescription>
        </DialogHeader>

        <div className="px-5 py-1">
          <Row title="Home country" description="Automatic estimates your country from your network, not GPS. VPNs may affect this; override it here.">
            <CountryPicker
              className="w-44"
              allowAll
              allLabel="Automatic (network)"
              value={settings.homeCountry}
              onChange={(homeCountry) => set({ homeCountry })}
            />
          </Row>
          <Separator />
          <Row
            title="TV mode"
            description="Bigger interface, remote-control navigation, full-screen playback. Automatic detects smart-TV browsers."
          >
            <div className="flex rounded-lg border p-0.5" role="radiogroup" aria-label="TV mode">
              {(["auto", "on", "off"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={settings.tvMode === value}
                  onClick={() => set({ tvMode: value })}
                  className={
                    settings.tvMode === value
                      ? "rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                      : "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                  }
                >
                  {value === "auto" ? "Auto" : value === "on" ? "On" : "Off"}
                </button>
              ))}
            </div>
          </Row>
          <Separator />
          <Row title="Autoplay" description="Start the stream as soon as a channel is opened." htmlFor="autoplay">
            <Switch
              id="autoplay"
              checked={settings.autoplay}
              onCheckedChange={(autoplay) => set({ autoplay })}
            />
          </Row>
          <Separator />
          <Row
            title="Auto-failover"
            description="If a link dies or stalls, try the next link for the same channel — but only when a connection-speed check says your internet is healthy."
            htmlFor="failover"
          >
            <Switch
              id="failover"
              checked={settings.autoFailover}
              onCheckedChange={(autoFailover) => set({ autoFailover })}
            />
          </Row>
          <Separator />
          <Row
            title="Hide streams needing custom headers"
            description="Links that only work with a Referer or User-Agent a browser cannot set."
            htmlFor="headers"
          >
            <Switch
              id="headers"
              checked={settings.hideHeaderOnly}
              onCheckedChange={(hideHeaderOnly) => set({ hideHeaderOnly })}
            />
          </Row>
          <Row
            title="Anonymous usage analytics"
            description="Anonymous page-view and playback-reliability stats. Some regions start with this off until you turn it on."
            htmlFor="analytics"
          >
            <Switch
              id="analytics"
              checked={analyticsAllowed(settings.analytics, detectedCountry || null)}
              onCheckedChange={(on) => set({ analytics: on ? "on" : "off" })}
            />
          </Row>
        </div>

        <div className="border-t px-5 py-1">
          <Row title="System status" description="See how Vunta's services are doing right now.">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenChange(false)
                navigate("/status")
              }}
            >
              Check status
            </Button>
          </Row>
        </div>

        <p className="border-t px-5 py-3 text-xs text-muted-foreground">
          {index.channels.length.toLocaleString()} channels · {index.countryCounts.size} countries
          {generatedAt ? ` · snapshot ${formatDate(generatedAt)}` : ""}
        </p>
      </DialogContent>
    </Dialog>
  )
}
