import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

import { track } from "@vercel/analytics/react"

export interface RecentEntry {
  id: string
  at: number
}

interface LibraryState {
  /** Channel ids, most recently added first. */
  favorites: string[]
  /** Last watched, most recent first. */
  recents: RecentEntry[]
  toggleFavorite: (id: string) => void
  clearFavorites: () => void
  addRecent: (id: string) => void
  clearRecents: () => void
}

const MAX_RECENTS = 40

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      favorites: [],
      recents: [],
      toggleFavorite: (id) => {
        const adding = !get().favorites.includes(id)
        track("favourite_toggled", { id, action: adding ? "add" : "remove" })
        set((state) => ({
          favorites: adding ? [id, ...state.favorites] : state.favorites.filter((f) => f !== id),
        }))
      },
      clearFavorites: () => set({ favorites: [] }),
      addRecent: (id) =>
        set((state) => ({
          recents: [
            { id, at: Date.now() },
            ...state.recents.filter((r) => r.id !== id),
          ].slice(0, MAX_RECENTS),
        })),
      clearRecents: () => set({ recents: [] }),
    }),
    {
      name: "live-tv-hub:library",
      version: 2,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ favorites: state.favorites, recents: state.recents }),
      migrate: (persisted) => {
        const raw = (persisted ?? {}) as Record<string, unknown>
        return { favorites: raw.favorites ?? [], recents: raw.recents ?? [] }
      },
    },
  ),
)
