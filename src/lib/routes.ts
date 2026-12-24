/**
 * Paths the SPA knows how to render. The Shell gate keeps invalid routes on
 * the 404 page without waiting for the channel catalog to download, so this
 * list must stay in sync with the router in src/App.tsx.
 */
const KNOWN_PATHS = ["/", "/browse", "/favourites", "/news", "/sports", "/status", "/tv-preview"]

export function isKnownAppPath(pathname: string): boolean {
  return (
    KNOWN_PATHS.includes(pathname) ||
    /^\/watch\/[^/]+$/.test(pathname) ||
    /^\/tv\/[^/]+$/.test(pathname)
  )
}
