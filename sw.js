const cacheName = 'word-check-shell-9';
const shell = ['./','./index.html','./style.css?v=7','./app.mjs?v=8','./store.mjs','./speech.mjs?v=6','./core.mjs','./exam.mjs','./exam-transfer.mjs','./demo-data.mjs','./manifest.webmanifest','./audio/decide.ogg','./audio/decision.ogg','./audio/careful.ogg'];
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(key => key.startsWith('word-check-shell-') && key !== cacheName).map(key => caches.delete(key))))));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !shell.some(path => new URL(path,self.location).href === event.request.url)) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(cacheName).then(cache => cache.put(event.request,copy)));
    }
    return response;
  }).catch(() => caches.match(event.request)));
});



