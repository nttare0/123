import { track } from "@vercel/analytics/react"
import Peer, { type DataConnection } from "peerjs"

/**
 * Watch party — direct browser-to-browser (WebRTC data channels via PeerJS).
 *
 * The party code IS the host's peer ID: anyone who opens the share link
 * auto-connects to the party, and the host picks the code they want.
 * PeerJS's public broker (0.peerjs.com) is used only for ephemeral connection
 * setup (WebRTC handshake); chat, roster and playback travel directly between
 * participants' browsers and party info is stored only in each person's
 * browser — never in any site database.
 *
 * https://peerjs.com — peerjs 1.5.5 (verified: default cloud 0.peerjs.com:443,
 * errors "unavailable-id" and "peer-unavailable" as typed PeerError).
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
  | { type: "hello"; name: string }
  | { type: "roster"; members: PartyMember[] }
  | { type: "chat"; msg: PartyMessage }
  | { type: "playback"; playing: boolean; channelId: string | null; t: number }
  | { type: "bye"; id: string }
  | { type: "end" }

export interface PartyCallbacks {
  onRoster: (members: PartyMember[]) => void
  onChat: (msg: PartyMessage) => void
  onPlayback: (playing: boolean, channelId: string | null) => void
  onStatus: (state: "idle" | "waiting" | "connected" | "closed") => void
}

export type PartyErrorKind = "code-taken" | "host-offline" | "network"

export class PartyError extends Error {
  readonly kind: PartyErrorKind
  constructor(kind: PartyErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

export const MAX_CHAT = 500
export const MAX_NAME = 24
export const MIN_CODE = 3
export const MAX_CODE = 24

const STUN_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] },
]

/* --- party codes (host picks their own) --------------------------------- */

const CODE_PATTERN = /^[a-z0-9_-]+$/

/** Lowercase, keep [a-z0-9_-], clamp length. Returns "" when nothing usable. */
export function normalizePartyCode(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, MAX_CODE)
}

export function isValidPartyCode(code: string): boolean {
  return code.length >= MIN_CODE && code.length <= MAX_CODE && CODE_PATTERN.test(code)
}

/** Random fallback when the user doesn't want to think of one. */
export function makePartyCode(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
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

/* --- the session (one Peer per tab, host relays like a star) ------------ */

const RETRY_DELAY_MS = 5000
const MAX_RETRIES = 24 // ~2 minutes of waiting for the host to come online

export class PartySession {
  readonly code: string
  readonly self: PartyMember
  readonly isHost: boolean
  private readonly callbacks: PartyCallbacks
  private peer: Peer | null = null
  private readonly conns = new Map<string, DataConnection>()
  private members: PartyMember[] = []
  private ended = false

  constructor(code: string, name: string, isHost: boolean, callbacks: PartyCallbacks) {
    this.code = code
    this.isHost = isHost
    this.self = { id: code, name: sanitizeName(name), host: isHost }
    this.callbacks = callbacks
    this.members = [this.self]
  }

  /**
   * Host: claim the code as the peer ID (rejects with "code-taken" if taken).
   * Guest: auto-connect to the code (rejects with "host-offline" if nobody's home).
   */
  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const config = { config: { iceServers: STUN_SERVERS } }
      const peer = this.isHost ? new Peer(this.code, config) : new Peer(config)
      this.peer = peer
      let settled = false

      peer.on("error", (error) => {
        if (settled) return // live session: don't tear down on a late transient error
        settled = true
        if (error.type === "unavailable-id") {
          reject(new PartyError("code-taken", "That code is already in use — try another one."))
        } else if (error.type === "peer-unavailable") {
          reject(new PartyError("host-offline", "The host hasn't opened the party yet."))
        } else {
          reject(new PartyError("network", "Couldn't reach the party network."))
        }
        peer.destroy()
      })

      peer.on("open", (id) => {
        this.self.id = id
        if (this.isHost) {
          peer.on("connection", (conn) => this.attach(conn))
          this.callbacks.onStatus("waiting")
          track("party_started", {})
          settled = true
          resolve()
        } else {
          const conn = peer.connect(this.code, { label: "party" })
          conn.on("open", () => {
            this.attach(conn)
            this.send({ type: "hello", name: this.self.name }, conn)
            this.callbacks.onStatus("connected")
            track("party_joined", {})
            settled = true
            resolve()
          })
        }
      })
    })
  }

  /** Guest: reconnect after a drop (host refreshed, network blip). */
  retry(): Promise<void> {
    for (const conn of this.conns.values()) conn.close()
    this.conns.clear()
    this.peer?.destroy()
    this.peer = null
    return this.start()
  }

  sendChat(text: string): PartyMessage | null {
    const clean = sanitizeChat(text)
    if (!clean) return null
    const msg: PartyMessage = {
      id: crypto.randomUUID().slice(0, 8),
      from: this.self.id,
      name: this.self.name,
      text: clean,
      t: Date.now(),
    }
    this.broadcast({ type: "chat", msg })
    return msg
  }

  sendPlayback(playing: boolean, channelId: string | null) {
    if (!this.isHost) return
    this.broadcast({ type: "playback", playing, channelId, t: Date.now() })
  }

  /** Leave the party. The host ending it tells everyone to stop. */
  leave() {
    this.ended = true
    if (this.isHost) this.broadcast({ type: "end" })
    else this.broadcast({ type: "bye", id: this.self.id })
    for (const conn of this.conns.values()) conn.close()
    this.conns.clear()
    this.peer?.destroy()
    this.peer = null
    this.callbacks.onStatus("closed")
  }

  /* --- internals ------------------------------------------------------ */

  private attach(conn: DataConnection) {
    const memberId = conn.peer
    this.conns.set(memberId, conn)
    conn.on("data", (raw) => this.receive(String(raw), memberId))
    conn.on("close", () => this.drop(memberId))
    if (this.isHost) {
      this.send({ type: "roster", members: this.members }, conn)
    }
  }

  private drop(memberId: string) {
    this.conns.delete(memberId)
    if (this.ended) return
    this.members = this.members.filter((m) => m.id !== memberId)
    if (this.isHost) {
      this.broadcast({ type: "roster", members: this.members })
      if (this.conns.size === 0) this.callbacks.onStatus("waiting")
    } else {
      /* the host's connection dropped — the panel offers auto-retry */
      this.callbacks.onStatus("waiting")
    }
    this.callbacks.onRoster(this.members)
  }

  private receive(raw: string, fromId: string) {
    let event: WireEvent
    try {
      event = JSON.parse(raw) as WireEvent
    } catch {
      return
    }
    switch (event.type) {
      case "hello": {
        const member: PartyMember = { id: fromId, name: sanitizeName(event.name), host: false }
        this.members = [...this.members.filter((m) => m.id !== member.id), member]
        if (this.isHost) this.broadcast({ type: "roster", members: this.members })
        this.callbacks.onRoster(this.members)
        break
      }
      case "roster":
        this.members = event.members
        this.callbacks.onRoster(this.members)
        break
      case "chat":
        if (this.isHost) {
          /* relay to everyone except the sender */
          for (const [id, conn] of this.conns) {
            if (id !== fromId) this.send(event, conn)
          }
        }
        this.callbacks.onChat(event.msg)
        break
      case "playback":
        if (!this.isHost) this.callbacks.onPlayback(event.playing, event.channelId)
        break
      case "bye":
        this.members = this.members.filter((m) => m.id !== event.id)
        if (this.isHost) this.broadcast({ type: "roster", members: this.members })
        this.callbacks.onRoster(this.members)
        break
      case "end":
        /* the host ended the party — no retries */
        this.ended = true
        for (const conn of this.conns.values()) conn.close()
        this.conns.clear()
        this.callbacks.onStatus("closed")
        break
    }
  }

  private broadcast(event: WireEvent) {
    for (const conn of this.conns.values()) this.send(event, conn)
  }

  private send(event: WireEvent, conn: DataConnection) {
    try {
      conn.send(JSON.stringify(event))
    } catch {
      /* connection closing — the drop handler cleans up */
    }
  }
}

/** Convenience for the panel: guest auto-retry with a small back-off. */
export function shouldRetry(retries: number): boolean {
  return retries < MAX_RETRIES
}

export const RETRY_INTERVAL_MS = RETRY_DELAY_MS
