import * as React from "react"
import { toast } from "sonner"

import { applyUrlTvOverride, resolveTvMode } from "@/lib/device"
import { useSettings } from "@/stores/settings"

const HINT_KEY = "live-tv-hub:tv-hint-shown"

/**
 * Resolves whether the app is being watched on a television and puts the
 * `tv-mode` class on <html> when it is — bigger type, fatter focus rings and
 * a window-filling player all hang off that class.
 *
 * The first time TV mode turns on, a single toast teaches the remote:
 * arrows move, OK opens, Back returns.
 */
export function useTvMode(): boolean {
  const setting = useSettings((s) => s.tvMode)
  const [tv, setTv] = React.useState(false)

  React.useEffect(() => {
    applyUrlTvOverride()
    const on = resolveTvMode(setting)
    setTv(on)
    document.documentElement.classList.toggle("tv-mode", on)
    if (!on) return
    try {
      if (!localStorage.getItem(HINT_KEY)) {
        localStorage.setItem(HINT_KEY, "1")
        toast("TV mode is on", {
          description: "Use the arrows on your remote to move, OK to open, and Back to return.",
          duration: 8000,
        })
      }
    } catch {
      /* private mode: skip the hint */
    }
  }, [setting])

  return tv
}
