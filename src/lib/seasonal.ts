/**
 * Seasonal moments (Kwibuka, Turkey Day, Christmas, Halloween, New Year,
 * Valentine's Day).
 *
 * Everything here is a pure function of the visitor's local date: when the
 * window ends the app is back to normal with no cleanup. Windows are
 * month/day based and year-agnostic; New Year wraps Dec 31 → Jan 1.
 *
 * Kwibuka is remembrance, not celebration: it is styled solemnly and it
 * turns the favicon into the flame of remembrance.
 */

export type SeasonalKind = "christmas" | "halloween" | "kwibuka" | "new-year" | "thanksgiving" | "valentines"

export interface SeasonalEvent {
  kind: SeasonalKind
  /** Remembrance events drop every festive device and dress in mourning. */
  style: "festive" | "remembrance"
  label: string
  emoji: string
  hat: "santa" | "witch" | "party" | "heart" | "pilgrim" | "flame"
  from: [number, number]
  to: [number, number]
}

const EVENTS: SeasonalEvent[] = [
  // New Year first: it wins on Dec 31 / Jan 1.
  {
    kind: "new-year",
    style: "festive",
    label: "Happy New Year",
    emoji: "🎉",
    hat: "party",
    from: [12, 31],
    to: [1, 1],
  },
  {
    kind: "christmas",
    style: "festive",
    label: "Merry Christmas",
    emoji: "🎄",
    hat: "santa",
    from: [12, 18],
    to: [12, 26],
  },
  {
    kind: "halloween",
    style: "festive",
    label: "Happy Halloween",
    emoji: "🎃",
    hat: "witch",
    from: [10, 28],
    to: [11, 1],
  },
  {
    kind: "valentines",
    style: "festive",
    label: "Happy Valentine's Day",
    emoji: "💝",
    hat: "heart",
    from: [2, 13],
    to: [2, 15],
  },
  // "Turkey Day season": mid-November through the Thanksgiving weekend.
  // The 4th Thursday (Nov 22–28, whatever the year) always falls inside.
  {
    kind: "thanksgiving",
    style: "festive",
    label: "Happy Turkey Day",
    emoji: "🦃",
    hat: "pilgrim",
    from: [11, 15],
    to: [11, 29],
  },
  // Kwibuka — the national week of remembrance for the 1994 Genocide
  // against the Tutsi in Rwanda (April 7–13; flags at half-mast, the
  // Flame of Hope lit at Gisozi). Solemn by design.
  {
    kind: "kwibuka",
    style: "remembrance",
    label: "Remembering the victims of the 1994 Genocide against the Tutsi",
    emoji: "🕯️",
    hat: "flame",
    from: [4, 7],
    to: [4, 13],
  },
]

function inWindow(now: Date, from: [number, number], to: [number, number]): boolean {
  const key = (m: number, d: number) => m * 100 + d
  const cur = key(now.getMonth() + 1, now.getDate())
  const a = key(from[0], from[1])
  const b = key(to[0], to[1])
  return a <= b ? cur >= a && cur <= b : cur >= a || cur <= b
}

export function currentEvent(now: Date = new Date()): SeasonalEvent | null {
  return EVENTS.find((e) => inWindow(now, e.from, e.to)) ?? null
}

/** Preview override: ?season=kwibuka|thanksgiving|christmas|halloween|new-year|valentines|none */
export type SeasonalOverride = SeasonalKind | "none"

/** Accepts the URL value (also "newyear" and "turkey-day"); null when it names nothing. */
export function parseSeasonOverride(param: string | null | undefined): SeasonalOverride | null {
  if (!param) return null
  const value = param.trim().toLowerCase()
  if (value === "none") return "none"
  const kind = value === "newyear" ? "new-year" : value === "turkey-day" ? "thanksgiving" : value
  return (EVENTS.some((e) => e.kind === kind) ? kind : null) as SeasonalOverride | null
}

/** The event definition for a kind (kinds come from EVENTS). */
export function eventFor(kind: SeasonalKind): SeasonalEvent {
  return EVENTS.find((e) => e.kind === kind) ?? EVENTS[0]
}

/**
 * The effective look. A "none" override (or none at all) falls through to
 * the real date window: when an event is really live, no URL can hide it.
 */
export function effectiveEvent(
  override: SeasonalOverride | null,
  now: Date = new Date(),
): SeasonalEvent | null {
  if (override && override !== "none") return eventFor(override)
  return currentEvent(now)
}

/** The clock crossed into a new year between two samples (midnight moment). */
export function crossedNewYear(prev: Date | null, now: Date): boolean {
  return Boolean(prev) && prev!.getFullYear() < now.getFullYear()
}

/** The New Year greeting is shown once per year, per device. */
export function nyeSeen(year: number): boolean {
  try {
    return localStorage.getItem(`seasonal:nye:${year}`) === "1"
  } catch {
    return true
  }
}

export function markNyeSeen(year: number): void {
  try {
    localStorage.setItem(`seasonal:nye:${year}`, "1")
  } catch {
    /* ignore */
  }
}
