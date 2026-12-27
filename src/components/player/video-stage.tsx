import * as React from "react"

import { usePlayer } from "@/components/player/player-context"
import { PlayerControls } from "@/components/player/player-controls"
import { PlayerOverlay } from "@/components/player/player-overlay"
import { monogram, hueFromString, shrunkLogo } from "@/lib/format"
import { isRadio } from "@/lib/collections"
import type { Channel } from "@/lib/iptv/types"
import { fitPlayerRect, type PlayerRect } from "@/lib/player-layout"
import { useSettings } from "@/stores/settings"
import { cn } from "@/lib/utils"

/** Audio-only stations get a radio deck instead of a video surface. */
function RadioFace({ channel }: { channel: Channel }) {
  const hue = hueFromString(channel.id)
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: `linear-gradient(160deg, oklch(30% 0.09 ${hue}) 0%, oklch(16% 0.03 ${hue}) 70%)` }} />
      {/* Wide equalizer field along the bottom — this is a radio, not a screen. */}
      <div className="absolute inset-x-0 bottom-0 flex h-10 items-end gap-[3px] px-4 opacity-25 sm:h-14">
        {Array.from({ length: 48 }, (_, i) => (
          <span
            key={i}
            className="flex-1 origin-bottom rounded-full bg-white motion-safe:animate-[eq_1.1s_ease-in-out_infinite]"
            style={{ height: `${18 + ((i * 37) % 82)}%`, animationDelay: `${(i % 7) * 0.13}s` }}
          />
        ))}
      </div>
      <div className="relative flex h-full items-center gap-4 px-4 sm:gap-7 sm:px-10">
        <div className="relative shrink-0">
          <div
            className="absolute -inset-1.5 rounded-full opacity-80 motion-safe:animate-[spin_9s_linear_infinite]"
            style={{ background: `conic-gradient(from 0deg, transparent 0 76%, oklch(72% 0.13 ${hue}) 86%, transparent 96%)` }}
          />
          {channel.logo ? (
            <img
              src={shrunkLogo(channel.logo)}
              alt=""
              className="relative size-16 rounded-full object-contain p-1 ring-2 ring-white/20 sm:size-24"
              draggable={false}
            />
          ) : (
            <span
              className="relative flex size-16 items-center justify-center rounded-full text-2xl font-semibold text-white/90 ring-2 ring-white/20 sm:size-24"
              style={{ background: `linear-gradient(140deg, oklch(58% 0.14 ${hue}) 0%, oklch(42% 0.12 ${hue + 40}) 100%)` }}
            >
              {monogram(channel.name)}
            </span>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[0.625rem] font-medium tracking-widest text-white/70 uppercase">
            <span className="size-1.5 rounded-full bg-red-500" /> Radio · Live
          </div>
          <div className="truncate text-lg font-semibold text-white sm:text-2xl">{channel.name}</div>
          <div className="mt-1.5 flex h-4 items-end gap-0.5" aria-hidden>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className="w-1 origin-bottom rounded-full bg-white/80 motion-safe:animate-[eq_0.9s_ease-in-out_infinite]"
                style={{ height: 14, animationDelay: `${i * 0.15}s` }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

type Rect = PlayerRect

/** Keep at least this much of the mini player on-screen while dragging. */
const EDGE_PAD = 8

function dockRect(radio = false): Rect {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const narrow = vw < 640
  const width = Math.round(narrow ? Math.min(vw - 16, 340) : Math.min(384, Math.max(288, vw * 0.26)))
  // Radio docks as a band (like the theater deck), video keeps 16:9.
  const height = radio ? Math.round((width * 2) / 5) : Math.round((width * 9) / 16)
  const pad = narrow ? 8 : 16
  return { top: vh - height - pad, left: vw - width - pad, width, height }
}

function clampToViewport(pos: { top: number; left: number }, width: number, height: number) {
  return {
    top: Math.min(Math.max(pos.top, EDGE_PAD), Math.max(EDGE_PAD, window.innerHeight - height - EDGE_PAD)),
    left: Math.min(Math.max(pos.left, EDGE_PAD), Math.max(EDGE_PAD, window.innerWidth - width - EDGE_PAD)),
  }
}

/** Measure the theater slot without letting it cover the sticky header. */
function theaterRectFor(anchor: HTMLElement): Rect | null {
  const box = anchor.getBoundingClientRect()
  if (box.width <= 0 || box.height <= 0) return null

  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const compact = viewportWidth < 640
  const padding = compact ? 0 : 16
  const header = document.querySelector<HTMLElement>("[data-slot='sidebar-inset'] > header")
  const headerBottom = Math.max(0, header?.getBoundingClientRect().bottom ?? 0)
  const top = headerBottom + (compact ? 0 : 16)
  const viewportRight = Math.max(padding, viewportWidth - padding)
  const viewportBottom = Math.max(top, viewportHeight - padding)

  // Keep the surface inside the current player column. In particular, opening
  // the watch-party panel must not leave the old, wider player covering it.
  const anchorLeft = Math.max(padding, box.left)
  const anchorRight = Math.min(viewportRight, box.left + box.width)
  const useAnchorColumn = anchorRight > anchorLeft
  const left = useAnchorColumn ? anchorLeft : padding
  const right = useAnchorColumn ? anchorRight : viewportRight

  return fitPlayerRect(
    { top: box.top, left: box.left, width: box.width, height: box.height },
    { top, left, right, bottom: viewportBottom },
  )
}

/**
 * The one and only <video> element.
 *
 * It lives in a fixed layer that morphs between three shapes:
 *   theater — a fixed viewport surface, initially aligned with the page slot
 *   mini    — a floating dock, so navigating away never interrupts playback
 *   hidden  — parked off-screen (kept mounted so the media pipeline survives)
 *
 * Because the element is never re-parented, playback continues across route
 * changes, sidebar collapses and fullscreen toggles.
 */
export function VideoStage() {
  const { channel, mode, anchor, stageRef, videoRef, status, toggleFullscreen } = usePlayer()
  const setSettings = useSettings((s) => s.set)
  const radio = Boolean(channel && isRadio(channel))
  const [rect, setRect] = React.useState<Rect | null>(null)
  const [effective, setEffective] = React.useState<"hidden" | "theater" | "mini">("hidden")
  const [hovering, setHovering] = React.useState(false)
  const [idle, setIdle] = React.useState(false)
  const [dragging, setDragging] = React.useState(false)
  /* Phones turned to landscape get a window-filling picture — no tap needed. */
  const [fill, setFill] = React.useState(false)
  const statusRef = React.useRef(status)
  statusRef.current = status
  const effectiveRef = React.useRef(effective)
  effectiveRef.current = effective
  const theaterRectRef = React.useRef<Rect | null>(null)

  /** The viewer's parked position (null = default dock). Mirrors the settings store. */
  const miniPosRef = React.useRef<{ top: number; left: number } | null>(
    useSettings.getState().miniPlayerPos,
  )
  const dragRef = React.useRef<{ id: number; dx: number; dy: number } | null>(null)

  React.useLayoutEffect(() => {
    theaterRectRef.current = null
    if (!channel) {
      setEffective("hidden")
      return
    }

    let frame = 0
    let disposed = false

    const apply = () => {
      frame = 0
      if (disposed) return

      // A phone turned sideways while watching TV: the picture takes the
      // whole window. (Real fullscreen — with rotation lock — is one tap on
      // the fullscreen button away; this needs no gesture at all.) On a
      // television the player deliberately stays in its normal place in the
      // page — filling the window there trapped the remote with nowhere to
      // go but Back, so the page around it stays visible and navigable.
      const coarse = window.matchMedia("(pointer: coarse)").matches
      const landscape = window.matchMedia("(orientation: landscape)").matches
      const watching = statusRef.current === "playing" || statusRef.current === "loading"
      if (mode === "theater" && coarse && landscape && watching && !radio) {
        theaterRectRef.current = null
        setEffective("theater")
        setFill(true)
        setRect({ top: 0, left: 0, width: window.innerWidth, height: window.innerHeight })
        return
      }
      setFill(false)

      if (mode === "theater" && anchor?.isConnected) {
        const box = anchor.getBoundingClientRect()
        const visible =
          box.width > 200 &&
          box.height > 0 &&
          box.bottom > 160 &&
          box.top < window.innerHeight - 80 &&
          box.right > 0 &&
          box.left < window.innerWidth

        // Scrolling never calls apply while theater is active. A slot resize
        // (party panel, sidebar, or viewport) does, and must measure the new
        // column rather than clamping the old rectangle.
        if (theaterRectRef.current || visible) {
          const next = theaterRectFor(anchor)
          if (next && next.width > 0 && next.height > 0) {
            theaterRectRef.current = next
            setEffective("theater")
            setRect(next)
            return
          }
        }
      }

      theaterRectRef.current = null
      setEffective("mini")
      const base = dockRect(radio)
      const custom = miniPosRef.current
      setRect(custom ? { ...base, ...clampToViewport(custom, base.width, base.height) } : base)
    }

    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(apply)
    }
    const onScroll = () => {
      // Do not follow the page slot while the theater surface is open.
      if (effectiveRef.current === "theater") return
      schedule()
    }
    const onViewportChange = () => schedule()

    apply()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onViewportChange)
    window.addEventListener("orientationchange", onViewportChange)
    const observer = new ResizeObserver(onViewportChange)
    if (anchor?.isConnected) observer.observe(anchor)

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("orientationchange", onViewportChange)
      observer.disconnect()
    }
  }, [anchor, channel, mode])

  // Auto-hide the theater chrome while a stream is playing cleanly.
  React.useEffect(() => {
    if (effective !== "theater" || status !== "playing" || hovering) {
      setIdle(false)
      return
    }
    const id = window.setTimeout(() => setIdle(true), 3000)
    return () => window.clearTimeout(id)
  }, [effective, hovering, idle, status])

  const wake = React.useCallback(() => setIdle(false), [])

  /* --- mini-player repositioning --------------------------------------- */
  const park = React.useCallback(
    (pos: { top: number; left: number } | null) => {
      miniPosRef.current = pos
      setSettings({ miniPlayerPos: pos })
    },
    [setSettings],
  )

  const onPointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (effective !== "mini" || !rect) return
      if (e.pointerType === "mouse" && e.button !== 0) return
      // Controls keep their own pointer handling — drag only from the surface.
      if ((e.target as HTMLElement).closest("button, a, input, [role='slider'], [data-no-drag]")) return
      e.currentTarget.setPointerCapture(e.pointerId)
      dragRef.current = { id: e.pointerId, dx: e.clientX - rect.left, dy: e.clientY - rect.top }
      setDragging(true)
    },
    [effective, rect],
  )

  const onPointerMove = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      wake()
      const d = dragRef.current
      if (!d || d.id !== e.pointerId || !rect) return
      const next = clampToViewport(
        { top: e.clientY - d.dy, left: e.clientX - d.dx },
        rect.width,
        rect.height,
      )
      miniPosRef.current = next
      setRect({ ...rect, ...next })
    },
    [rect, wake],
  )

  const onPointerUp = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current
      if (!d || d.id !== e.pointerId) return
      dragRef.current = null
      setDragging(false)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      park(miniPosRef.current)
    },
    [park],
  )

  const onKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (effective !== "mini" || !rect) return
      if (e.key === "Home") {
        // Reset to the default dock.
        setRect(dockRect(radio))
        park(null)
        e.preventDefault()
        return
      }
      const step = e.shiftKey ? 96 : 24
      const deltas: Record<string, [number, number]> = {
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
      }
      const delta = deltas[e.key]
      if (!delta) return
      e.preventDefault()
      const next = clampToViewport(
        { top: rect.top + delta[1], left: rect.left + delta[0] },
        rect.width,
        rect.height,
      )
      miniPosRef.current = next
      setRect({ ...rect, ...next })
      park(next)
    },
    [effective, park, rect],
  )

  /* Double-tap (or double-click) the picture: straight to fullscreen. */
  const onDoubleClick = React.useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (radio) return
      if ((e.target as HTMLElement).closest("button, a, input, [role='slider'], [data-no-drag]")) return
      toggleFullscreen()
    },
    [radio, toggleFullscreen],
  )

  return (
    <div
      ref={stageRef}
      data-player-stage=""
      data-mode={effective}
      data-fill={fill || undefined}
      onDoubleClick={onDoubleClick}
      data-dragging={dragging || undefined}
      tabIndex={effective === "mini" ? 0 : -1}
      aria-label={
        effective === "mini"
          ? "Mini player. Drag or press arrow keys to reposition; Home resets."
          : undefined
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onDragStart={(e) => e.preventDefault()}
      onPointerEnter={() => setHovering(true)}
      onPointerLeave={() => setHovering(false)}
      className={cn(
        "fixed z-30 overflow-hidden bg-black text-white shadow-black/40 select-none",
        effective === "hidden" && "pointer-events-none opacity-0",
        effective === "theater" && !fill && "rounded-xl ring-1 ring-border/60 shadow-2xl",
        fill && "z-40 rounded-none shadow-none",
        effective === "mini" &&
          "rounded-xl ring-1 ring-border/70 shadow-2xl touch-none cursor-grab transition-[top,left,width,height,opacity] duration-300 ease-out motion-reduce:transition-none",
        dragging && "cursor-grabbing transition-none",
        idle && effective === "theater" && "cursor-none",
      )}
      style={
        rect
          ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
          : { top: 0, left: 0, width: 1, height: 1, opacity: 0 }
      }
    >
      <video ref={videoRef} className={cn("size-full object-contain", channel?.categories.includes("radio") ? "opacity-0" : "bg-black")} playsInline />

      {channel?.categories.includes("radio") ? <RadioFace channel={channel} /> : null}

      {channel ? (
        <>
          <PlayerOverlay mode={effective} idle={idle} onWake={wake} />
          <PlayerControls mode={effective} idle={idle} onWake={wake} />
        </>
      ) : null}
    </div>
  )
}
