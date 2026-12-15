// Offline support: app shell is cached; news is fetched fresh, falling back to the last copy.
const CACHE = "morning-brief-v1";
const SHELL = ["./", "index.html", "styles.css", "app.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Network first for everything (so updates show), cache as fallback when offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        const key = url.pathname.includes("/data/") ? url.origin + url.pathname : e.request;
        caches.open(CACHE).then((c) => c.put(key, copy));
        return res;
      })
      .catch(() => caches.match(url.pathname.includes("/data/") ? url.origin + url.pathname : e.request))
  );
});
