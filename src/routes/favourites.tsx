import * as React from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"

import { ChannelGrid } from "@/components/channel/channel-grid"
import { ChannelRow } from "@/components/channel/channel-row"
import { Button } from "@/components/ui/button"
import { useCatalog } from "@/lib/catalog"
import { isRadio } from "@/lib/collections"
import type { Channel } from "@/lib/iptv/types"
import { useLibrary } from "@/stores/library"

export function FavouritesPage() {
  const { index } = useCatalog()
  const favorites = useLibrary((s) => s.favorites)
  const recents = useLibrary((s) => s.recents)
  const clearFavorites = useLibrary((s) => s.clearFavorites)
  const clearRecents = useLibrary((s) => s.clearRecents)

  const favouriteChannels = React.useMemo(
    () =>
      favorites
        .map((id) => index.byId.get(id))
        .filter((channel): channel is Channel => Boolean(channel)),
    [favorites, index.byId],
  )

  const recentChannels = React.useMemo(
    () =>
      recents
        .map((entry) => index.byId.get(entry.id))
        .filter((channel): channel is Channel => Boolean(channel))
        .slice(0, 18),
    [index.byId, recents],
  )

  // TV and radio never share a list — favourites and history are split too.
  const favTv = favouriteChannels.filter((c) => !isRadio(c))
  const favRadio = favouriteChannels.filter(isRadio)
  const splitFavs = favTv.length > 0 && favRadio.length > 0
  const recentTv = recentChannels.filter((c) => !isRadio(c))
  const recentRadio = recentChannels.filter(isRadio)

  return (
    <div className="w-full min-w-0 space-y-9 px-4 py-6 sm:px-6 lg:px-10">
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
            Favourites
            {favouriteChannels.length ? (
              <span className="ml-2 text-xs font-normal text-muted-foreground tabular-nums">
                {favouriteChannels.length}
              </span>
            ) : null}
          </h1>
          {favouriteChannels.length ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => {
                clearFavorites()
                toast.success("Favourites cleared")
              }}
            >
              Clear all
            </Button>
          ) : null}
        </div>

        {!favTv.length && !favRadio.length ? (
          <ChannelGrid
            channels={[]}
            pageSize={60}
            emptyTitle="No favourites yet"
            emptyDescription="Tap the heart on any channel to keep it here."
            emptyAction={
              <Button asChild variant="outline" size="sm">
                <Link to="/browse">Browse channels</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-8">
            {favTv.length ? (
              <div className="space-y-4">
                {splitFavs ? (
                  <h2 className="text-sm font-medium text-muted-foreground">TV channels</h2>
                ) : null}
                <ChannelGrid channels={favTv} pageSize={60} />
              </div>
            ) : null}
            {favRadio.length ? (
              <div className="space-y-4">
                {splitFavs ? (
                  <h2 className="text-sm font-medium text-muted-foreground">Radio stations</h2>
                ) : null}
                <ChannelGrid channels={favRadio} pageSize={60} />
              </div>
            ) : null}
          </div>
        )}
      </div>

      {recentTv.length ? (
        <ChannelRow
          title="Recently watched TV"
          channels={recentTv}
          size="sm"
          action={
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => {
                clearRecents()
                toast.success("History cleared")
              }}
            >
              Clear
            </Button>
          }
        />
      ) : null}
      {recentRadio.length ? (
        <ChannelRow
          title="Recently watched radio"
          channels={recentRadio}
          size="sm"
          action={
            recentTv.length ? undefined : (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-muted-foreground"
                onClick={() => {
                  clearRecents()
                  toast.success("History cleared")
                }}
              >
                Clear
              </Button>
            )
          }
        />
      ) : null}
    </div>
  )
}
