import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

export interface SettingsState {
  /** Country the home screen is built around. */
  homeCountry: string
  /** The device's chosen medium — TV or radio — used as its default view. */
  medium: "tv" | "radio"
  /** Start playback as soon as a channel is opened. */
  autoplay: boolean
  /** Try the next mirror automatically when a source fails. */
  autoFailover: boolean
  /** Hide sources that need a Referer/User-Agent a browser cannot set. */
  hideHeaderOnly: boolean
  /** Anonymous usage analytics: "" = regional default, "on"/"off" = choice. */
  analytics: "on" | "off" | ""
  volume: number
  muted: boolean
  /** Where the viewer last parked the mini player (null = default dock). */
  miniPlayerPos: { top: number; left: number } | null
  /** Remote-control posture: "auto" detects televisions, "on"/"off" force it. */
  tvMode: "auto" | "on" | "off"
  set: (patch: Partial<SettingsState>) => void
}

const DEFAULTS = {
  homeCountry: "",
  medium: "tv" as const,
  autoplay: true,
  autoFailover: true,
  hideHeaderOnly: true,
  analytics: "" as const,
  volume: 1,
  muted: false,
  miniPlayerPos: null,
  tvMode: "auto" as const,
}

const KEYS = Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      set: (patch) => set(patch),
    }),
    {
      name: "live-tv-hub:settings",
      version: 3,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => Object.fromEntries(KEYS.map((k) => [k, state[k]])),
      // Drop keys from older versions of the app.
      migrate: (persisted) => {
        const raw = (persisted ?? {}) as Record<string, unknown>
        // Rwanda was the old hard-coded default, not a detected location.
        if (raw.homeCountry === "RW") raw.homeCountry = ""
        return Object.fromEntries(KEYS.filter((k) => k in raw).map((k) => [k, raw[k]]))
      },
    },
  ),
)

/**
 * Plain-http media is blocked as mixed content on an https page, so those
 * sources are only worth listing when the page itself is http.
 */
export function httpsOnly(): boolean {
  return typeof window !== "undefined" && window.isSecureContext
}
