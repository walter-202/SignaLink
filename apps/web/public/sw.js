// Change RELEASE when the public shell or the offline avatar changes.
// Let the browser activate updates after the last controlled window closes.
const RELEASE = 'ik-d09c27b06b06-1';
const PREFIX = 'signalink-pwa-';
const CACHE = PREFIX + RELEASE;
const MODEL = '/avatars/SignaLink_IK.glb?v=d09c27b06b06';
const LAB = '/avatar-lab';
const SHELL = ['/pwa/offline.html', '/pwa/offline.js', '/manifest.webmanifest',
  '/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/apple.png', '/pwa/maskable.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(SHELL.map(path => new Request(path, {cache:'reload', credentials:'omit'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

function storable(response) {
  return response.status === 200 && !response.redirected && response.type === 'basic' &&
    !/private|no-store/i.test(response.headers.get('cache-control') || '');
}
async function save(path, response) {
  try {
    const cache = await caches.open(CACHE);
    await cache.put(path, response);
  } catch { /* Storage is optional. An online response must still work. */ }
}
async function lookup(path) {
  try { return await (await caches.open(CACHE)).match(path, {ignoreVary:true}); }
  catch { return undefined; }
}
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== location.origin || req.method !== 'GET' || req.headers.has('authorization') ||
      req.headers.has('range') || req.headers.has('rsc') || req.headers.has('next-router-prefetch') ||
      req.headers.has('next-router-state-tree') || url.searchParams.has('_rsc')) return;
  const path = url.pathname + url.search;
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // Only the public, static lab can be saved. Never store redirects or workspace HTML.
        const res = await fetch(path === LAB ? new Request(req, {credentials:'omit'}) : req);
        if (path === LAB && storable(res) && res.headers.get('content-type')?.startsWith('text/html')) {
          await save(LAB, res.clone());
        }
        return res;
      } catch {
        if (path === LAB) {
          const lab = await lookup(LAB);
          if (lab && await lookup(MODEL)) return lab;
        }
        return await lookup('/pwa/offline.html') || Response.error();
      }
    })());
    return;
  }
  const chunk = /^\/_next\/static\/(chunks|css|media)\/[\w./%()@-]+\.(js|css|woff2)$/.test(path);
  if (!chunk && !SHELL.includes(path) && path !== MODEL) return;
  event.respondWith((async () => {
    const hit = await lookup(path);
    if (hit) return hit;
    // gzip and chunked transfers need not have a Content-Length. Validate decoded bytes.
    const res = path === MODEL
      ? await fetch(req, {credentials:'omit', integrity:'sha256-0JwnsGsGxzsmbsFtuJ+UTdbhecQC5RzAj6dYGN9LCn0='})
      : await fetch(req);
    if (storable(res)) {
      await save(path, res.clone());
    }
    return res;
  })());
});
self.addEventListener('message', event => {
  if (event.data !== 'lab-available' || !event.ports[0]) return;
  event.waitUntil((async () => {
    event.ports[0].postMessage(Boolean(await lookup(LAB) && await lookup(MODEL)));
  })());
});
