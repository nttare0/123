import { Play } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getHighlightPlayerSource } from "@/lib/highlight"
import type { SportsEvent } from "@/lib/sports"

/** Play a match highlight inside Vunta, without opening another site. */
export function HighlightPlayer({ event, onClose }: { event: SportsEvent | null; onClose: () => void }) {
  const source = getHighlightPlayerSource(event?.video)

  return (
    <Dialog open={Boolean(event)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-w-4xl overflow-hidden p-0" showCloseButton={false}>
        {event ? (
          <>
            <DialogHeader className="border-b px-5 py-4 pr-12 text-left">
              <DialogTitle className="text-base sm:text-lg">{event.title}</DialogTitle>
              <DialogDescription>
                {event.league || event.sport || "Match"} · Highlights play here without leaving Vunta.
              </DialogDescription>
            </DialogHeader>

            <div className="aspect-video w-full bg-black">
              {source?.kind === "iframe" ? (
                <iframe
                  key={source.src}
                  src={source.src}
                  title={`${event.title} highlights`}
                  className="size-full border-0"
                  allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              ) : source?.kind === "video" ? (
                <video
                  key={source.src}
                  src={source.src}
                  title={`${event.title} highlights`}
                  className="size-full"
                  controls
                  autoPlay
                  playsInline
                />
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-white/70">
                  <Play className="size-7" aria-hidden />
                  <p>This highlight is not available for embedded playback.</p>
                </div>
              )}
            </div>

            <div className="flex justify-end border-t px-5 py-3">
              <Button type="button" variant="outline" size="sm" onClick={onClose} data-tv-item="">
                Close highlights
              </Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
