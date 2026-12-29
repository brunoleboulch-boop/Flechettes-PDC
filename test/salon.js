/* SALONS (copie de test) — qui est en ligne, qui veut jouer, défis et petit tchat.
   - Salon commun : ouvert à tous ceux qui ont l'application, sans code. On donne son nom et on entre.
   - Salons privés : l'application fabrique une clé impossible à deviner ; on y entre par le lien d'invitation, sans rien taper.
   Utilise la base Firebase du club, mais uniquement la branche « salon » : ni les records, ni les joueurs, ni les tournois n'y sont lus ou modifiés.
   Voir GUIDE-SALON.txt. */
(function () {
  'use strict';
  var COMMON = 'pornic-r47p-85d5-v3kh', PRIVATE = /^prive-[a-z0-9]{20}$/;   // clé du salon commun : publique, comme le salon
  var K_CLUB = 'pdc_salon_club', K_IN = 'pdc_salon_entre', K_ROOMS = 'pdc_salon_prives', K_HIDE = 'pdc_salon_masques', K_ID = 'pdc_salon_id', K_SEEN = 'pdc_salon_vu', BEAT = 30000, ALIVE = 75000, INVITE = 10 * 60000, WANT = 30 * 60000, WEEK = 7 * 24 * 3600000;
  var DB = String((window.PDC_ENLIGNE || {}).salonURL || '').replace(/\/+$/, '');
  var club = '', id = '', src = null, data = {}, off = 0, state = 'off', beatT = null, retryT = null, want = 0, sent = null, joined = null, asked = '', wanted = {}, first = true, ov = null, pop = null, draft = '', inside = false, making = false, alive = 0;
  var PUSH = String((window.PDC_ENLIGNE || {}).pushURL || ''), K_BELL = 'pdc_salon_alertes', known = 0, lastToast = 0;

  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lset(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML.replace(/"/g, '&quot;'); }
  function toast(t) { try { window.PDCToast(t); } catch (e) {} }
  function rnd(n) { var a = new Uint8Array(n), o = '', c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; crypto.getRandomValues(a); for (var i = 0; i < n; i++) o += c[a[i] % c.length]; return o; }
  function list(k) { try { var a = JSON.parse(ls(k)); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function rooms() { return list(K_ROOMS).filter(function (q) { return q && PRIVATE.test(q.k); }).map(function (q) { return { k: q.k, n: txt(q.n, 24) || 'Salon privé' }; }).slice(0, 12); }
  function room() { return rooms().filter(function (q) { return q.k === club; })[0] || null; }   // null : salon commun
  function hidden() { return list(K_HIDE); }
  function txt(s, n) { return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : ''; }
  function now() { return Date.now() + off; }
  function url(p) { return DB + '/salon/' + club + (p ? '/' + p : '') + '.json'; }
  function call(m, p, body, keep) {
    return fetch(url(p), { method: m, body: body === undefined ? undefined : JSON.stringify(body), keepalive: !!keep }).then(function (r) {
      if (r.ok) return r.json();
      var e = new Error('http'); e.code = r.status; throw e;
    });
  }
  function me() { return window.PDCOnline.name(); }

  // ---------- Notifications : seulement si le joueur les a acceptées, salon par salon ----------
  // Le service worker (sw.js) lit les nouveautés et les affiche. Sans pushURL, il n'est réveillé que par cette page, qu'Android met en pause
  // environ une minute après qu'on l'a quittée. Avec pushURL (notifications/Code.gs), il est réveillé même application fermée.
  function bells() { return list(K_BELL).filter(function (k) { return k === COMMON || PRIVATE.test(k); }); }
  function bell() { return canNotify() && Notification.permission === 'granted' && bells().indexOf(club) >= 0; }
  function canNotify() { return 'Notification' in window && 'serviceWorker' in navigator && !!window.caches; }
  function share() {   // ce que le service worker doit savoir
    if (!canNotify()) return Promise.resolve();
    var names = {}; rooms().forEach(function (q) { names[q.k] = q.n; });
    var o = { db: DB, id: id, no: hidden(), salons: Notification.permission === 'granted' ? bells().map(function (k) { return { k: k, n: k === COMMON ? 'Salon commun' : names[k] || 'Salon privé', c: k === COMMON, vu: +ls(K_SEEN + k) || 0 }; }) : [] };
    return caches.open('pdctest-notif').then(function (c) { return c.put('./etat', new Response(JSON.stringify(o))); }).catch(function () {});
  }
  function ask4(b) { return fetch(PUSH, { method: 'POST', body: JSON.stringify(b) }).then(function (r) { return r.json(); }); }
  function subscribe() {   // abonnement aux réveils application fermée
    if (!PUSH || !canNotify() || !window.PushManager) return Promise.resolve();
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) {
        if (!bells().length || Notification.permission !== 'granted') { if (!s) return; return ask4({ a: 'couper', id: id, adresse: s.endpoint }).catch(function () {}).then(function () { return s.unsubscribe(); }); }
        return (s ? Promise.resolve(s) : fetch(PUSH).then(function (r) { return r.json(); }).then(function (r) {
          var t = atob(String(r.cle).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) a[i] = t.charCodeAt(i);
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: a });
        })).then(function (q) { return ask4({ a: 'abonner', id: id, adresse: q.endpoint, salons: bells() }); }).then(function (r) { if (!r || !r.ok) throw new Error('refus'); });
      });
    });
  }
  function signal(type) { if (PUSH) ask4({ a: 'signal', id: id, salon: club, type: type }).catch(function () {}); }
  function setBells(a) { lset(K_BELL, a.length ? JSON.stringify(a) : ''); return share().then(subscribe); }
  function toggleBell() {
    if (bell()) { setBells(bells().filter(function (k) { return k !== club; })).catch(function () {}); toast('Notifications coupées pour ce salon'); draw(true); return; }
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { draw(true); return; }
      var k = club; setBells([k].concat(bells().filter(function (q) { return q !== k; }))).then(function () { toast('Notifications activées'); }, function () { toast('Activées, mais seulement juste après avoir quitté l\'application'); });
      draw(true);
    });
  }
  function bellHtml() {
    if (!canNotify()) return '';
    if (Notification.permission === 'denied') return '<div class="pg-hint" style="margin-top:10px"><i class="ic ic-belloff"></i> Les notifications sont bloquées sur ce téléphone. Pour les permettre : paramètres d\'Android, Applications, puis cette application ou Chrome, Notifications.</div>';
    var on = bell();
    return '<button type="button" class="tool-btn pg-add" style="margin-top:10px" data-a="bell" aria-pressed="' + on + '">' + (on ? '<i class="ic ic-bell"></i> Notifications activées · toucher pour couper' : '<i class="ic ic-belloff"></i> M\'avertir des nouveaux messages') + '</button><div class="pg-hint" style="margin-top:6px">' +
      (PUSH ? 'Messages, défis et joueurs qui veulent jouer dans ce salon, même application fermée.' : 'Messages, défis et joueurs qui veulent jouer dans ce salon, pendant environ une minute après avoir quitté l\'application. Application fermée : pas encore possible.') + '</div>';
  }
  function news() {   // une nouveauté est arrivée par la liaison directe
    var M = msgs().filter(function (q) { return q.t > known && q.i !== id; }); if (M.length) known = M[M.length - 1].t;
    if (document.hidden) { if (bell() && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ pdc: 'verif' }); return; }
    if (M.length && !shown() && !document.body.classList.contains('live-match') && !document.body.classList.contains('cam-on') && Date.now() - lastToast > 15000) { lastToast = Date.now(); var q = M[M.length - 1]; toast(q.n + ' : ' + q.x.slice(0, 60)); }
  }

  // ---------- Liaison ----------
  function start() {
    if (!inside || !club || !DB || !me() || document.hidden && !bell() || src || state === 'open') return;
    clearTimeout(retryT); state = 'open'; draw();
    beat().then(function () {
      if (state !== 'open') return;
      first = true;
      var s = src = new EventSource(url(''));
      s.addEventListener('put', function (e) { if (s === src) apply(e, false); });
      s.addEventListener('patch', function (e) { if (s === src) apply(e, true); });
      s.addEventListener('keep-alive', function () { alive = Date.now(); });
      s.addEventListener('cancel', function () { if (s === src) stop('refus'); });
      s.onerror = function () { if (s === src && s.readyState === 2) { stop('reseau'); retry(); } };
      clearInterval(beatT); beatT = setInterval(function () { beat().catch(function (e) { if (e.code === 401 || e.code === 403) stop('refus'); }); check(); }, BEAT);
      state = 'on'; draw();
    }).catch(function (e) {
      if (state !== 'open') return;
      if (e.code === 401 || e.code === 403) stop('refus'); else { stop('reseau'); retry(); }
    });
  }
  function retry() { clearTimeout(retryT); retryT = setTimeout(start, 8000); }
  function stop(why) { var s = src; src = null; if (s) s.close(); clearInterval(beatT); clearTimeout(retryT); state = why || 'off'; data = {}; closePop(); draw(); note(); }
  function beat() {
    var busy = window.PDCOnline.status() === 'match';
    if (want && (busy || Date.now() - want > WANT)) want = 0;
    return call('PUT', 'membres/' + id, { n: me(), t: { '.sv': 'timestamp' }, w: !!want, e: busy ? 'partie' : 'libre' }).then(function (r) { if (r && r.t) off = r.t - Date.now(); });
  }
  function bye() { if (inside && club && id && (state === 'on' || state === 'open')) call('DELETE', 'membres/' + id, undefined, true).catch(function () {}); }
  function apply(e, patch) {
    var m; try { m = JSON.parse(e.data); } catch (er) { return; }
    alive = Date.now();
    var path = String(m.path || '/').split('/').filter(Boolean);
    if (patch) Object.keys(m.data || {}).forEach(function (k) { put(path.concat(k.split('/')), m.data[k]); }); else put(path, m.data);
    if (first) { first = false; wanted = {}; tidy(); people().forEach(function (p) { wanted[p.id] = p.w; }); known = now(); }
    news(); check(); draw(); note();
  }
  function put(path, v) {
    if (!path.length) { data = v && typeof v === 'object' ? v : {}; return; }
    var o = data, i;
    for (i = 0; i < path.length - 1; i++) { if (!o[path[i]] || typeof o[path[i]] !== 'object') { if (v == null) return; o[path[i]] = {}; } o = o[path[i]]; }
    if (v == null) delete o[path[i]]; else o[path[i]] = v;
  }
  function people() {
    var m = data.membres || {}, no = hidden();
    return Object.keys(m).filter(function (k) { return no.indexOf(k) < 0 && m[k] && now() - m[k].t < ALIVE; }).map(function (k) { return { id: k, n: txt(m[k].n, 14) || '?', w: m[k].w === true, busy: m[k].e === 'partie', me: k === id }; })
      .sort(function (a, b) { return (b.w - a.w) || (a.busy - b.busy) || a.n.localeCompare(b.n); });
  }
  function msgs() {
    var m = data.messages || {}, no = hidden();
    return Object.keys(m).map(function (k) { return { k: k, n: txt(m[k] && m[k].n, 14), x: txt(m[k] && m[k].x, 200), t: +(m[k] && m[k].t) || 0, i: m[k] && m[k].i }; }).filter(function (q) { return q.x && no.indexOf(q.i) < 0 && now() - q.t < WEEK; }).sort(function (a, b) { return a.t - b.t; }).slice(-60);
  }
  function tidy() {   // les messages de plus de sept jours et les défis oubliés sont effacés par le premier téléphone qui passe
    var m = data.messages || {}, d = data.defis || {}, p = data.membres || {};
    Object.keys(m).filter(function (k) { return m[k] && now() - m[k].t > WEEK + 60000; }).slice(0, 30).forEach(function (k) { call('DELETE', 'messages/' + k).catch(function () {}); });
    Object.keys(d).filter(function (k) { return d[k] && now() - d[k].t > WEEK; }).slice(0, 30).forEach(function (k) { call('DELETE', 'defis/' + k).catch(function () {}); });
    Object.keys(p).filter(function (k) { return p[k] && now() - p[k].t > WEEK; }).slice(0, 30).forEach(function (k) { call('DELETE', 'membres/' + k).catch(function () {}); });
  }

  // ---------- Défis ----------
  function check() {
    var st = window.PDCOnline.status(), d = (data.defis || {})[id], idle = !st && !document.body.classList.contains('live-match') && !document.body.classList.contains('cam-on');
    if (sent) {
      var q = (data.defis || {})[sent.to];
      if (q && q.k === sent.k) sent.seen = true;
      else if (!q && sent.seen && st === 'wait') { sent.seen = false; window.PDCOnline.accepted(); }   // l'adversaire efface le défi en l'acceptant
      if (st !== 'wait') { if (q && q.k === sent.k) call('DELETE', 'defis/' + sent.to).catch(function () {}); sent = null; }
      else if (q && q.k === sent.k && q.r === true) { var n = sent.n; call('DELETE', 'defis/' + sent.to).catch(function () {}); sent = null; window.PDCOnline.leave(); open(); toast(n + ' ne peut pas jouer maintenant'); }
    }
    // Relancé par la même personne pendant qu'on cherche encore sa partie précédente : on suit le nouveau défi.
    if (joined && st !== 'wait') joined = null;
    if (joined && d && d.d === joined.d && d.k !== joined.k && d.r !== true && /^[A-Z0-9]{6}$/.test(d.c) && /^[A-Z0-9]{16}$/.test(d.k)) { joined = null; asked = d.k; window.PDCOnline.leave(); accept(d); return; }
    if (d && hidden().indexOf(d.d) < 0 && d.r !== true && now() - d.t < INVITE && /^[A-Z0-9]{6}$/.test(d.c) && /^[A-Z0-9]{16}$/.test(d.k) && idle) { if (asked !== d.k) ask(d); }
    else closePop();
    people().forEach(function (p) { if (p.w && !wanted[p.id] && !p.me && idle && state === 'on') toast(p.n + ' veut jouer'); wanted[p.id] = p.w; });
  }
  function challenge(p) {
    if (window.PDCOnline.status()) { toast('Vous avez déjà une partie en ligne ouverte'); return; }
    window.PDCOnline.sure(function () { launch(p); });
  }
  function launch(p) {
    var k = rnd(16), c = window.PDCOnline.host(k, p.n); if (!c) return;
    want = 0; hide(); sent = { to: p.id, k: k, n: p.n };
    call('PUT', 'defis/' + p.id, { d: id, n: me(), c: c, k: k, g: window.PDCOnline.game(), t: { '.sv': 'timestamp' } }).catch(function () { sent = null; toast('Le défi n\'est pas parti. Envoyez plutôt l\'invitation.'); });
    beat().catch(function () {});
  }
  function accept(d) { window.PDCOnline.sure(function () { joinIt(d); }); }
  function joinIt(d) {
    hide(); want = 0; if (!window.PDCOnline.join(d.c, d.k, txt(d.n, 14))) return;
    joined = { d: d.d, k: d.k };
    var q = (data.defis || {})[id]; if (q && q.k === d.k) { delete data.defis[id]; call('DELETE', 'defis/' + id).catch(function () {}); }
    beat().catch(function () {});
  }
  function ask(d) {
    closePop(); asked = d.k;
    pop = document.createElement('div'); pop.className = 'sl-pop'; pop.setAttribute('role', 'alertdialog'); pop.setAttribute('aria-label', 'Défi reçu');
    pop.innerHTML = '<div class="ol-stat ask"><b>' + esc(txt(d.n, 14)) + '</b> vous propose une partie en ligne' + ([301, 501, 701].indexOf(d.g) < 0 ? '' : ' (' + d.g + ')') + '. Votre caméra lui montrera votre cible.<div class="ol-two"><button type="button" class="tool-btn primary" data-p="1">Jouer</button><button type="button" class="tool-btn" data-p="0">Pas maintenant</button></div></div>';
    pop.addEventListener('click', function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return;
      var yes = b.dataset.p === '1'; pop.remove(); pop = null;
      if (yes) accept(d);
      else call('PATCH', 'defis/' + id, { r: true }).catch(function () {});
    });
    document.body.appendChild(pop);
    try { if (navigator.vibrate) navigator.vibrate([80, 60, 80]); } catch (e) {}
  }
  function closePop() { if (pop) { pop.remove(); pop = null; asked = ''; } }

  // ---------- Écran ----------
  function open() {
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'ol-ov'; ov.id = 'sl-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Salon');
      document.body.appendChild(ov); ov.addEventListener('click', onClick);
      ov.addEventListener('input', function (e) { if (e.target.id === 'sl-msg') draft = e.target.value; });
      ov.addEventListener('keydown', function (e) { if (e.key === 'Enter') { if (e.target.id === 'sl-msg') say(); else if (e.target.id === 'sl-name') enter(); else if (e.target.id === 'sl-new') create(); } });
    }
    ov.classList.add('show'); start(); draw(true); note();
  }
  var NOT_YET = 'Les salons privés ne sont pas encore activés : il reste à publier les règles dans Firebase. Le salon commun, lui, marche déjà.';
  function shown() { return !!ov && ov.classList.contains('show'); }
  function hide() { if (ov) ov.classList.remove('show'); }
  function hour(t) { var d = new Date(t), h = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); return new Date().toDateString() === d.toDateString() ? h : ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + h; }
  function draw(full) {
    if (!shown()) return;
    var inRoom = !!(inside && me()), pr = room(), mark = inRoom + club;
    if (full || !ov.firstChild || ov.dataset.room !== mark) {
      ov.dataset.room = mark;
      var h = '<div class="ol-in"><button type="button" class="tool-btn ol-close" data-a="close">✕ Fermer</button><div class="pg-eyebrow">' + (pr ? 'Salon privé' : 'Ouvert à tous') + '</div><h2 class="pg-title">' + (pr ? esc(pr.n) : 'Salon commun') + '</h2>';
      if (!inRoom) h += '<div class="pg-hint">' + (pr ? 'Vous êtes invité dans ce salon.' : 'Voyez qui est en ligne et lancez une partie à distance.') + ' Aucun code à taper : indiquez votre nom et entrez.</div>' +
        '<div class="pg-label">Votre nom</div><input class="text-field" id="sl-name" maxlength="14" autocomplete="off" placeholder="Prénom ou pseudo" aria-label="Votre nom" value="' + esc(me()) + '"><button type="button" class="pg-go" data-a="enter">Entrer</button>' +
        (pr ? '' : '<div class="pg-hint" style="margin-top:12px">Votre nom et vos messages sont visibles par toute personne qui a l\'application.</div>');
      else h += '<div class="sl-tabs">' + [{ k: COMMON, n: 'Salon commun' }].concat(rooms()).map(function (q) { return '<button type="button" class="pick-chip' + (q.k === club ? ' on' : '') + '" data-r="' + q.k + '" aria-pressed="' + (q.k === club) + '">' + (q.k === COMMON ? '' : '<i class="ic ic-lock"></i> ') + esc(q.n) + '</button>'; }).join('') + '<button type="button" class="pick-chip" data-a="new">+ Créer un salon privé</button></div>' +
        (making === 'refus' ? '<div class="ol-stat err" role="alert">' + NOT_YET + '</div>' : making ? '<div class="ol-stat"><div class="pg-label" style="margin-top:0">Nom du salon privé</div><div class="ol-join"><input class="text-field sl-in" id="sl-new" maxlength="24" autocomplete="off" aria-label="Nom du salon privé" value="' + esc('Salon de ' + me()) + '"><button type="button" class="tool-btn primary" data-a="create">Créer</button></div><div class="pg-hint" style="margin:8px 0 0">Seules les personnes à qui vous envoyez le lien pourront entrer.</div></div>' : '') +
        '<div class="ol-stat" id="sl-stat" role="status" hidden></div>' +
        (pr ? '<div class="ol-two" style="margin:0 0 10px"><button type="button" class="tool-btn primary" data-a="invite">Inviter par un lien</button><button type="button" class="tool-btn" data-a="copylink">Copier le lien</button></div>' : '') +
        '<button type="button" class="pg-go" style="margin-top:0" data-a="want" id="sl-want"></button><div class="pg-label">En ligne</div><div class="pg-hint">Touchez « Défier » : l\'autre reçoit la demande et, s\'il accepte, la partie démarre toute seule.</div><div id="sl-people"></div>' +
        '<div class="pg-label">Tchat</div><div class="sl-msgs" id="sl-msgs" aria-live="polite"></div><div class="ol-join"><input class="text-field sl-in" id="sl-msg" maxlength="200" autocomplete="off" placeholder="Votre message" aria-label="Votre message"><button type="button" class="tool-btn primary" data-a="say">Envoyer</button></div>' +
        '<div class="pg-hint" style="margin-top:8px">' + (pr ? 'Les messages sont lus par ceux qui ont le lien du salon' : 'Salon ouvert à toute personne qui a l\'application : n\'y écrivez rien de personnel. Les messages sont publics') + ' et s\'effacent après sept jours. On ne voit que les joueurs qui ont l\'application ouverte, dans ce salon.</div>' +
        bellHtml() +
        '<div class="ol-two">' + (pr ? '<button type="button" class="tool-btn" data-a="forget">Retirer ce salon</button>' : '<button type="button" class="tool-btn" data-a="invite">Inviter un joueur</button>') + '<button type="button" class="tool-btn" data-a="quit">Me déconnecter</button></div>' +
        (hidden().length ? '<button type="button" class="tool-btn pg-add" style="margin-top:8px" data-a="unhide">Réafficher les joueurs masqués (' + hidden().length + ')</button>' : '');
      ov.innerHTML = h + '</div>'; var i = document.getElementById('sl-msg'); if (i) i.value = draft;
    }
    if (!inRoom) return;
    var s = document.getElementById('sl-stat'), t = { open: 'Connexion au salon…', reseau: 'Pas de liaison avec le salon. Nouvel essai…', refus: pr ? NOT_YET : 'Le salon commun est fermé pour le moment.' }[state] || '';
    if (!DB) t = 'Le salon n\'est pas configuré.';
    s.hidden = !t; s.textContent = t; s.className = 'ol-stat' + (state === 'refus' || state === 'reseau' ? ' err' : '');
    var w = document.getElementById('sl-want'); w.textContent = want ? '✓ Vous cherchez un adversaire' : 'Je veux jouer'; w.disabled = state !== 'on'; w.setAttribute('aria-pressed', want ? 'true' : 'false');
    var P = people(); if (!P.some(function (p) { return !p.me; }) && state === 'on') P.push({ none: true });
    document.getElementById('sl-people').innerHTML = P.map(function (p) {
      if (p.none) return '<div class="pg-hint">Personne d\'autre pour l\'instant.</div>';
      return '<div class="sl-p' + (p.w ? ' want' : '') + '"><div><b>' + esc(p.n) + (p.me ? ' (vous)' : '') + '</b><span>' + (p.busy ? 'En partie' : (p.w ? 'Veut jouer' : 'En ligne')) + '</span></div>' + (p.me || p.busy ? '' : '<button type="button" class="tool-btn' + (p.w ? ' primary' : '') + '" data-c="' + esc(p.id) + '">Défier</button>') + (p.me ? '' : '<button type="button" class="sl-hide" data-h="' + esc(p.id) + '" aria-label="Masquer ' + esc(p.n) + '">✕</button>') + '</div>';
    }).join('');
    var box = document.getElementById('sl-msgs'), M = msgs(), end = box.scrollTop + box.clientHeight > box.scrollHeight - 30, last = M.length ? M[M.length - 1].k : '';
    box.innerHTML = M.length ? M.map(function (q) { return '<div class="sl-m' + (q.i === id ? ' me' : '') + '"><small>' + esc(q.n) + ' · ' + hour(q.t) + '</small>' + linkCodes(q) + '</div>'; }).join('') : '<div class="pg-hint" style="margin:0">Aucun message.</div>';
    if (end || full) box.scrollTop = box.scrollHeight;
    if (last && !document.hidden && +ls(K_SEEN + club) !== M[M.length - 1].t) { lset(K_SEEN + club, String(M[M.length - 1].t)); share(); }
  }
  // Un code ou un lien de partie écrit dans le tchat devient un bouton.
  function linkCodes(q) {
    var c = q.i !== id && now() - q.t < 2 * 3600000 && window.PDCOnline.findCode(q.x);
    return esc(q.x) + (c ? '<button type="button" class="tool-btn primary sl-join" data-j="' + c + '">Rejoindre la partie ' + c + '</button>' : '');
  }
  function post(x) { return call('POST', 'messages', { i: id, n: me(), x: x, t: { '.sv': 'timestamp' } }); }
  function note() {
    var e = document.getElementById('home-salon-note'); if (!e) return;
    var o = people().filter(function (p) { return !p.me; }), w = o.filter(function (p) { return p.w; }), seen = +ls(K_SEEN + club) || 0, u = msgs().filter(function (q) { return q.t > seen && q.i !== id; }).length;
    e.textContent = state !== 'on' ? '' : [w.length ? w.map(function (p) { return p.n; }).slice(0, 2).join(', ') + (w.length > 1 ? ' veulent jouer' : ' veut jouer') : (o.length ? o.length + ' en ligne' : ''), u ? u + (u > 1 ? ' nouveaux messages' : ' nouveau message') : ''].filter(Boolean).join(' · ');
  }
  function go(k) { if (inside) bye(); stop(); want = 0; club = k; draft = ''; making = false; lset(K_CLUB, k); start(); draw(true); }
  function enter() {
    var n = txt(document.getElementById('sl-name').value, 14);
    if (!n) { toast('Indiquez votre nom'); return; }
    window.PDCOnline.setName(n); inside = true; lset(K_IN, '1'); stop(); start(); draw(true);
  }
  function keep(k, n) { var a = rooms().filter(function (q) { return q.k !== k; }); a.unshift({ k: k, n: txt(n, 24) || 'Salon privé' }); lset(K_ROOMS, JSON.stringify(a.slice(0, 12))); }
  function create() {
    var n = txt(document.getElementById('sl-new').value, 24) || 'Salon de ' + me(), k = 'prive-' + rnd(20).toLowerCase();
    if (rooms().length >= 12) { toast('Retirez d\'abord un de vos salons privés'); return; }
    fetch(DB + '/salon/' + k + '/membres.json').then(function (r) {   // vérifie que les règles autorisent les salons privés
      if (r.status === 401 || r.status === 403) { making = 'refus'; draw(true); return; }
      if (!r.ok) throw new Error('http');
      keep(k, n); go(k); toast('Salon créé. Envoyez le lien pour inviter.');
    }).catch(function () { toast('Pas de liaison avec le salon'); });
  }
  function link() { var q = room(); return location.href.split(/[?#]/)[0] + '#salon=' + (q ? q.k + '&nom=' + encodeURIComponent(q.n) : 'commun'); }
  function say() {
    var x = txt(draft, 200); if (!x) return;
    if (state !== 'on') { toast('Pas de liaison avec le salon'); return; }
    var i = document.getElementById('sl-msg'); draft = ''; i.value = '';
    post(x).then(function () { signal('message'); }, function () { toast('Message non envoyé'); if (!draft) { draft = x; var j = document.getElementById('sl-msg'); if (j) j.value = x; } });
  }
  function onClick(e) {
    var b = e.target.closest('button'); if (!b) return; var a = b.dataset.a;
    if (b.dataset.c) { var p = people().filter(function (q) { return q.id === b.dataset.c; })[0]; if (p) challenge(p); }
    else if (b.dataset.j) { if (window.PDCOnline.status()) toast('Vous avez déjà une partie en ligne ouverte'); else { hide(); window.PDCOnline.openWith(b.dataset.j); } }
    else if (b.dataset.r) { if (b.dataset.r !== club) go(b.dataset.r); }
    else if (b.dataset.h) { var hid = b.dataset.h; pdcAsk('Masquer ce joueur ? Vous ne verrez plus ses messages ni ses défis.', { ok: 'Masquer', danger: true }).then(function (oui) { if (!oui) return; lset(K_HIDE, JSON.stringify([hid].concat(hidden()).slice(0, 100))); share(); check(); draw(true); note(); }); }
    else if (a === 'unhide') { lset(K_HIDE, ''); share(); draw(true); note(); }
    else if (a === 'bell') toggleBell();
    else if (a === 'new') { making = making !== true; draw(true); var i = document.getElementById('sl-new'); if (i) { i.focus(); i.select(); } }
    else if (a === 'create') create();
    else if (a === 'forget') { var old = club; pdcAsk('Retirer ce salon de votre liste ? Il faudra le lien pour y revenir.', { ok: 'Retirer', danger: true }).then(function (oui) { if (!oui || club !== old) return; go(COMMON); lset(K_ROOMS, JSON.stringify(rooms().filter(function (q) { return q.k !== old; }))); setBells(bells().filter(function (k) { return k !== old; })).catch(function () {}); draw(true); }); }
    else if (a === 'copylink') { if (navigator.clipboard) navigator.clipboard.writeText(link()).then(function () { toast('Lien copié'); }, function () { toast('Copie impossible sur ce téléphone'); }); }
    else if (a === 'close') hide();
    else if (a === 'enter') enter();
    else if (a === 'say') say();
    else if (a === 'want') { want = want ? 0 : Date.now(); draw(); beat().then(function () { if (want) signal('jouer'); }, function () { toast('Pas de liaison avec le salon'); }); }
    else if (a === 'quit') { bye(); want = 0; stop(); inside = false; lset(K_IN, ''); setBells([]).catch(function () {}); draw(true); }
    else if (a === 'invite') {
      var q = room(), u = link(), t = me() + ' vous invite ' + (q ? 'dans son salon de fléchettes « ' + q.n + ' »' : 'dans le salon de fléchettes') + ' pour jouer en ligne. Touchez le lien pour entrer.';
      if (navigator.share) navigator.share({ title: 'Salon de fléchettes', text: t, url: u }).catch(function () {}); else window.open('https://wa.me/?text=' + encodeURIComponent(t + '\n' + u), '_blank', 'noopener');
    }
  }
  function fromLink() {
    var m = /[#&]salon=(commun|prive-[a-z0-9]{20})(?:&nom=([^&]*))?/.exec(location.hash) || (/[#&]club=/.test(location.hash) ? [0, 'commun'] : null); if (!m) return;   // « club= » : anciens liens
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    var k = m[1] === 'commun' ? COMMON : m[1], n = '';
    if (k !== COMMON) { try { n = decodeURIComponent(m[2] || ''); } catch (e) {} if (!rooms().some(function (q) { return q.k === k; })) keep(k, n); }
    if (me()) { inside = true; lset(K_IN, '1'); }   // nom déjà connu : on entre directement
    go(k); open();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (window.PDCOnline.status() || bell()) return; bye(); stop(); return; }
    if (state === 'on' && Date.now() - alive > 45000) stop();   // Android a mis la page en pause : la liaison est à refaire
    if (state === 'on') { beat().catch(function () {}); check(); } else start();
    draw(true);
    if (shown()) clearShown();
  });
  function clearShown() { if (canNotify()) navigator.serviceWorker.ready.then(function (r) { return r.getNotifications(); }).then(function (a) { a.forEach(function (n) { if (n.data && n.data.k === club) n.close(); }); }).catch(function () {}); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {   // notification touchée
    var k = e.data && e.data.pdc === 'salon' && e.data.k; if (!k || document.body.classList.contains('live-match') || window.PDCOnline.status()) return;
    if (k !== club && (k === COMMON || rooms().some(function (q) { return q.k === k; }))) go(k);
    if (!e.data.defi) open();
  });
  window.addEventListener('pagehide', bye);
  window.addEventListener('hashchange', fromLink);
  window.PDCSalon = { open: open, ready: function () { return state === 'on'; }, say: function (x) { return post(x).then(function (r) { signal('message'); return r; }); }, changed: function () { if (state === 'on') { beat().catch(function () {}); check(); } } };
  function init() {
    var t = document.getElementById('home-salon'); if (t) t.addEventListener('click', open);
    id = ls(K_ID); if (!/^[A-Z0-9]{16}$/.test(id)) { id = rnd(16); lset(K_ID, id); }
    club = ls(K_CLUB); inside = ls(K_IN) === '1' || club === COMMON && !!me(); if (inside) lset(K_IN, '1');   // déjà entré avec l'ancien code
    if (!room()) club = COMMON;
    fromLink(); start();
    share(); if (bells().length) subscribe().catch(function () {});   // l'adresse d'abonnement peut changer : on la confirme à chaque ouverture
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
