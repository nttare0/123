/**
 * Party logic tests (no WebRTC needed): signal codec round-trip, party codes,
 * chat limits, invite/reply URL fragment parsing.
 */
import assert from "node:assert/strict"

import {
  capChat,
  decodeSignal,
  encodeSignal,
  makePartyCode,
  parseFragment,
  sanitizeChat,
  sanitizeName,
  type PartyMessage,
} from "../src/lib/party"

async function main() {
  // party codes: 6 chars, unambiguous alphabet
  for (let i = 0; i < 50; i++) {
    const code = makePartyCode()
    assert.equal(code.length, 6)
    assert.match(code, /^[A-Z2-9]{6}$/)
  }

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

  // signal codec round-trip (gzip path; Node 22 has CompressionStream)
  const desc = { type: "offer" as const, sdp: "v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\na=fingerprint:sha-256 AA:BB\r\n" }
  const encoded = await encodeSignal(desc)
  assert.ok(encoded.startsWith("z.") || encoded.startsWith("p."))
  const decoded = await decodeSignal(encoded)
  assert.equal(decoded.type, "offer")
  assert.equal(decoded.sdp, desc.sdp)

  // a long SDP must survive too
  const big = { type: "answer" as const, sdp: "v=0\r\n" + "a=candidate:1 1 udp 1 192.168.1.1 1234 typ host\r\n".repeat(200) }
  const bigDecoded = await decodeSignal(await encodeSignal(big))
  assert.equal(bigDecoded.sdp?.length, big.sdp.length)

  // fragment parsing: #g=AB12.signal / #a=CD34.signal
  const frag = parseFragment("#g=AB12.z.H4sIAAAAAAAAAw")
  assert.ok(frag)
  assert.equal(frag?.kind, "g")
  assert.equal(frag?.inviteId, "AB12")
  assert.equal(frag?.signal, "z.H4sIAAAAAAAAAw")
  assert.equal(parseFragment("#x=AB12.abc"), null)
  assert.equal(parseFragment(""), null)

  console.log("test-party: ok")
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
