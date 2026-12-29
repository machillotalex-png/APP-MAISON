// Fonctionnement sans reseau : on prend toujours la version en ligne quand elle repond,
// et la derniere copie gardee sur le telephone sinon. Google (connexion, Drive) n'est jamais garde.
const CACHE = 'machillot-v2';
const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const FILES = ['./', './index.html', './recipes.js', './recipes2.js', './manifest.json',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => Promise.all([
    ...FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {})),
    fetch(LIB, { mode: 'no-cors' }).then((r) => c.put(LIB, r)).catch(() => {}),
  ])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('machillot-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || (url.origin !== self.location.origin && req.url !== LIB)) return;
  const network = fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}));
    }
    return res;
  });
  const cached = () => caches.match(req, { ignoreSearch: true });
  // Reseau faible (au fond d'un magasin) : au bout de 4 secondes on affiche la copie gardee.
  const slow = new Promise((resolve) => setTimeout(() => cached().then((r) => r && resolve(r)), 4000));
  event.waitUntil(network.catch(() => {}));
  event.respondWith(Promise.race([network, slow]).catch(() => cached().then((r) => r || Response.error())));
});
