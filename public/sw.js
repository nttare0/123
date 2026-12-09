/* Cache only the offline screen and its assets—never video, API data or analytics. */
const CACHE = "zepvi-offline-v2"
const ASSETS = ["/offline.html", "/icons/icon-192.png", "/favicon.svg"]

self.addEventListener("install", (event) => {
  // Add assets individually so one bad response can never block the whole
  // install (addAll rejects wholesale and would leave the SW stuck on an old,
  // possibly poisoned cache).
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(ASSETS.map((asset) => cache.add(asset).catch(() => undefined))),
    ),
  )
  // Do not force activation/reload while a visitor is watching TV.
})

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("zepvi-offline-") && key !== CACHE)
      .map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()))
})

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || event.request.method !== "GET") return
  if (event.request.mode === "navigate") {
    // Keep real network status codes, including 404s; fallback only when offline.
    event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")))
  } else if (ASSETS.includes(url.pathname)) {
    // Stale-while-revalidate: serve instantly, then refresh the copy in the
    // background so a bad or stale cached icon heals itself on the next visit.
    event.respondWith(
      caches.match(url.pathname).then((cached) => {
        const network = fetch(event.request)
          .then((response) => {
            if (response.ok) {
              return caches.open(CACHE).then((cache) => cache.put(url.pathname, response.clone())).then(() => response)
            }
            return response
          })
          .catch(() => cached)
        return cached || network
      }),
    )
  }
})
