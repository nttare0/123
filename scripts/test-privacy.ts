/**
 * Analytics consent rule tests: explicit choice wins, consent regions stay
 * off by default, and an unknown country is treated conservatively.
 */
import assert from "node:assert/strict"

import { analyticsAllowed, CONSENT_COUNTRIES } from "../src/lib/privacy.ts"

assert.equal(analyticsAllowed("on", "DE"), true, "explicit on wins everywhere")
assert.equal(analyticsAllowed("off", "US"), false, "explicit off wins everywhere")
assert.equal(analyticsAllowed("off", null), false, "explicit off applies while the country is unknown")

assert.equal(analyticsAllowed("", "US"), true, "automatic: outside consent regions")
assert.equal(analyticsAllowed("", "RW"), true)
assert.equal(analyticsAllowed("", "DE"), false, "automatic: consent regions start off")
assert.equal(analyticsAllowed("", "GB"), false)
assert.equal(analyticsAllowed("", "CH"), false)
assert.equal(analyticsAllowed("", null), false, "automatic: unknown country is conservative")

assert.ok(CONSENT_COUNTRIES.has("FR") && CONSENT_COUNTRIES.has("NO") && CONSENT_COUNTRIES.has("LI"))
assert.equal(CONSENT_COUNTRIES.has("US"), false)

console.log("privacy: ok (11 assertions)")
