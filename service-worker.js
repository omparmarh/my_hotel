// service-worker.js — Complete PWA Service Worker

const CACHE_NAME    = 'my-hotel-v2';
const OFFLINE_URL   = '/offline.html';
const STATIC_ASSETS = ['/', '/index.html', '/manifest.json', '/css/print.css',
  '/js/app.js', '/js/supabase.js', '/js/auth.js', '/js/owner.js',
  '/js/waiter.js', '/js/cook.js', '/js/realtime.js', '/js/print.js', '/js/pwa.js'];

// ─── Install ──────────────────────────────────────────────────────────────────
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

// ─── Activate ─────────────────────────────────────────────────────────────────
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// ─── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Network-first for Supabase API calls
  if (url.hostname.includes('supabase.co') || url.hostname.includes('esm.sh')) {
    e.respondWith(networkFirst(e.request));
    return;
  }
  // Cache-first for static assets
  e.respondWith(cacheFirst(e.request));
});

async function networkFirst(request) {
  try {
    const res = await fetch(request);
    return res;
  } catch {
    return new Response(JSON.stringify({ error: 'Offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const res  = await fetch(request);
    const cache= await caches.open(CACHE_NAME);
    if (request.method === 'GET') cache.put(request, res.clone());
    return res;
  } catch {
    // Offline fallback for navigation
    if (request.mode === 'navigate') {
      return caches.match('/index.html') || new Response('<h1>Offline</h1><p>You are offline. Please reconnect to continue.</p>', { headers: { 'Content-Type': 'text/html' } });
    }
    return new Response('Offline', { status: 503 });
  }
}

// ─── Push Notifications ───────────────────────────────────────────────────────
self.addEventListener('push', (e) => {
  let data = { title: 'My-Hotel', body: 'You have a new notification.' };
  try { data = e.data?.json() || data; } catch {}

  e.waitUntil(
    self.registration.showNotification(data.title || 'My-Hotel', {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag || 'my-hotel',
      requireInteraction: data.requireInteraction || false,
      actions: [
        { action: 'view', title: 'View Order' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
      data: data,
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  if (e.action === 'dismiss') return;
  e.waitUntil(clients.openWindow('/'));
});
