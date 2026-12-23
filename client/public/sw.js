/* StockPro Inventory service worker.
   Caches only the app shell and static assets. Shop data / API action
   responses are NEVER cached, so stale stock or sales are never shown
   as if they were live. */
const CACHE_NAME = "stockpro-shell-v1";
const SCOPE = self.registration.scope;

function offlineResponse() {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<title>StockPro — Offline</title></head>` +
      `<body style="margin:0;font-family:system-ui,sans-serif;background:#04203f;color:#fff;` +
      `display:grid;place-items:center;min-height:100vh;padding:24px;text-align:center">` +
      `<main><h1 style="font-size:28px;margin:0 0 12px">StockPro is offline</h1>` +
      `<p style="line-height:1.6;max-width:420px;margin:0 auto">Internet is needed to load live ` +
      `stock, billing and sales data. Check your connection and reopen StockPro. ` +
      `No old shop data is shown as live.</p></main></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

async function cacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  const shellUrls = [
    SCOPE,
    new URL("manifest.webmanifest", SCOPE).href,
    new URL("icons/icon-192.png", SCOPE).href,
    new URL("icons/icon-512.png", SCOPE).href,
    new URL("icons/icon-maskable-512.png", SCOPE).href,
    new URL("icons/apple-touch-icon.png", SCOPE).href,
  ];
  await Promise.allSettled(shellUrls.map((url) => cache.add(url)));

  // Discover the built JS/CSS asset URLs from the shell HTML so the
  // installed app can open its interface while offline.
  try {
    const response = await fetch(SCOPE, { credentials: "same-origin" });
    if (response.ok) {
      const html = await response.clone().text();
      await cache.put(SCOPE, response);
      const assetUrls = new Set();
      const pattern = /(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g;
      let match;
      while ((match = pattern.exec(html)) !== null) {
        assetUrls.add(new URL(match[1], SCOPE).href);
      }
      await Promise.allSettled([...assetUrls].map((url) => cache.add(url)));
    }
  } catch {
    // First install may happen on a poor connection; runtime caching below
    // will fill the shell cache on the next successful online visit.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(cacheAppShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function isShopDataRequest(url) {
  return (
    url.pathname.endsWith("/actions") ||
    url.pathname.includes("/actions/") ||
    url.pathname.includes("/api/") ||
    url.searchParams.has("authToken")
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Live shop data always comes from the network and is never cached.
  if (isShopDataRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(SCOPE, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(SCOPE)) || offlineResponse();
        }),
    );
    return;
  }

  const cacheable =
    ["script", "style", "image", "font", "manifest"].includes(request.destination) ||
    /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?|webmanifest)$/.test(url.pathname);
  if (!cacheable) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then(async (response) => {
          if (response.ok) await cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
