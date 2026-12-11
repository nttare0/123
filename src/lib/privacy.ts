/**
 * Analytics consent: anonymous usage stats stay off until they are allowed.
 *
 * Some regions require consent before analytics run. The rule: an explicit
 * setting always wins; otherwise analytics run automatically everywhere
 * except consent regions, where they stay off until the visitor enables
 * them in Settings. While the country estimate is still unknown, analytics
 * stay off (conservative).
 */

/** EEA + UK + CH, where consent is required before analytics. */
export const CONSENT_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
  "HU", "IE", "IS", "IT", "LI", "LT", "LU", "LV", "MT", "NL", "NO", "PL",
  "PT", "RO", "SE", "SI", "SK", "ES", "GB", "CH",
])

/** "" = automatic (regional default), "on"/"off" = the visitor's choice. */
export type AnalyticsPref = "on" | "off" | ""

export function analyticsAllowed(pref: AnalyticsPref, country: string | null): boolean {
  if (pref === "off") return false
  if (pref === "on") return true
  return country !== null && !CONSENT_COUNTRIES.has(country)
}
