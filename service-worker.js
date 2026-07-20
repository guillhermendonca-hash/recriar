// Service worker: cache-first para o app funcionar offline.
// Ao publicar uma nova versão, incremente CACHE para forçar a atualização.

const CACHE = 'recriar-v9';
const ARQUIVOS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/ui.js',
  './js/alunos.js',
  './js/professores.js',
  './js/turmas.js',
  './js/agenda.js',
  './js/matriculas.js',
  './js/financeiro.js',
  './js/recibo.js',
  './js/dashboard.js',
  './js/mais.js',
  './js/backup.js',
  './js/presenca.js',
  './js/relatorio.js',
  './icons/logo.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) =>
      hit || fetch(e.request).then((resp) => {
        const copia = resp.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copia));
        return resp;
      }),
    ),
  );
});
