import * as React from "react"
import { ArrowLeft, ArrowRight, ArrowUp, ArrowDown, CornerDownLeft } from "lucide-react"
import { Link } from "react-router-dom"

import { cn } from "@/lib/utils"

/**
 * "This is what Vunta looks like on your television."
 *
 * The real app runs inside a TV frame in TV mode, and the remote next to it
 * actually works: its keys are dispatched straight into the screen, so a
 * visitor can feel the sofa experience before ever opening the site on a
 * real TV. Clicking the screen and using real arrow keys works too.
 */

type RemoteKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"

export function TvPreviewPage() {
  const frameRef = React.useRef<HTMLIFrameElement | null>(null)

  const screenDocument = () => frameRef.current?.contentDocument ?? null

  const pressKey = (key: RemoteKey | "Escape") => {
    const doc = screenDocument()
    if (!doc) return
    const target = doc.activeElement ?? doc.body
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
  }

  const pressOk = () => {
    const doc = screenDocument()
    const active = doc?.activeElement as HTMLElement | null
    active?.click()
  }

  const padButton =
    "flex items-center justify-center rounded-lg bg-white/10 text-white/90 transition hover:bg-white/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-white/60"

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      <h1 className="text-xl font-semibold tracking-tight">Vunta on your TV</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
        This is the real site running in TV mode inside a television frame. Use the remote, or click
        the screen and use your keyboard&apos;s arrow keys — the arrows move, OK opens, Back returns.
      </p>

      <div className="mt-6 flex flex-col items-center gap-8 rounded-2xl bg-zinc-950 p-6 sm:p-10 lg:flex-row lg:items-start lg:justify-center">
        {/* The television */}
        <div className="w-full max-w-3xl">
          <div className="rounded-[1.75rem] bg-black p-3 shadow-2xl ring-1 ring-white/10 sm:rounded-[2.25rem] sm:p-4">
            <div className="relative overflow-hidden rounded-xl bg-black ring-1 ring-white/5 sm:rounded-2xl">
              <div className="aspect-video w-full">
                <iframe
                  ref={frameRef}
                  src="/?tv=1"
                  title="Vunta in TV mode — interactive preview"
                  className="h-full w-full border-0"
                  allow="autoplay; fullscreen"
                />
              </div>
              <div
                className="pointer-events-none absolute inset-0 rounded-xl sm:rounded-2xl"
                style={{ boxShadow: "inset 0 0 60px rgba(0,0,0,0.55)" }}
                aria-hidden
              />
            </div>
          </div>
          {/* Stand */}
          <div className="mx-auto h-2.5 w-40 rounded-b-xl bg-black/80" aria-hidden />
          <div className="mx-auto mt-1 h-1.5 w-56 rounded-full bg-black/50" aria-hidden />
        </div>

        {/* The remote */}
        <div className="w-full max-w-[13rem] shrink-0 rounded-3xl bg-zinc-900 p-4 shadow-xl ring-1 ring-white/10">
          <div className="mx-auto mb-3 h-1 w-8 rounded-full bg-white/15" aria-hidden />
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Remote control">
            <span />
            <button type="button" aria-label="Up" className={cn(padButton, "h-11")} onClick={() => pressKey("ArrowUp")}>
              <ArrowUp className="size-5" />
            </button>
            <span />
            <button type="button" aria-label="Left" className={cn(padButton, "h-11")} onClick={() => pressKey("ArrowLeft")}>
              <ArrowLeft className="size-5" />
            </button>
            <button
              type="button"
              aria-label="OK — open the selected item"
              className={cn(padButton, "h-11 rounded-full bg-red-600 font-semibold hover:bg-red-500")}
              onClick={pressOk}
            >
              OK
            </button>
            <button type="button" aria-label="Right" className={cn(padButton, "h-11")} onClick={() => pressKey("ArrowRight")}>
              <ArrowRight className="size-5" />
            </button>
            <span />
            <button type="button" aria-label="Down" className={cn(padButton, "h-11")} onClick={() => pressKey("ArrowDown")}>
              <ArrowDown className="size-5" />
            </button>
            <span />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              aria-label="Back"
              className={cn(padButton, "h-10 gap-1.5 text-xs")}
              onClick={() => pressKey("Escape")}
            >
              <CornerDownLeft className="size-4" /> Back
            </button>
            <button
              type="button"
              aria-label="Home"
              className={cn(padButton, "h-10 text-xs")}
              onClick={() => {
                const doc = screenDocument()
                const home = doc?.querySelector<HTMLElement>('[data-tv-item][href="/"]')
                if (home) home.click()
                else if (doc) doc.defaultView?.location.assign("/")
              }}
            >
              Home
            </button>
          </div>
          <p className="mt-3 text-center text-[0.625rem] leading-relaxed text-white/40">
            A real remote works the same way on a smart TV — arrows, OK, and Back.
          </p>
        </div>
      </div>

      <p className="mt-5 text-sm text-muted-foreground">
        On a television, Vunta switches to this mode automatically. On any other device you can turn
        it on from{" "}
        <Link to="/?tv=1" className="underline underline-offset-2">
          vunta with TV mode
        </Link>{" "}
        — the choice is remembered.
      </p>
    </div>
  )
}
