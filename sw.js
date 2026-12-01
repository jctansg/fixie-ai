// Service worker for Fixie AI.
// Goal: after the first online visit, the page shell and CDN assets needed
// to run the app are in the Cache API, so the UI keeps working offline.
// Note: AI requests always need a reachable endpoint — they are same- or
// cross-origin POSTs to the user-configured URL and are NEVER cached, so no
// prompts, photos or API keys are ever written to the Cache API.

const CACHE = 'fixie-ai-v1';

// Origins we treat as immutable CDN assets (versioned URLs, safe to cache
// aggressively). Covers Google Fonts — the only external dependency the
// app has; everything else is same-origin or user-configured.
const CDN_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

// On install, take over immediately; on activate, drop caches from older
// versions of this worker so storage doesn't grow forever.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  // Only cache GET requests — POST/PUT etc. can't be replayed safely. This
  // also excludes every chat-completions and /models call (all POST/GET to
  // the user's endpoint are left alone unless they're plain same-origin GETs).
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (CDN_HOSTS.includes(url.hostname)) {
    // CDN files: cache-first. These are versioned, immutable URLs, so a
    // cached copy is always correct — and it's what makes offline work.
    event.respondWith(
      caches.match(request).then(hit => {
        if (hit) return hit;
        return fetch(request).then(res => {
          // Only store successful responses (avoid caching error pages).
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(request, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  if (url.origin === location.origin) {
    // Same-origin files (the HTML pages, CSS, JS, manifest, icons):
    // network-first so users get fresh code, with the cache as an offline
    // fallback.
    event.respondWith(
      fetch(request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return res;
      }).catch(() => caches.match(request).then(hit => hit || Response.error()))
    );
  }
});
