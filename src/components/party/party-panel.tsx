import * as React from "react"
import { track } from "@vercel/analytics/react"
import { Copy, LogOut, MessageSquare, Send, Share2, UserPlus, Users } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"

import { usePlayer } from "@/components/player/player-context"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { makePartyCode, parseFragment, PartySession, type PartyCallbacks } from "@/lib/party"
import { cn } from "@/lib/utils"
import { useParty } from "@/stores/party"

const PENDING_KEY = "live-tv-hub:party-pending"

interface ReplyPayload {
  code: string
  invId: string
  signal: string
}

/**
 * Watch-party panel. Stays mounted on the watch page: the WebRTC session must
 * outlive the sheet, and playback sync keeps running while the sheet is closed.
 *
 * Signaling travels through the user's own messenger: the invite link carries
 * the host's offer in its URL fragment (fragments never reach a server) and the
 * guest's reply link carries the answer back. A reply link usually opens in a
 * different browser tab than the party, so tabs talk over BroadcastChannel —
 * same-origin, still fully serverless.
 */
export function PartyPanel({ channelId }: { channelId: string | null }) {
  const party = useParty()
  const player = usePlayer()
  const navigate = useNavigate()
  const [replyUrl, setReplyUrl] = React.useState("")
  const [paste, setPaste] = React.useState("")
  const [chatText, setChatText] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  /* refs so the long-lived session callbacks see fresh player/navigate */
  const playerRef = React.useRef(player)
  playerRef.current = player
  const navigateRef = React.useRef(navigate)
  navigateRef.current = navigate

  const callbacks = React.useMemo<PartyCallbacks>(
    () => ({
      onRoster: (members) => useParty.getState().set({ members }),
      onChat: (msg) => useParty.getState().pushMessage(msg),
      onPlayback: (playing, targetChannel) => {
        const p = playerRef.current
        if (targetChannel && targetChannel !== (p.channel?.id ?? null)) {
          navigateRef.current(`/watch/${targetChannel}`)
          return
        }
        if (playing && (p.status === "paused" || p.status === "idle")) p.togglePlay()
        if (!playing && p.status === "playing") p.togglePlay()
      },
      onStatus: (state) => useParty.getState().set({ status: state }),
    }),
    [],
  )

  /* guest join: answer the host's offer and show the reply code */
  const joinAsGuest = React.useCallback(
    (payload: ReplyPayload) => {
      setBusy(true)
      const session = new PartySession(payload.code, useParty.getState().displayName, false, callbacks)
      session
        .joinFromInvite(payload.invId, payload.signal)
        .then(async (answer) => {
          const url = `${window.location.origin}/watch/${encodeURIComponent(channelId ?? "")}?party=${payload.code}&i=${payload.invId}#a=${answer}`
          setReplyUrl(url)
          useParty.getState().startParty(session)
        })
        .catch(() => {
          track("party_failed", { role: "guest" })
          toast.error("Couldn't open that party invite — ask the host for a fresh link.")
          sessionStorage.removeItem(PENDING_KEY)
        })
        .finally(() => setBusy(false))
    },
    [callbacks, channelId],
  )

  /* host: accept one guest reply (in this tab) */
  const acceptHere = React.useCallback(
    async (invId: string, signal: string) => {
      const session = useParty.getState().session
      if (!session || !session.self.host) return false
      try {
        await session.acceptReply(invId, signal)
        toast.success("A guest is joining…")
        return true
      } catch (err) {
        track("party_failed", { role: "host" })
        toast.error(err instanceof Error ? err.message : "That join code didn't work.")
        return false
      }
    },
    [],
  )

  /* --- URL fragments (#g invite / #a reply) + cross-tab bridge ----------- */
  const handledRef = React.useRef(false)
  React.useEffect(() => {
    if (handledRef.current) return
    handledRef.current = true

    const bridge = new BroadcastChannel("live-tv-hub:party")
    bridge.onmessage = (event: MessageEvent) => {
      const data = event.data as { kind: string } & ReplyPayload
      if (data?.kind === "reply") {
        /* another tab received a guest's reply link — accept if we host that party */
        const session = useParty.getState().session
        if (session?.self.host && session.code === data.code) {
          void acceptHere(data.invId, data.signal).then((ok) => {
            if (ok) bridge.postMessage({ kind: "accepted", code: data.code })
          })
        }
      } else if (data?.kind === "accepted") {
        toast.success("Joined! Close this tab and go back to watching.")
      }
    }

    const frag = parseFragment(window.location.hash)
    const params = new URLSearchParams(window.location.search)
    const code = params.get("party") ?? ""
    const invId = params.get("i") ?? frag?.inviteId ?? ""

    if (frag?.kind === "g" && code) {
      /* guest: fresh invite — remember it (resume after refresh) and join */
      const payload: ReplyPayload = { code, invId, signal: frag.signal }
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(payload))
      history.replaceState(null, "", window.location.pathname + window.location.search)
      joinAsGuest(payload)
    } else if (frag?.kind === "a" && code) {
      /* reply link: usually in a fresh tab — hand it to the party's tab */
      const payload: ReplyPayload = { code, invId, signal: frag.signal }
      history.replaceState(null, "", window.location.pathname + window.location.search)
      const session = useParty.getState().session
      if (session?.self.host && session.code === code) {
        void acceptHere(payload.invId, payload.signal)
      } else {
        bridge.postMessage({ kind: "reply", ...payload })
        toast.info("Waiting for your party tab to accept… keep it open.")
      }
    } else if (!useParty.getState().session) {
      /* refresh mid-join: resume from the remembered invite */
      try {
        const stored = sessionStorage.getItem(PENDING_KEY)
        if (stored) joinAsGuest(JSON.parse(stored) as ReplyPayload)
      } catch {
        /* ignore */
      }
    }

    return () => bridge.close()
  }, [acceptHere, joinAsGuest])

  /* --- host: broadcast playback state --------------------------------- */
  React.useEffect(() => {
    const session = useParty.getState().session
    if (!session || !session.self.host) return
    session.sendPlayback(player.status === "playing", player.channel?.id ?? null)
  }, [player.status, player.channel?.id])

  const connected = party.status === "connected"
  const isHost = party.session?.self.host ?? false

  const startParty = () => {
    const session = new PartySession(makePartyCode(), party.displayName, true, callbacks)
    useParty.getState().startParty(session)
    track("party_started", {})
  }

  const generateInvite = async () => {
    const session = useParty.getState().session
    if (!session || !channelId) return
    setBusy(true)
    try {
      const { url } = await session.createInvite(channelId)
      useParty.getState().set({ inviteUrl: url })
    } finally {
      setBusy(false)
    }
  }

  const acceptPaste = async () => {
    setBusy(true)
    try {
      let invId = ""
      let signal = ""
      const trimmed = paste.trim()
      try {
        const asUrl = new URL(trimmed)
        invId = asUrl.searchParams.get("i") ?? ""
        const frag = parseFragment(asUrl.hash)
        if (frag?.kind === "a") signal = frag.signal
      } catch {
        const [id, ...rest] = trimmed.split(".")
        invId = id.replace(/^#?a=/, "")
        signal = rest.join(".")
      }
      if (!signal) throw new Error("That doesn't look like a join code.")
      if (await acceptHere(invId, signal)) setPaste("")
    } finally {
      setBusy(false)
    }
  }

  const sendChat = () => {
    const session = useParty.getState().session
    if (!session || !chatText.trim()) return
    const msg = session.sendChat(chatText)
    if (msg) {
      useParty.getState().pushMessage(msg)
      track("party_chat_sent", {})
      setChatText("")
    }
  }

  const leave = () => {
    useParty.getState().endParty()
    setReplyUrl("")
    sessionStorage.removeItem(PENDING_KEY)
    useParty.getState().set({ open: false })
  }

  const copy = async (text: string, label: string) => {
    await navigator.clipboard.writeText(text)
    toast.success(`${label} copied`)
  }

  const share = async (text: string) => {
    if (navigator.share) {
      await navigator.share({ text }).catch(() => undefined)
    } else {
      await copy(text, "Link")
    }
  }

  return (
    <Sheet open={party.open} onOpenChange={party.setOpen}>
      <SheetContent side="right" className="flex w-[25rem] flex-col gap-0 p-0 sm:max-w-[25rem]">
        <SheetHeader className="border-b border-border/60 px-5 py-4">
          <SheetTitle className="flex items-center gap-2">
            <Users className="size-4" /> Watch party
            {party.partyCode ? (
              <button
                type="button"
                onClick={() => copy(party.partyCode, "Party code")}
                className="rounded-md border border-border/70 px-1.5 py-0.5 font-mono text-[0.6875rem] tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                title="Copy party code"
              >
                {party.partyCode}
              </button>
            ) : null}
          </SheetTitle>
          <SheetDescription className="text-xs">
            Watch together over a direct browser-to-browser link. Party info stays in each person's
            browser — nothing is stored on our servers.
          </SheetDescription>
        </SheetHeader>

        {!party.session ? (
          <div className="flex flex-1 flex-col gap-4 px-5 py-5">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Your name</span>
              <Input
                value={party.displayName}
                onChange={(e) => party.saveName(e.target.value)}
                placeholder="e.g. Dad"
                maxLength={24}
              />
            </label>
            <Button onClick={startParty} disabled={busy} className="justify-start">
              <Users className="size-4" /> Start a party on this channel
            </Button>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Press <strong>Invite someone</strong> and send each person their own link. When they
              open it they send back a one-tap join code — click it (or paste it here) to let them
              in. Chat and playback stay in sync for everyone.
            </p>
          </div>
        ) : (
          <>
            {isHost ? (
              <div className="space-y-2.5 border-b border-border/60 px-5 py-4">
                <Button variant="outline" size="sm" onClick={generateInvite} disabled={busy || !channelId}>
                  <UserPlus className="size-3.5" /> Invite someone
                </Button>
                {party.inviteUrl ? (
                  <div className="space-y-1.5">
                    <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">
                      Send this to one person (make a new invite for each):
                    </p>
                    <div className="flex gap-1.5">
                      <Input readOnly value={party.inviteUrl} className="h-8 font-mono text-[0.625rem]" />
                      <Button variant="outline" size="icon" className="size-8 shrink-0" onClick={() => copy(party.inviteUrl, "Invite")} aria-label="Copy invite">
                        <Copy className="size-3.5" />
                      </Button>
                      <Button variant="outline" size="icon" className="size-8 shrink-0" onClick={() => share(party.inviteUrl)} aria-label="Share invite">
                        <Share2 className="size-3.5" />
                      </Button>
                    </div>
                    <div className="flex gap-1.5">
                      <Input
                        value={paste}
                        onChange={(e) => setPaste(e.target.value)}
                        placeholder="…or paste their join code here"
                        className="h-8 text-xs"
                      />
                      <Button variant="outline" size="sm" onClick={acceptPaste} disabled={busy || !paste.trim()}>
                        Accept
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {replyUrl ? (
              <div className="space-y-1.5 border-b border-border/60 bg-primary/5 px-5 py-4">
                <p className="text-xs font-medium">Send this join code back to the host:</p>
                <div className="flex gap-1.5">
                  <Input readOnly value={replyUrl} className="h-8 font-mono text-[0.625rem]" />
                  <Button variant="outline" size="icon" className="size-8 shrink-0" onClick={() => copy(replyUrl, "Join code")} aria-label="Copy join code">
                    <Copy className="size-3.5" />
                  </Button>
                </div>
                <div className="flex gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => share(replyUrl)}>
                    <Share2 className="size-3.5" /> Share
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <a href={`https://wa.me/?text=${encodeURIComponent(replyUrl)}`} target="_blank" rel="noreferrer noopener">
                      WhatsApp
                    </a>
                  </Button>
                </div>
                <p className="text-[0.6875rem] text-muted-foreground">Waiting for the host to accept you…</p>
              </div>
            ) : null}

            <div className="border-b border-border/60 px-5 py-3">
              <p className="mb-2 flex items-center gap-1.5 text-[0.625rem] font-medium tracking-wider text-muted-foreground uppercase">
                <Users className="size-3" /> In the party ({party.members.length})
              </p>
              <ul className="space-y-1">
                {party.members.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-sm">
                    <span className={cn("size-1.5 rounded-full", connected ? "bg-emerald-500" : "bg-amber-400")} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{m.name}</span>
                    {m.host ? <Badge variant="secondary" className="text-[0.625rem]">Host</Badge> : null}
                    {m.id === party.session?.self.id ? (
                      <Badge variant="outline" className="text-[0.625rem]">You</Badge>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <p className="flex items-center gap-1.5 px-5 pt-3 pb-2 text-[0.625rem] font-medium tracking-wider text-muted-foreground uppercase">
                <MessageSquare className="size-3" /> Chat
              </p>
              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-3">
                {party.messages.map((m) => (
                  <li key={m.id} className={cn("text-sm", m.from === party.session?.self.id && "text-right")}>
                    <span className="text-[0.625rem] text-muted-foreground">
                      {m.from === party.session?.self.id ? "You" : m.name} ·{" "}
                      {new Date(m.t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {/* text rendered as a React node — never innerHTML */}
                    <p className="mt-0.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-left break-words">{m.text}</p>
                  </li>
                ))}
                {party.messages.length === 0 ? (
                  <li className="text-xs text-muted-foreground">Say hello — messages stay in this browser only.</li>
                ) : null}
              </ul>
              <div className="flex gap-1.5 border-t border-border/60 px-5 py-3">
                <Input
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) sendChat()
                  }}
                  placeholder={connected ? "Message the party…" : "Connecting…"}
                  maxLength={500}
                  disabled={!connected}
                />
                <Button size="icon" className="shrink-0" onClick={sendChat} disabled={!connected || !chatText.trim()} aria-label="Send message">
                  <Send className="size-4" />
                </Button>
              </div>
            </div>

            <div className="border-t border-border/60 px-5 py-3">
              <Button variant="outline" size="sm" onClick={leave} className="text-destructive hover:text-destructive">
                <LogOut className="size-3.5" /> Leave party
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

/** Small trigger for the watch-page action bar. */
export function PartyTrigger() {
  const open = useParty((s) => s.open)
  const setOpen = useParty((s) => s.setOpen)
  const active = useParty((s) => s.status === "connected" || s.status === "waiting")

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => setOpen(!open)}
      className={cn("gap-1.5", active && "border-emerald-500/60 text-emerald-600 dark:text-emerald-400")}
    >
      <Users className="size-4" />
      Party
      {active ? <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden /> : null}
    </Button>
  )
}
