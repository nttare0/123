/**
 * SPA path whitelist tests — the Shell gate must know every page the router
 * renders (the /sports 404 regression came from these drifting apart).
 */
import assert from "node:assert/strict"

import { isKnownAppPath } from "../src/lib/routes"

function main() {
  // every app page is known
  assert.ok(isKnownAppPath("/"))
  assert.ok(isKnownAppPath("/browse"))
  assert.ok(isKnownAppPath("/favourites"))
  assert.ok(isKnownAppPath("/sports"))
  assert.ok(isKnownAppPath("/tv-preview"))

  // channel pages: any single-segment id after /watch/
  assert.ok(isKnownAppPath("/watch/cnn"))
  assert.ok(isKnownAppPath("/watch/bbcnews"))
  assert.ok(isKnownAppPath("/watch/anything-with_chars"))

  // everything else is not
  assert.equal(isKnownAppPath("/watch"), false)
  assert.equal(isKnownAppPath("/watch/a/b"), false)
  assert.equal(isKnownAppPath("/sports/today"), false)
  assert.equal(isKnownAppPath("/settings"), false)
  assert.equal(isKnownAppPath("/Sports"), false) // case-sensitive
  assert.equal(isKnownAppPath(""), false)

  console.log("test-routes: ok")
}

main()
