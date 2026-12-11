import * as React from "react"
import { Analytics } from "@vercel/analytics/react"
import { SpeedInsights } from "@vercel/speed-insights/react"

import { analyticsAllowed } from "@/lib/privacy"
import { detectCountry } from "@/lib/country"
import { useSettings } from "@/stores/settings"

/**
 * Mounts the anonymous analytics scripts only when they are allowed:
 * the visitor's explicit choice wins, otherwise the regional default
 * applies, and while the country estimate is unknown nothing mounts.
 */
export function AnalyticsGate() {
  const pref = useSettings((s) => s.analytics)
  const [country, setCountry] = React.useState<string | null>(null)

  React.useEffect(() => {
    let alive = true
    void detectCountry().then((code) => {
      if (alive) setCountry(code || null)
    })
    return () => {
      alive = false
    }
  }, [])

  if (!analyticsAllowed(pref, country)) return null
  return (
    <>
      <Analytics
        beforeSend={(event) => {
          // Query strings and fragments can carry search terms: strip them.
          const url = event.url.split("?")[0].split("#")[0]
          return { ...event, url }
        }}
      />
      <SpeedInsights />
    </>
  )
}
