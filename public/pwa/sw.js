const PREFIX = "arca-tutela-public-shell-";
const CACHE = PREFIX + "v2";
const PUBLIC_SHELL = new Set([
  "/",
  "/app.mjs",
  "/padlock-shader.mjs",
  "/styles.css",
  "/manifest.webmanifest",
  "/pwa/register.mjs",
  "/pwa/icon.svg",
]);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([...PUBLIC_SHELL])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  // STRICT RODO / PKE art. 399 guard: ONLY cache static PUBLIC_SHELL entries, NEVER /api/* or Vault JSONs.
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search ||
    url.pathname.startsWith("/api/") ||
    !PUBLIC_SHELL.has(url.pathname)
  ) {
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      return (await cache.match(request)) ?? Response.error();
    }
  })());
});
