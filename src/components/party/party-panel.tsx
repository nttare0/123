import * as React from "react"
import { track } from "@vercel/analytics/react"
import { Copy, Dices, LogOut, MessageSquare, Send, Share2, Users, X } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"

import { usePlayer } from "@/components/player/player-context"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  isValidPartyCode,
  makePartyCode,
  normalizePartyCode,
  PartyError,
  PartySession,
  RETRY_INTERVAL_MS,
  shouldRetry,
  type PartyCallbacks,
} from "@/lib/party"
import { playPopSound } from "@/lib/sounds"
import { cn } from "@/lib/utils"
import { useParty } from "@/stores/party"

/**
 * Watch-party panel — a docked side column next to the player (not an
 * overlay), closable and reopenable via the Party button. Stays mounted
 * while the party runs: playback sync and incoming-message pop-overs keep
 * working after the panel is closed.
 */
export function PartyPanel() {
  const party = useParty()
  const player = usePlayer()
  const navigate = useNavigate()
  const [codeInput, setCodeInput] = React.useState("")
  const [joinInput, setJoinInput] = React.useState("")
  const [chatText, setChatText] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [retries, setRetries] = React.useState(0)

  /* refs so the long-lived session callbacks see fresh player/navigate */
  const playerRef = React.useRef(player)
  playerRef.current = player
  const navigateRef = React.useRef(navigate)
  navigateRef.current = navigate

  const callbacks = React.useMemo<PartyCallbacks>(
    () => ({
      onRoster: (members) => useParty.getState().set({ members }),
      onChat: (msg) => {
        useParty.getState().pushMessage(msg)
        /* closed panel → pop the message over with a sound */
        if (!useParty.getState().open) {
          toast(`${msg.name}: ${msg.text.slice(0, 80)}`, {
            duration: 6000,
            action: {
              label: "Open",
              onClick: () => useParty.getState().setOpen(true),
            },
          })
          playPopSound()
        }
      },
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

  const joinParty = React.useCallback(
    async (code: string) => {
      setBusy(true)
      setError("")
      const session = new PartySession(code, useParty.getState().displayName, false, callbacks)
      useParty.getState().startParty(session)
      try {
        await session.start()
        setRetries(0)
      } catch (err) {
        if (err instanceof PartyError && err.kind === "host-offline") {
          /* not an error — the host just isn't online yet; auto-retry below */
          setRetries(1)
          useParty.getState().set({ status: "waiting" })
        } else {
          useParty.getState().endParty()
          setError(err instanceof Error ? err.message : "Couldn't join the party.")
        }
      } finally {
        setBusy(false)
      }
    },
    [callbacks],
  )

  /* --- auto-join when the link carries ?party=CODE --------------------- */
  const autoJoinedRef = React.useRef(false)
  React.useEffect(() => {
    if (autoJoinedRef.current) return
    const code = normalizePartyCode(new URLSearchParams(window.location.search).get("party") ?? "")
    if (!code) return
    autoJoinedRef.current = true
    const current = useParty.getState().session
    if (current?.code === code) return // already the host of this party
    if (current) useParty.getState().endParty()
    void joinParty(code)
  }, [joinParty])

  /* --- guest auto-retry while the host isn't reachable ----------------- */
  React.useEffect(() => {
    const session = useParty.getState().session
    if (!session || session.isHost || busy) return
    if (party.status !== "waiting" || retries <= 0 || !shouldRetry(retries)) return
    const timer = window.setTimeout(() => {
      setRetries((r) => r + 1)
      session.retry().catch((err) => {
        if (err instanceof PartyError && err.kind === "host-offline") return
        useParty.getState().endParty()
        setError(err instanceof Error ? err.message : "Couldn't join the party.")
      })
    }, RETRY_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [party.status, retries, busy])

  /* --- host: broadcast playback state (and re-send when someone joins)  */
  React.useEffect(() => {
    const session = useParty.getState().session
    if (!session || !session.isHost) return
    session.sendPlayback(player.status === "playing", player.channel?.id ?? null)
  }, [player.status, player.channel?.id, party.members.length])

  const connected = party.status === "connected"
  const isHost = party.session?.isHost ?? false

  const startParty = () => {
    const code = normalizePartyCode(codeInput) || makePartyCode()
    if (!isValidPartyCode(code)) {
      setError("Codes are 3–24 characters: letters, numbers, - or _.")
      return
    }
    setBusy(true)
    setError("")
    const session = new PartySession(code, party.displayName, true, callbacks)
    useParty.getState().startParty(session)
    session
      .start()
      .catch((err: unknown) => {
        useParty.getState().endParty()
        if (err instanceof PartyError && err.kind === "code-taken") {
          setError(err.message)
        } else {
          setError(err instanceof Error ? err.message : "Couldn't start the party.")
        }
      })
      .finally(() => setBusy(false))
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
    setError("")
    setRetries(0)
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

  const shareUrl = party.session
    ? `${window.location.origin}${window.location.pathname}?party=${party.session.code}`
    : ""

  /* the panel can be closed and reopened at any time; the party keeps running */
  if (!party.open) return null

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-border/60 bg-background lg:h-[calc(100vh-6rem)] lg:w-[23rem] lg:border-t-0 lg:border-l">
      <header className="flex items-center gap-2 border-b border-border/60 px-5 py-4">
        <Users className="size-4" />
        <h2 className="flex-1 text-sm font-semibold">Watch party</h2>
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
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={() => party.setOpen(false)}
          aria-label="Close party panel"
        >
          <X className="size-4" />
        </Button>
      </header>
      <p className="border-b border-border/60 px-5 py-2.5 text-[0.6875rem] leading-relaxed text-muted-foreground">
        Share the link and anyone who opens it joins automatically. Chat and playback go directly
        between browsers — the party keeps running when this panel is closed.
      </p>

      {!party.session ? (
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-5">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Your name</span>
            <Input
              value={party.displayName}
              onChange={(e) => party.saveName(e.target.value)}
              placeholder="e.g. Dad"
              maxLength={24}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
              Party code — pick one you like
            </span>
            <div className="flex gap-1.5">
              <Input
                value={codeInput}
                onChange={(e) => setCodeInput(normalizePartyCode(e.target.value))}
                placeholder="e.g. family-night"
                maxLength={24}
                className="font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => setCodeInput(makePartyCode())}
                aria-label="Suggest a random code"
                title="Suggest a random code"
              >
                <Dices className="size-4" />
              </Button>
            </div>
            <span className="mt-1 block text-[0.6875rem] text-muted-foreground">
              Letters, numbers, - or _. Keep it secret — anyone with the code joins.
            </span>
          </label>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <Button onClick={startParty} disabled={busy} className="justify-start">
            <Users className="size-4" /> Start the party
          </Button>
          <div className="border-t border-border/60 pt-4">
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Got a code instead?</p>
            <div className="flex gap-1.5">
              <Input
                value={joinInput}
                onChange={(e) => setJoinInput(normalizePartyCode(e.target.value))}
                placeholder="Enter the code"
                maxLength={24}
                className="h-8 font-mono text-xs"
              />
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !isValidPartyCode(joinInput)}
                onClick={() => void joinParty(joinInput)}
              >
                Join
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {isHost ? (
            <div className="space-y-1.5 border-b border-border/60 px-5 py-4">
              <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">
                Send this link — anyone who opens it joins automatically:
              </p>
              <div className="flex gap-1.5">
                <Input readOnly value={shareUrl} className="h-8 font-mono text-[0.625rem]" />
                <Button variant="outline" size="icon" className="size-8 shrink-0" onClick={() => copy(shareUrl, "Invite link")} aria-label="Copy invite link">
                  <Copy className="size-3.5" />
                </Button>
                <Button variant="outline" size="icon" className="size-8 shrink-0" onClick={() => share(shareUrl)} aria-label="Share invite link">
                  <Share2 className="size-3.5" />
                </Button>
              </div>
              <Button variant="outline" size="sm" asChild>
                <a href={`https://wa.me/?text=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer noopener">
                  Share on WhatsApp
                </a>
              </Button>
            </div>
          ) : null}

          {!isHost && party.status === "waiting" ? (
            <div className="border-b border-border/60 bg-amber-500/5 px-5 py-3 text-xs text-muted-foreground">
              {retries > 0
                ? `Waiting for the host to open “${party.partyCode}”… retrying (${retries})`
                : "Connected — loading the party…"}
              {retries > 0 && !shouldRetry(retries) ? (
                <button type="button" onClick={() => setRetries(1)} className="ml-1 font-medium text-foreground underline">
                  Try again
                </button>
              ) : null}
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
              <LogOut className="size-3.5" /> {isHost ? "End the party" : "Leave party"}
            </Button>
          </div>
        </>
      )}
    </aside>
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
