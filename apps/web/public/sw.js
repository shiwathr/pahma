const SHELL_CACHE = 'pahma-shell-v4';
const TILE_CACHE = 'pahma-tiles-v1';
const DATA_CACHE = 'pahma-data-v2';

const SHELL_ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/icons/pahma-icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => ![SHELL_CACHE, TILE_CACHE, DATA_CACHE].includes(k))
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

function isMapTileUrl(url) {
  return (
    url.includes('tile.opentopomap.org') ||
    url.includes('tiles.openfreemap.org') ||
    url.includes('tiles.maps.eox.at') ||
    url.includes('elevation-tiles-prod/terrarium')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = request.url;

  // Cache-first for map tiles (supports offline regional map viewing)
  if (isMapTileUrl(url)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const resp = await fetch(request);
          if (resp.ok || resp.type === 'opaque') {
            cache.put(request, resp.clone());
          }
          return resp;
        } catch {
          return cached || new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // Network-first for API data and GeoJSON geodata files so updates appear immediately
  if (url.includes('/api/v1/') || url.includes('/geodata/')) {
    event.respondWith(
      caches.open(DATA_CACHE).then(async (cache) => {
        try {
          const resp = await fetch(request);
          if (resp.ok) {
            cache.put(request, resp.clone());
          }
          return resp;
        } catch {
          const cached = await cache.match(request);
          return cached || new Response(JSON.stringify({ offline: true, error: 'Network unavailable' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      })
    );
    return;
  }

  // Network-first for HTML navigations so fresh deploys never serve stale asset hashes
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          if (resp && resp.status === 200) {
            const copy = resp.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(request, copy));
          }
          return resp;
        })
        .catch(() => caches.match(request).then((c) => c || caches.match('/index.html')))
    );
    return;
  }

  // Stale-while-revalidate for static assets
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((resp) => {
          if (resp && resp.status === 200 && request.url.startsWith(self.location.origin)) {
            const copy = resp.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(request, copy));
          }
          return resp;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

// Listen for pre-cache requests from Offline module
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CACHE_TILES' && Array.isArray(event.data.urls)) {
    const urls = event.data.urls;
    event.waitUntil(
      caches.open(TILE_CACHE).then(async (cache) => {
        let done = 0;
        for (const u of urls) {
          try {
            const existing = await cache.match(u);
            if (!existing) {
              const r = await fetch(u, { mode: 'cors' });
              if (r.ok) await cache.put(u, r);
            }
          } catch {
            // Skip unreachable tile gracefully
          }
          done++;
          if (event.source && (done % 5 === 0 || done === urls.length)) {
            event.source.postMessage({ type: 'CACHE_PROGRESS', done, total: urls.length });
          }
        }
      })
    );
  }
});
