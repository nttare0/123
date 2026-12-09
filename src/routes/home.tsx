import * as React from "react"

import { Spotlight } from "@/components/spotlight"
import { ChannelGrid } from "@/components/channel/channel-grid"
import { SeasonalBadge, useSeasonalEvent } from "@/components/seasonal"
import { useCatalog } from "@/lib/catalog"
import { HOME_CATEGORIES, categoryName, countryInfo, isRadio } from "@/lib/collections"
import { useDetectedCountry } from "@/lib/country"
import { isListable, popularity } from "@/lib/search"
import { cn } from "@/lib/utils"
import { useSettings } from "@/stores/settings"

export function HomePage() {
  const { index, meta } = useCatalog()
  const homeCountry = useSettings((s) => s.homeCountry)
  const medium = useSettings((s) => s.medium)
  const hideHeaderOnly = useSettings((s) => s.hideHeaderOnly)
  const detectedCountry = useDetectedCountry(!homeCountry)
  const [category, setCategory] = React.useState(medium === "radio" ? "radio" : "")
  const seasonal = useSeasonalEvent()
  const countryCode = homeCountry || detectedCountry
  const country = countryCode ? countryInfo(countryCode, meta) : null

  // The device's chosen medium (TV/radio toggle in the header) is its default
  // view: radio devices land on the radio feed, TV devices on "For you".
  React.useEffect(() => {
    setCategory(medium === "radio" ? "radio" : "")
  }, [medium])

  const { channels, localCount } = React.useMemo(() => {
    // TV and radio never share a list: the radio chip (or the device's radio
    // default) shows radio only; everything else shows TV only.
    const viewRadio = category === "radio" || medium === "radio"
    const eligible = index.channels.filter(
      (channel) => isListable(channel, hideHeaderOnly) &&
        isRadio(channel) === viewRadio &&
        (!category || channel.categories.includes(category)),
    )
    const local = eligible.filter((channel) => channel.country === countryCode)
    const rest = eligible.filter((channel) => channel.country !== countryCode)
    const rank = (a: typeof local[number], b: typeof local[number]) =>
      popularity(b) - popularity(a) || a.name.localeCompare(b.name)
    local.sort(rank)
    rest.sort(rank)
    // A single, bounded selection keeps Home calm; the full catalog is in Browse.
    return { channels: [...local, ...rest].slice(0, 24), localCount: local.length }
  }, [category, countryCode, hideHeaderOnly, index.channels, medium])

  return (
    <main className="w-full min-w-0 pb-8">
      <h1 className="sr-only">Vunta — live TV and upcoming shows</h1>
      <Spotlight />

      <div className="space-y-7 px-4 pt-6 sm:px-6 lg:px-10">
      {seasonal ? (
        <div>
          <SeasonalBadge event={seasonal} />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1 border-b pb-4" role="group" aria-label="Channel category">
        {[{ id: "", name: "For you" }, ...HOME_CATEGORIES.map((id) => ({ id, name: categoryName(id, meta) }))].map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={category === item.id}
            onClick={() => setCategory(item.id)}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-medium transition-colors",
              category === item.id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {item.name}
          </button>
        ))}
      </div>

      <section className="space-y-4" aria-label="Suggested channels">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">{category ? categoryName(category, meta) : "Your channel picks"}</h2>
          <span className="text-xs text-muted-foreground">
            {localCount && country ? `${Math.min(localCount, 24)} from ${country.name} first` : "Around the world"}
          </span>
        </div>
        <ChannelGrid channels={channels} />
      </section>
      </div>
    </main>
  )
}
