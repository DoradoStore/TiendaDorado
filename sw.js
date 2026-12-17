const CACHE_NAME = 'dorado-store-v1';
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './manifest.json',
  './tienda.json',
  './banners.json',
  './vendedores.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
