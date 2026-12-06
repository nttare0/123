/**
 * UI notification sound.
 *
 * From cuelume by Daniel Belyi — MIT licensed, © 2026 Daniel Belyi
 * (https://github.com/danielwh2/cuelume). Cuelume is the sound lineage
 * behind several Bencho UI sounds (Beacon, Glass, Keycap, …), rebuilt from
 * cuelume under MIT. The `attention` cue is a high glass bell used for
 * incoming chat pops.
 */
import { play } from "cuelume"

export function playPopSound(): void {
  try {
    play("attention", { volume: 0.4 })
  } catch {
    /* audio can be blocked before the first user gesture — never break the app */
  }
}
