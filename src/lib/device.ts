/**
 * Device awareness — is this a phone, a desktop, or a television?
 *
 * Televisions run real browsers (Tizen, webOS, Android TV, Fire TV, …) but
 * they are driven by a remote control from three metres away, so the app
 * switches into a TV posture when one is detected: bigger everything, D-pad
 * focus navigation, and a player that simply fills the screen.
 *
 * Detection is layered: an explicit override (?tv=1 / ?tv=0, remembered),
 * then a curated user-agent list, then a pointer/hover heuristic for the
 * many TV boxes that lie about nothing at all.
 */

const TV_UA =
  /smart-?tv|smarttv|tizen|web0s|webos|netcast|viera|hbbtv|nettv|google\s?tv|android\s?tv|bravia|aft[a-z0-9]*|crkey|olleh\s?tv|jio\s?tv|philips\s?tv|tv\s?safari|playstation|xbox/i

/** Pure user-agent check — exported for tests. */
export function uaLooksLikeTv(ua: string): boolean {
  return TV_UA.test(ua)
}

/** True when the browser reports no pointing device at all, on a large screen. */
export function looksLikeBigScreenNoPointer(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false
  const noPointer =
    !window.matchMedia("(pointer: fine)").matches && !window.matchMedia("(pointer: coarse)").matches
  const noHover = !window.matchMedia("(hover: hover)").matches
  const big = window.innerWidth >= 960
  return noPointer && noHover && big
}

const OVERRIDE_KEY = "live-tv-hub:tv-mode"

export type TvModeSetting = "auto" | "on" | "off"

/** True when the page is running inside a frame (the TV preview page). */
function isFramed(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

/**
 * The remembered explicit choice, if the visitor ever made one. A choice
 * made inside a frame (the interactive TV preview) lasts for that visit
 * only — a preview must never flip the visitor's normal browsing into TV
 * mode for good.
 */
export function tvModeOverride(): "on" | "off" | null {
  try {
    const local = localStorage.getItem(OVERRIDE_KEY)
    const session = sessionStorage.getItem(OVERRIDE_KEY)
    const value = isFramed() ? (session ?? local) : (local ?? session)
    return value === "on" || value === "off" ? value : null
  } catch {
    return null
  }
}

export function setTvModeOverride(value: "on" | "off" | null) {
  try {
    const store = isFramed() ? sessionStorage : localStorage
    if (value === null) {
      store.removeItem(OVERRIDE_KEY)
      if (store === localStorage) sessionStorage.removeItem(OVERRIDE_KEY)
    } else {
      store.setItem(OVERRIDE_KEY, value)
      if (store === localStorage) sessionStorage.removeItem(OVERRIDE_KEY)
    }
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

/** A ?tv=1 / ?tv=0 in the address bar wins, and is remembered for next time. */
export function applyUrlTvOverride() {
  try {
    const param = new URLSearchParams(window.location.search).get("tv")
    if (param === "1") setTvModeOverride("on")
    else if (param === "0") setTvModeOverride("off")
  } catch {
    /* ignore */
  }
}

/** Resolve the current TV posture from every signal, strongest first. */
export function resolveTvMode(setting: TvModeSetting): boolean {
  if (setting === "on") return true
  if (setting === "off") return false
  const override = tvModeOverride()
  if (override) return override === "on"
  if (typeof navigator === "undefined") return false
  return uaLooksLikeTv(navigator.userAgent) || looksLikeBigScreenNoPointer()
}
