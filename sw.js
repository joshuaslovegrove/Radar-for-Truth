/* Radar for Truth — offline cache, Piece 2 (Deeper). */
const CACHE = "radar-piece2-v1";
const CORE = [
  "index.html", "styles.css", "app.js", "manifest.json", "icon.svg",
  "data/genesis.js", "data/lexicon.js", "data/contexts.js", "data/deeper.js"
];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request))
  );
});
