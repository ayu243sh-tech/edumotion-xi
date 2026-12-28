const CACHE_NAME = "edumotion-cache-v4";
const OFFLINE_URL = "/";

const PRECACHE_ASSETS = ["/", "/index.html", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(PRECACHE_ASSETS.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Only handle GET requests from this site. Never cache API calls, service worker, or other sites.
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api") ||
    url.pathname === "/service-worker.js"
  ) {
    return;
  }

  // Pages: network first, only cache successful HTML responses
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const ct = response.headers.get("content-type") || "";
          if (response.ok && ct.includes("text/html")) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // Static files: cache first, but never cache error pages or HTML returned for JS/CSS files
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        const ct = response.headers.get("content-type") || "";
        const isAsset = /\.(js|css|json|png|jpe?g|webp|svg|woff2?)$/i.test(url.pathname);
        const badMime = isAsset && ct.includes("text/html");
        if (response.ok && !badMime) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || "EduMotion";
  const options = {
    body: data.body || "You have a new update.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
