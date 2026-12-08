const cacheName = "packaging-lead-desk-v12";
const assets = ["./", "./index.html", "./manifest.webmanifest", "./assets/style.css", "./assets/app.js",
    "./assets/core.mjs", "./assets/catalog.js", "./assets/discovery.js", "./assets/geography.mjs", "./assets/country-data.mjs", "./assets/world-index.mjs", "./assets/world-templates.mjs", "./assets/factory.mjs", "./assets/purchase.mjs", "./assets/purchase-evidence.json", "./assets/shortlist.json", "./assets/website-audit.json", "./assets/market-brief.json", "./assets/business-AU.json", "./assets/business-AE.json", "./assets/guide.html", "./assets/icon-192.png", "./assets/icon-512.png",
    "./assets/shop-scenes.mjs", "./assets/shop-prospects.json"];
self.addEventListener("install", event => {
    event.waitUntil(caches.open(cacheName).then(async cache=>{
        await cache.addAll(assets);
        try { await cache.add("./assets/auto-leads.json"); } catch {}
    }).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(name => name.startsWith("packaging-lead-desk-") && name !== cacheName).map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});
self.addEventListener("fetch", event => {
    if (event.request.method !== "GET" || !event.request.url.startsWith(self.registration.scope)) return;
    event.respondWith((async () => {
        const cache = await caches.open(cacheName);
        try {
            const response = await fetch(event.request);
            if (response.ok && [...assets,"./assets/auto-leads.json"].some(path => new URL(path, self.registration.scope).href === event.request.url)) {
                await cache.put(event.request, response.clone());
            }
            return response;
        } catch (error) {
            const saved = await cache.match(event.request) || (event.request.mode === "navigate" && await cache.match("./index.html"));
            if (saved) return saved;
            return new Response("Offline", {status:503, headers:{"Content-Type":"text/plain"}});
        }
    })());
});
