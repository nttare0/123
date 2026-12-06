/**
 * Party logic tests (no network needed): custom party codes, sanitizers,
 * chat caps.
 */
import assert from "node:assert/strict"

import {
  capChat,
  isValidPartyCode,
  makePartyCode,
  normalizePartyCode,
  sanitizeChat,
  sanitizeName,
  type PartyMessage,
} from "../src/lib/party"

function main() {
  // random codes stay valid
  for (let i = 0; i < 50; i++) {
    const code = makePartyCode()
    assert.equal(code.length, 6)
    assert.match(code, /^[a-z0-9]+$/)
    assert.ok(isValidPartyCode(code))
  }

  // custom codes: normalize user input to the allowed alphabet
  assert.equal(normalizePartyCode("Family-Night"), "family-night")
  assert.equal(normalizePartyCode("  Summer 2026!! "), "summer2026")
  assert.equal(normalizePartyCode("パーティー"), "")
  assert.equal(normalizePartyCode("x".repeat(50)).length, 24)

  // custom code validation: 3–24 chars of [a-z0-9_-]
  assert.ok(isValidPartyCode("family-night"))
  assert.ok(isValidPartyCode("abc"))
  assert.ok(isValidPartyCode("a_b-c9"))
  assert.equal(isValidPartyCode("ab"), false) // too short
  assert.equal(isValidPartyCode(""), false)
  assert.equal(isValidPartyCode("x".repeat(25)), false) // too long
  assert.equal(isValidPartyCode("Family"), false) // uppercase rejected (normalize first)
  assert.equal(isValidPartyCode("party time"), false) // space rejected

  // sanitizers
  assert.equal(sanitizeName("  Dad  "), "Dad")
  assert.equal(sanitizeName(""), "Guest")
  assert.equal(sanitizeName("x".repeat(100)).length, 24)
  assert.equal(sanitizeChat("  hello\n  world  "), "hello world")
  assert.equal(sanitizeChat("x".repeat(600)).length, 500)

  // chat cap
  const msgs: PartyMessage[] = Array.from({ length: 150 }, (_, i) => ({
    id: String(i),
    from: "a",
    name: "a",
    text: String(i),
    t: i,
  }))
  const capped = capChat(msgs)
  assert.equal(capped.length, 100)
  assert.equal(capped[0].text, "50")

  console.log("test-party: ok")
}

main()
