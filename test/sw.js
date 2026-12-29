/* Service worker — COPIE DE TEST de Fléchettes PDC (ne supprime que ses propres caches « pdc-test-… »)
   Service worker — Fléchettes PDC
   Stratégie : on sert immédiatement ce qui est en cache (démarrage instantané, même sans réseau),
   et on met à jour le cache en arrière-plan. Une nouvelle version s'affiche donc au lancement suivant.
   Pour forcer un nettoyage complet après une grosse modification, augmentez le numéro dans version.js. */
importScripts('version.js');
const CACHE_VERSION = 'pdc-test-V' + self.PDC_VERSION;

// Modèle entraîné (7 Mo) : gardé d'une version à l'autre. Un nouveau modèle porte un nouveau nom de fichier.
const CACHE_MODELE = 'pdc-modele-test-1';
// Les annonces de Julie (voix/, lues par voix.js) suivent la même règle, dans le même cache.

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './config.js',
  './version.js',
  './graphiques.js',
  './voix.js',
  './vision.js',
  './modele.js',
  './modele-calcul.js',
  './camera.js',
  './enligne.js',
  './deux.js',
  './qrcode.min.js',
  './salon.js',
  './menu3d.js',
  './retour.js',
  './choix.js',
  './choix.css',
  './ouverture.js',
  './icons/phenix-512.jpg',
  './icons/phenix-feu.webp',
  './relief3d.css',
  './peerjs.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-48.png',
  './fonts/outfit-latin-wght-normal.woff2',
  './fonts/dm-sans-latin-wght-normal.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => Promise.all(PRECACHE.map((u) =>
        fetch(new Request(u, { cache: 'reload' })).then((r) => { if (r && r.ok) return cache.put(u, r); }).catch(() => {})
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf('pdc-test-') === 0 && k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.cache === 'no-store') return;   // la page demande le numéro publié : jamais la copie du téléphone
  if (url.pathname.includes('/test/modele/') || url.pathname.includes('/test/voix/')) {
    event.respondWith(caches.open(CACHE_MODELE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }));
    return;
  }

  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);

      if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) {
        const fresh = await network;                   // pages : réseau d'abord (nouvelle version immédiate), cache si hors connexion
        if (fresh) return fresh;
      }
      if (cached) return cached;                       // le reste : cache d'abord, mise à jour en arrière-plan
      const res = await network;
      if (res) return res;
      if (req.mode === 'navigate') return cache.match('./index.html');  // hors connexion : on ouvre l'appli
      return new Response('', { status: 504, statusText: 'Hors connexion' });
    })
  );
});

// ---------- Notifications des salons (salon.js). Rien ne s'affiche si le joueur ne les a pas acceptées. ----------
const NOTIF = 'pdctest-notif';
let suite = Promise.resolve(false);
const lireEtat = (c, k) => c.match(k).then((r) => (r ? r.json() : null)).catch(() => null);
const court = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

// Lit les salons choisis et affiche ce qui est nouveau : une seule notification par salon, mise à jour, qui ne sonne pas à chaque message.
async function verifier() {
  const c = await caches.open(NOTIF), e = await lireEtat(c, './etat'), dit = (await lireEtat(c, './dit')) || {};
  if (!e || !e.salons || !e.salons.length || self.Notification.permission !== 'granted') return false;
  let fait = false;
  for (const s of e.salons) {
    const u = e.db + '/salon/' + s.k + '/', get = (p) => fetch(u + p, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [m, p, d] = await Promise.all([get('messages.json?orderBy=%22%24key%22&limitToLast=20'), get('membres.json'), get('defis/' + e.id + '.json')]);
    const now = Date.now(), v = dit[s.k] || (dit[s.k] = { t: 0, son: 0, w: {} }), non = (i) => i === e.id || e.no.indexOf(i) >= 0, url = './index.html#salon=' + (s.c ? 'commun' : s.k);
    const show = (titre, body, tag, sonne, defi) => { fait = true; return self.registration.showNotification(titre, { body, tag, renotify: sonne, silent: !sonne, icon: 'icons/test-cible-192.png', data: { k: s.k, url, defi: !!defi } }); };
    const M = Object.values(m || {}).filter((q) => q && !non(q.i) && q.t > s.vu && now - q.t < 24 * 3600000).sort((a, b) => a.t - b.t), z = M[M.length - 1];
    if (z && z.t > v.t) {
      const sonne = now - v.son > (s.c ? 300000 : 30000); v.t = z.t; if (sonne) v.son = now;
      await show(s.n, (M.length > 1 ? M.length + (M.length >= 20 ? ' messages ou plus' : ' nouveaux messages') + '. ' : '') + court(z.n, 14) + ' : ' + court(z.x, 200), 'msg-' + s.k, sonne);
    }
    const W = Object.keys(p || {}).filter((k) => p[k] && p[k].w === true && !non(k) && now - p[k].t < 180000 && !(now - (v.w[k] || 0) < 1800000));
    if (W.length) {
      W.forEach((k) => { v.w[k] = now; });
      Object.keys(v.w).forEach((k) => { if (now - v.w[k] > 1800000) delete v.w[k]; });
      await show(s.n, W.slice(0, 3).map((k) => court(p[k].n, 14)).join(', ') + (W.length > 1 ? ' veulent jouer' : ' veut jouer'), 'jeu-' + s.k, true);
    }
    if (d && d.r !== true && !non(d.d) && now - d.t < 600000 && v.d !== d.k) { v.d = d.k; await show('Défi reçu', court(d.n, 14) + ' vous propose une partie en ligne', 'defi', true, true); }
  }
  await c.put('./dit', new Response(JSON.stringify(dit)));
  return fait;
}
const verif = () => (suite = suite.then(verifier, verifier).catch(() => false));

self.addEventListener('message', (event) => { if (event.data && event.data.pdc === 'verif') event.waitUntil(verif()); });
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const w = await self.clients.matchAll({ type: 'window' });
    if (w.some((x) => x.visibilityState === 'visible')) return;   // application sous les yeux
    if (await verif()) return;
    if (!(await self.registration.getNotifications()).length) await self.registration.showNotification('Salon', { body: 'Du nouveau dans un salon.', tag: 'salon', silent: true, icon: 'icons/test-cible-192.png', data: { url: './index.html#salon=commun' } });
  })());
});
self.addEventListener('notificationclick', (event) => {
  const d = event.notification.data || {}; event.notification.close();
  event.waitUntil((async () => {
    const w = (await self.clients.matchAll({ type: 'window' })).filter((x) => x.url.startsWith(self.registration.scope));
    if (w.length) { try { await w[0].focus(); } catch (e) {} w[0].postMessage({ pdc: 'salon', k: d.k, defi: d.defi }); return; }
    await self.clients.openWindow(d.url || './index.html');
  })());
});
