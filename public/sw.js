const cacheName = "citron-v16";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        c.addAll([
          "/",
          "/assets/manifest.webmanifest",
          "/assets/citron-180.png",
          "/assets/citron-192.png",
          "/assets/citron-512.png",
          "/assets/citron-32.png",
          "/assets/citron.svg",
          "/assets/victory.wav",
        ]),
      )
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("citron-") && k !== cacheName)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    u.origin !== location.origin ||
    e.request.method !== "GET" ||
    !(
      u.pathname === "/" ||
      u.pathname === "/three.js" ||
      u.pathname.startsWith("/assets/")
    )
  )
    return;
  e.respondWith(
    caches.open(cacheName).then(async (c) => {
      try {
        const r = await fetch(e.request);
        if (r.ok) await c.put(u.pathname, r.clone());
        return r;
      } catch (err) {
        return (await c.match(u.pathname)) || Response.error();
      }
    }),
  );
});
