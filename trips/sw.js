/* PlanPort offline helper (service worker).
   - The page itself: try the network first (so updates show up), fall back to the saved copy.
   - Libraries, fonts, icons, map outlines: use the saved copy, refresh it in the background.
   - Map tiles: keep the ones you've looked at (up to ~4000) so viewed areas work offline.
   - Database calls (Supabase) are never cached here; the page keeps its own copy of your trips. */
const V = "pp-v1";
const SHELL = "pp-shell-" + V, LIBS = "pp-libs-" + V, TILES = "pp-tiles";
const SHELL_URLS = ["./", "./index.html", "./config.js", "./manifest.webmanifest", "./favicon.svg", "./icon-192.png", "./apple-touch-icon.png"];
const LIB_URLS = [
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js",
  "https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js",
  "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json",
  "https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json"
];
const LIB_HOSTS = ["unpkg.com", "cdnjs.cloudflare.com", "cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];
const TILE_HOSTS = ["server.arcgisonline.com", "tile.openstreetmap.org", "opentopomap.org", "basemaps.cartocdn.com"];
const TILE_MAX = 4000;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const s = await caches.open(SHELL);
    await Promise.all(SHELL_URLS.map(u => s.add(u).catch(() => {})));
    const l = await caches.open(LIBS);
    await Promise.all(LIB_URLS.map(async u => { try { const r = await fetch(u, { mode: "cors" }); if (r.ok) await l.put(u, r); } catch (_) { try { const r = await fetch(u, { mode: "no-cors" }); await l.put(u, r); } catch (__) {} } }));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keep = [SHELL, LIBS, TILES];
    for (const k of await caches.keys()) if (k.startsWith("pp-") && !keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

async function networkFirst(req, cacheName) {
  const c = await caches.open(cacheName);
  try {
    const r = await timeout(fetch(req), 6000);
    if (r && r.ok) c.put(req.mode === "navigate" ? "./index.html" : req, r.clone());
    return r;
  } catch (_) {
    return (await c.match(req, { ignoreSearch: true })) || (await c.match("./index.html")) || Response.error();
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const c = await caches.open(cacheName);
  const hit = await c.match(req);
  const net = fetch(req).then(r => { if (r && (r.ok || r.type === "opaque")) c.put(req, r.clone()); return r; }).catch(() => null);
  return hit || (await net) || Response.error();
}

let trimT = null;
async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req);
  if (hit) return hit;
  try {
    const r = await fetch(req);
    if (r && (r.ok || r.type === "opaque")) {
      await c.put(req, r.clone());
      clearTimeout(trimT); trimT = setTimeout(async () => { const ks = await c.keys(); if (ks.length > TILE_MAX) for (const k of ks.slice(0, ks.length - TILE_MAX)) await c.delete(k); }, 5000);
    }
    return r;
  } catch (_) { return Response.error(); }
}

self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (!u.pathname.startsWith("/trips/")) return;
    if (req.mode === "navigate" || u.pathname.endsWith("/trips/") || u.pathname.endsWith("index.html") || u.pathname.endsWith("config.js")) { e.respondWith(networkFirst(req, SHELL)); return; }
    if (u.pathname.endsWith("sw.js")) return;
    e.respondWith(staleWhileRevalidate(req, SHELL)); return;
  }
  if (TILE_HOSTS.some(h => u.hostname === h || u.hostname.endsWith("." + h))) { e.respondWith(tile(req)); return; }
  if (LIB_HOSTS.includes(u.hostname)) { e.respondWith(staleWhileRevalidate(req, LIBS)); return; }
});
