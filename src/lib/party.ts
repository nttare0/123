import { track } from "@vercel/analytics/react"

/**
 * Watch party — pure browser-to-browser (WebRTC data channels).
 *
 * Nothing here touches a server: the invite link carries the host's WebRTC
 * offer in the URL fragment (fragments are never sent to any server), and the
 * guest's reply code carries the answer back via whatever chat app the family
 * already uses. Party state (display name, chat log) lives in localStorage.
 */

export interface PartyMember {
  id: string
  name: string
  host: boolean
}

export interface PartyMessage {
  id: string
  from: string
  name: string
  text: string
  t: number
}

export type WireEvent =
  | { type: "hello"; id: string; name: string }
  | { type: "roster"; members: PartyMember[] }
  | { type: "chat"; msg: PartyMessage }
  | { type: "playback"; playing: boolean; channelId: string | null; t: number }
  | { type: "bye"; id: string }

export interface PartyCallbacks {
  onRoster: (members: PartyMember[]) => void
  onChat: (msg: PartyMessage) => void
  onPlayback: (playing: boolean, channelId: string | null) => void
  onStatus: (state: "idle" | "waiting" | "connected" | "closed") => void
}

export const MAX_CHAT = 500
export const MAX_NAME = 24

const STUN_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] },
]

/* --- party codes ------------------------------------------------------- */

/** Short, unambiguous, URL-safe: 6 chars from A-Z2-7. */
export function makePartyCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
}

export function sanitizeName(name: string): string {
  return name.trim().slice(0, MAX_NAME) || "Guest"
}

export function sanitizeChat(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_CHAT)
}

/** Keep only the most recent messages for one party. */
export function capChat(messages: PartyMessage[], max = 100): PartyMessage[] {
  return messages.length > max ? messages.slice(-max) : messages
}

/* --- signal codec (offer/answer travel inside URL fragments) ------------ */

function toB64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromB64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"))
  return await new Response(stream).text()
}

/** Encode an SDP description into a compact URL fragment payload. */
export async function encodeSignal(desc: RTCSessionDescriptionInit): Promise<string> {
  const json = JSON.stringify({ type: desc.type, sdp: desc.sdp })
  try {
    return "z." + toB64Url(await gzip(json))
  } catch {
    return "p." + toB64Url(new TextEncoder().encode(json))
  }
}

export async function decodeSignal(code: string): Promise<RTCSessionDescriptionInit> {
  const [kind, payload] = [code.slice(0, 2), code.slice(2)]
  const json =
    kind === "z."
      ? await gunzip(fromB64Url(payload))
      : new TextDecoder().decode(fromB64Url(payload))
  const parsed = JSON.parse(json) as { type: RTCSdpType; sdp?: string }
  return { type: parsed.type, sdp: parsed.sdp }
}

/* --- local storage (party info lives in each member's browser) ---------- */

interface PartyStore {
  displayName: string
  chats: Record<string, PartyMessage[]>
}

const STORE_KEY = "live-tv-hub:party"

function loadStore(): PartyStore {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PartyStore>
      return { displayName: parsed.displayName ?? "", chats: parsed.chats ?? {} }
    }
  } catch {
    /* corrupt or unavailable storage — start fresh */
  }
  return { displayName: "", chats: {} }
}

function saveStore(store: PartyStore) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store))
  } catch {
    /* storage full or blocked — chat still works, it just won't persist */
  }
}

export function loadDisplayName(): string {
  return loadStore().displayName
}

export function saveDisplayName(name: string) {
  const store = loadStore()
  store.displayName = sanitizeName(name)
  saveStore(store)
}

export function loadChat(partyId: string): PartyMessage[] {
  return loadStore().chats[partyId] ?? []
}

export function appendChat(partyId: string, msg: PartyMessage): PartyMessage[] {
  const store = loadStore()
  const next = capChat([...(store.chats[partyId] ?? []), msg])
  store.chats[partyId] = next
  saveStore(store)
  return next
}

/* --- the WebRTC session ------------------------------------------------ */

interface Slot {
  pc: RTCPeerConnection
  channel: RTCDataChannel | null
  member: PartyMember
}

/** Answers arrive keyed to the invite that produced them. */
function parseFragment(hash: string): { kind: "g" | "a"; inviteId: string; signal: string } | null {
  // #g=<inviteId>.<signal>  (host → guest offer)   |   #a=<inviteId>.<signal> (guest → host answer)
  const match = /^#([ga])=([A-Za-z0-9]{4})\.(.+)$/.exec(hash)
  if (!match) return null
  return { kind: match[1] as "g" | "a", inviteId: match[2], signal: match[3] }
}

export { parseFragment }

export class PartySession {
  readonly code: string
  readonly self: PartyMember
  private readonly callbacks: PartyCallbacks
  private readonly slots = new Map<string, Slot>()
  private readonly pending = new Map<string, RTCPeerConnection>()
  private members: PartyMember[] = []

  constructor(code: string, name: string, isHost: boolean, callbacks: PartyCallbacks) {
    this.code = code
    this.self = { id: makePartyCode(), name: sanitizeName(name), host: isHost }
    this.callbacks = callbacks
    this.members = [this.self]
  }

  /* --- host ---------------------------------------------------------- */

  /** Mint a one-use invite link; each guest gets their own offer. */
  async createInvite(channelId: string | null): Promise<{ url: string; inviteId: string }> {
    const inviteId = makePartyCode().slice(0, 4)
    const pc = this.newPeer()
    this.pending.set(inviteId, pc)
    const channel = pc.createDataChannel("party")
    this.attachChannel(channel, inviteId)
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    await waitIce(pc)
    const signal = await encodeSignal(pc.localDescription as RTCSessionDescriptionInit)
    const url = `${location.origin}/watch/${encodeURIComponent(channelId ?? "")}?party=${this.code}&i=${inviteId}#g=${signal}`
    track("party_invite_created", {})
    return { url, inviteId }
  }

  /** Apply a guest's reply code (pasted text or a clicked reply link). */
  async acceptReply(inviteId: string, signal: string): Promise<void> {
    const pc = this.pending.get(inviteId)
    if (!pc) throw new Error("That invite link has already been used — generate a fresh one.")
    await pc.setRemoteDescription(await decodeSignal(signal))
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    await waitIce(pc)
    // The data channel "open" event completes the join.
  }

  /* --- guest ---------------------------------------------------------- */

  /** Answer the host's offer from the invite URL; returns the reply payload. */
  async joinFromInvite(inviteId: string, signal: string): Promise<string> {
    const pc = this.newPeer()
    this.pending.set(inviteId, pc)
    pc.ondatachannel = (event) => {
      this.attachChannel(event.channel, inviteId)
    }
    await pc.setRemoteDescription(await decodeSignal(signal))
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    await waitIce(pc)
    track("party_joined", {})
    return await encodeSignal(pc.localDescription as RTCSessionDescriptionInit)
  }

  /* --- shared --------------------------------------------------------- */

  sendChat(text: string): PartyMessage | null {
    const clean = sanitizeChat(text)
    if (!clean) return null
    const msg: PartyMessage = {
      id: makePartyCode(),
      from: this.self.id,
      name: this.self.name,
      text: clean,
      t: Date.now(),
    }
    this.broadcast({ type: "chat", msg })
    return msg
  }

  sendPlayback(playing: boolean, channelId: string | null) {
    if (!this.self.host) return
    this.broadcast({ type: "playback", playing, channelId, t: Date.now() })
  }

  leave() {
    this.broadcast({ type: "bye", id: this.self.id })
    for (const slot of this.slots.values()) {
      slot.channel?.close()
      slot.pc.close()
    }
    for (const pc of this.pending.values()) pc.close()
    this.slots.clear()
    this.pending.clear()
    this.callbacks.onStatus("closed")
  }

  /* --- internals ------------------------------------------------------ */

  private newPeer(): RTCPeerConnection {
    return new RTCPeerConnection({ iceServers: STUN_SERVERS })
  }

  private attachChannel(channel: RTCDataChannel, slotId: string) {
    channel.onopen = () => {
      const isGuest = !this.self.host
      // Guests announce themselves; the host answers with the roster.
      if (isGuest) this.send({ type: "hello", id: this.self.id, name: this.self.name }, channel)
      else this.send({ type: "roster", members: this.members }, channel)
      this.promote(slotId, channel)
      this.callbacks.onStatus("connected")
    }
    channel.onmessage = (event) => this.receive(event.data, channel)
    channel.onclose = () => this.drop(slotId)
  }

  /** A channel became live: bind it to the member slot and tell everyone. */
  private promote(slotId: string, channel: RTCDataChannel) {
    const pc = this.pending.get(slotId)
    if (!pc) return
    this.pending.delete(slotId)
    // Placeholder identity until the guest's hello names them.
    const slot: Slot = { pc, channel, member: { id: slotId, name: "Guest", host: false } }
    this.slots.set(slotId, slot)
  }

  private drop(slotId: string) {
    const slot = this.slots.get(slotId)
    if (!slot) return
    this.slots.delete(slotId)
    this.members = this.members.filter((m) => m.id !== slot.member.id)
    if (this.self.host) {
      this.broadcast({ type: "roster", members: this.members })
    } else {
      this.callbacks.onStatus("closed")
    }
  }

  private receive(raw: string, from: RTCDataChannel) {
    let event: WireEvent
    try {
      event = JSON.parse(raw) as WireEvent
    } catch {
      return
    }
    switch (event.type) {
      case "hello": {
        const slotId = [...this.slots.entries()].find(([, s]) => s.channel === from)?.[0]
        if (slotId) {
          const slot = this.slots.get(slotId)!
          slot.member = { id: event.id, name: sanitizeName(event.name), host: false }
          this.members = [...this.members.filter((m) => m.id !== slot.member.id), slot.member]
        }
        if (this.self.host) this.broadcast({ type: "roster", members: this.members })
        this.callbacks.onRoster(this.members)
        break
      }
      case "roster":
        this.members = event.members
        this.callbacks.onRoster(this.members)
        break
      case "chat":
        if (this.self.host) {
          // Relay to everyone except the sender; sender already showed it locally.
          for (const slot of this.slots.values()) {
            if (slot.channel !== from) this.send(event, slot.channel)
          }
        }
        this.callbacks.onChat(event.msg)
        break
      case "playback":
        if (!this.self.host) this.callbacks.onPlayback(event.playing, event.channelId)
        break
      case "bye":
        this.members = this.members.filter((m) => m.id !== event.id)
        if (this.self.host) this.broadcast({ type: "roster", members: this.members })
        this.callbacks.onRoster(this.members)
        break
    }
  }

  private broadcast(event: WireEvent) {
    for (const slot of this.slots.values()) this.send(event, slot.channel)
  }

  private send(event: WireEvent, channel: RTCDataChannel | null) {
    try {
      channel?.send(JSON.stringify(event))
    } catch {
      /* channel closing — the drop handler cleans up */
    }
  }
}

/** Non-trickle signaling: wait for all ICE candidates before sharing the SDP. */
function waitIce(pc: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", check)
      window.clearTimeout(timer)
      resolve()
    }
    const check = () => {
      if (pc.iceGatheringState === "complete") done()
    }
    const timer = window.setTimeout(done, timeoutMs)
    pc.addEventListener("icegatheringstatechange", check)
  })
}
