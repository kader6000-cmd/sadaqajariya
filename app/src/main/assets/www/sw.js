const CACHE_NAME = 'sadaqa-jariya-v40';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './css/themes.css',
  './js/app.js',
  './js/data/surahs.js',
  './js/data/azkar.js',
  './js/data/asma.js',
  './js/data/asma_positions.js',
  './js/data/fatwas.js',
  './js/data/audio.js',
  './js/data/hadith.js',
  './js/data/books.js',
  './js/data/stories.js',
  './js/modules/cache.js',
  './js/modules/quran.js',
  './js/modules/khatma.js',
  './js/modules/bookreader.js',
  './js/modules/tasbih.js',
  './js/modules/prayer.js',
  './js/modules/radio.js',
  './js/modules/fatwas.js',
  './js/modules/hadith.js',
  './js/modules/books.js',
  './js/modules/zakat.js',
  './js/modules/sharecard.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png'
];

const OPTIONAL_ASSETS = [
  './assets/audio/adhan-rifaat.mp3',
  './assets/audio/adhan-makkah.mp3',
  './assets/audio/adhan-madinah.mp3'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS);
      // الأذان اختياري على الويب حتى لا يفشل تثبيت SW إن لم تتوفر الملفات
      await Promise.allSettled(OPTIONAL_ASSETS.map((url) => cache.add(url)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isHadithEdition = url.hostname === 'cdn.jsdelivr.net' &&
    url.pathname.includes('/hadith-api@1/editions/ara-');
  if (url.hostname === 'api.alquran.cloud' || url.hostname === 'api.aladhan.com' || isHadithEdition) {
    e.respondWith(
      caches.match(e.request).then((cached) => {
        if (cached) return cached;
        return fetch(e.request).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy));
          }
          return res;
        });
      })
    );
    return;
  }
  if (url.origin !== location.origin) return;
  const isAppCode = e.request.mode === 'navigate' ||
    /\.(html|css|js)$/.test(url.pathname);
  if (isAppCode) {
    e.respondWith(
      fetch(e.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy));
        }
        return res;
      }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
