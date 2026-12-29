/* SALON DU CLUB (copie de test) — qui est en ligne, qui veut jouer, défis et petit tchat.
   Utilise la base Firebase du club, mais uniquement la branche « salon » : ni les records, ni les joueurs, ni les tournois n'y sont lus ou modifiés.
   L'accès demande le code du club. Il n'est écrit que dans les règles Firebase et sur les téléphones, jamais dans ce dépôt, qui est public.
   Voir GUIDE-SALON.txt. */
(function () {
  'use strict';
  var K_CLUB = 'pdc_salon_club', K_ID = 'pdc_salon_id', K_SEEN = 'pdc_salon_vu', BEAT = 30000, ALIVE = 75000, INVITE = 10 * 60000, WANT = 30 * 60000, WEEK = 7 * 24 * 3600000;
  var DB = String((window.PDC_ENLIGNE || {}).salonURL || '').replace(/\/+$/, '');
  var club = '', id = '', src = null, data = {}, off = 0, state = 'off', beatT = null, retryT = null, want = 0, sent = null, asked = '', wanted = {}, first = true, ov = null, pop = null, draft = '';

  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lset(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML.replace(/"/g, '&quot;'); }
  function toast(t) { try { window.PDCToast(t); } catch (e) {} }
  function rnd(n) { var a = new Uint8Array(n), o = '', c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; crypto.getRandomValues(a); for (var i = 0; i < n; i++) o += c[a[i] % c.length]; return o; }
  function clean(s) { s = String(s || '').trim().toLowerCase(); return /^[a-z0-9-]{12,40}$/.test(s) ? s : ''; }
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

  // ---------- Liaison ----------
  function start() {
    if (!club || !DB || !me() || document.hidden || src || state === 'open') return;
    clearTimeout(retryT); state = 'open'; draw();
    beat().then(function () {
      if (state !== 'open') return;
      first = true;
      var s = src = new EventSource(url(''));
      s.addEventListener('put', function (e) { if (s === src) apply(e, false); });
      s.addEventListener('patch', function (e) { if (s === src) apply(e, true); });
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
  function bye() { if (club && id && (state === 'on' || state === 'open')) call('DELETE', 'membres/' + id, undefined, true).catch(function () {}); }
  function apply(e, patch) {
    var m; try { m = JSON.parse(e.data); } catch (er) { return; }
    var path = String(m.path || '/').split('/').filter(Boolean);
    if (patch) Object.keys(m.data || {}).forEach(function (k) { put(path.concat(k.split('/')), m.data[k]); }); else put(path, m.data);
    if (first) { first = false; tidy(); people().forEach(function (p) { wanted[p.id] = p.w; }); }
    check(); draw(); note();
  }
  function put(path, v) {
    if (!path.length) { data = v && typeof v === 'object' ? v : {}; return; }
    var o = data, i;
    for (i = 0; i < path.length - 1; i++) { if (!o[path[i]] || typeof o[path[i]] !== 'object') { if (v == null) return; o[path[i]] = {}; } o = o[path[i]]; }
    if (v == null) delete o[path[i]]; else o[path[i]] = v;
  }
  function people() {
    var m = data.membres || {};
    return Object.keys(m).filter(function (k) { return m[k] && now() - m[k].t < ALIVE; }).map(function (k) { return { id: k, n: txt(m[k].n, 14) || '?', w: m[k].w === true, busy: m[k].e === 'partie', me: k === id }; })
      .sort(function (a, b) { return (b.w - a.w) || (a.busy - b.busy) || a.n.localeCompare(b.n); });
  }
  function msgs() {
    var m = data.messages || {};
    return Object.keys(m).map(function (k) { return { k: k, n: txt(m[k] && m[k].n, 14), x: txt(m[k] && m[k].x, 200), t: +(m[k] && m[k].t) || 0, i: m[k] && m[k].i }; }).filter(function (q) { return q.x && now() - q.t < WEEK; }).sort(function (a, b) { return a.t - b.t; }).slice(-60);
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
      if (st !== 'wait') { if (q && q.k === sent.k) call('DELETE', 'defis/' + sent.to).catch(function () {}); sent = null; }
      else if (q && q.k === sent.k && q.r === true) { var n = sent.n; call('DELETE', 'defis/' + sent.to).catch(function () {}); sent = null; window.PDCOnline.leave(); open(); toast(n + ' ne peut pas jouer maintenant'); }
    }
    if (d && d.r !== true && now() - d.t < INVITE && /^[A-Z0-9]{6}$/.test(d.c) && /^[A-Z0-9]{16}$/.test(d.k) && idle) { if (asked !== d.k) ask(d); }
    else closePop();
    people().forEach(function (p) { if (p.w && !wanted[p.id] && !p.me && idle && state === 'on') toast(p.n + ' veut jouer'); wanted[p.id] = p.w; });
  }
  function challenge(p) {
    if (window.PDCOnline.status()) { toast('Vous avez déjà une partie en ligne ouverte'); return; }
    var k = rnd(16), c = window.PDCOnline.host(k, p.n); if (!c) return;
    want = 0; hide(); sent = { to: p.id, k: k, n: p.n };
    call('PUT', 'defis/' + p.id, { d: id, n: me(), c: c, k: k, g: window.PDCOnline.game(), t: { '.sv': 'timestamp' } }).catch(function () { sent = null; toast('Le défi n\'est pas parti. Envoyez plutôt l\'invitation.'); });
    beat().catch(function () {});
  }
  function ask(d) {
    closePop(); asked = d.k;
    pop = document.createElement('div'); pop.className = 'sl-pop'; pop.setAttribute('role', 'alertdialog'); pop.setAttribute('aria-label', 'Défi reçu');
    pop.innerHTML = '<div class="ol-stat ask"><b>' + esc(txt(d.n, 14)) + '</b> vous propose une partie en ligne' + ([301, 501, 701].indexOf(d.g) < 0 ? '' : ' (' + d.g + ')') + '. Votre caméra lui montrera votre cible.<div class="ol-two"><button type="button" class="tool-btn primary" data-p="1">Jouer</button><button type="button" class="tool-btn" data-p="0">Pas maintenant</button></div></div>';
    pop.addEventListener('click', function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return;
      var yes = b.dataset.p === '1'; pop.remove(); pop = null;
      if (yes) { hide(); want = 0; window.PDCOnline.join(d.c, d.k); beat().catch(function () {}); }
      else call('PATCH', 'defis/' + id, { r: true }).catch(function () {});
    });
    document.body.appendChild(pop);
    try { if (navigator.vibrate) navigator.vibrate([80, 60, 80]); } catch (e) {}
  }
  function closePop() { if (pop) { pop.remove(); pop = null; asked = ''; } }

  // ---------- Écran ----------
  function open() {
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'ol-ov'; ov.id = 'sl-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Salon du club');
      document.body.appendChild(ov); ov.addEventListener('click', onClick);
      ov.addEventListener('input', function (e) { if (e.target.id === 'sl-msg') draft = e.target.value; });
      ov.addEventListener('keydown', function (e) { if (e.key === 'Enter') { if (e.target.id === 'sl-msg') say(); else if (e.target.id === 'sl-code' || e.target.id === 'sl-name') enter(); } });
    }
    ov.classList.add('show'); start(); draw(true); note();
  }
  function shown() { return !!ov && ov.classList.contains('show'); }
  function hide() { if (ov) ov.classList.remove('show'); }
  function hour(t) { var d = new Date(t), h = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); return new Date().toDateString() === d.toDateString() ? h : ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + h; }
  function draw(full) {
    if (!shown()) return;
    var inRoom = !!(club && me());
    if (full || !ov.firstChild || ov.dataset.room !== String(inRoom)) {
      ov.dataset.room = String(inRoom);
      var h = '<div class="ol-in"><button type="button" class="tool-btn ol-close" data-a="close">✕ Fermer</button><div class="pg-eyebrow">Essai</div><h2 class="pg-title">Salon du club</h2>';
      if (!inRoom) h += '<div class="pg-hint">Voyez qui est en ligne et lancez une partie à distance.</div>' +
        '<div class="pg-label">Votre nom</div><input class="text-field" id="sl-name" maxlength="14" autocomplete="off" placeholder="Prénom ou pseudo" aria-label="Votre nom" value="' + esc(me()) + '">' +
        '<div class="pg-label">Code du club</div><input class="text-field" id="sl-code" maxlength="40" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Code du club" value="' + esc(club) + '"><div class="pg-hint" style="margin-top:8px">C\'est la clé du salon : le même code pour tous les membres, demandé une seule fois. Vous ne l\'avez pas ? Demandez-le à un membre déjà dans le salon : son bouton « Inviter un membre » vous envoie un lien qui le remplit tout seul. Ce n\'est pas le code d\'une partie.</div><button type="button" class="pg-go" data-a="enter">Entrer</button>';
      else h += '<div class="ol-stat" id="sl-stat" role="status" hidden></div><button type="button" class="pg-go" style="margin-top:0" data-a="want" id="sl-want"></button><div class="pg-label">En ligne</div><div class="pg-hint">Touchez « Défier » : l\'autre reçoit la demande et, s\'il accepte, la partie démarre toute seule.</div><div id="sl-people"></div>' +
        '<div class="pg-label">Tchat</div><div class="sl-msgs" id="sl-msgs" aria-live="polite"></div><div class="ol-join"><input class="text-field sl-in" id="sl-msg" maxlength="200" autocomplete="off" placeholder="Votre message" aria-label="Votre message"><button type="button" class="tool-btn primary" data-a="say">Envoyer</button></div>' +
        '<div class="pg-hint" style="margin-top:8px">Les messages sont lus par tous ceux qui ont le code du club et s\'effacent après sept jours. On ne voit que les membres qui ont l\'application ouverte.</div>' +
        '<div class="pg-label">Faire venir un membre</div><div class="pg-hint">Envoyez-lui le lien, ou donnez-lui le code du club. Seulement aux membres du club.</div><button type="button" class="ol-code sl-club" data-a="copyclub" aria-label="Copier le code du club">' + esc(club) + '<small>Code du club · toucher pour copier</small></button>' +
        '<div class="ol-two"><button type="button" class="tool-btn primary" data-a="invite">Inviter un membre</button><button type="button" class="tool-btn" data-a="quit">Quitter le salon</button></div>';
      ov.innerHTML = h + '</div>'; var i = document.getElementById('sl-msg'); if (i) i.value = draft;
    }
    if (!inRoom) return;
    var s = document.getElementById('sl-stat'), t = { open: 'Connexion au salon…', reseau: 'Pas de liaison avec le salon. Nouvel essai…', refus: 'Accès refusé. Vérifiez le code du club (« Quitter le salon » pour le retaper), ou le salon n\'a pas encore été ouvert dans Firebase.' }[state] || '';
    if (!DB) t = 'Le salon n\'est pas configuré.';
    s.hidden = !t; s.textContent = t; s.className = 'ol-stat' + (state === 'refus' || state === 'reseau' ? ' err' : '');
    var w = document.getElementById('sl-want'); w.textContent = want ? '✓ Vous cherchez un adversaire' : 'Je veux jouer'; w.disabled = state !== 'on'; w.setAttribute('aria-pressed', want ? 'true' : 'false');
    var P = people(); if (!P.some(function (p) { return !p.me; }) && state === 'on') P.push({ none: true });
    document.getElementById('sl-people').innerHTML = P.map(function (p) {
      if (p.none) return '<div class="pg-hint">Personne d\'autre pour l\'instant.</div>';
      return '<div class="sl-p' + (p.w ? ' want' : '') + '"><div><b>' + esc(p.n) + (p.me ? ' (vous)' : '') + '</b><span>' + (p.busy ? 'En partie' : (p.w ? 'Veut jouer' : 'En ligne')) + '</span></div>' + (p.me || p.busy ? '' : '<button type="button" class="tool-btn' + (p.w ? ' primary' : '') + '" data-c="' + esc(p.id) + '">Défier</button>') + '</div>';
    }).join('');
    var box = document.getElementById('sl-msgs'), M = msgs(), end = box.scrollTop + box.clientHeight > box.scrollHeight - 30, last = M.length ? M[M.length - 1].k : '';
    box.innerHTML = M.length ? M.map(function (q) { return '<div class="sl-m' + (q.i === id ? ' me' : '') + '"><small>' + esc(q.n) + ' · ' + hour(q.t) + '</small>' + linkCodes(q) + '</div>'; }).join('') : '<div class="pg-hint" style="margin:0">Aucun message.</div>';
    if (end || full) box.scrollTop = box.scrollHeight;
    if (last) lset(K_SEEN, String(M[M.length - 1].t));
  }
  // Un code ou un lien de partie écrit dans le tchat devient un bouton.
  function linkCodes(q) {
    var c = q.i !== id && now() - q.t < 2 * 3600000 && window.PDCOnline.findCode(q.x);
    return esc(q.x) + (c ? '<button type="button" class="tool-btn primary sl-join" data-j="' + c + '">Rejoindre la partie ' + c + '</button>' : '');
  }
  function post(x) { return call('POST', 'messages', { i: id, n: me(), x: x, t: { '.sv': 'timestamp' } }); }
  function note() {
    var e = document.getElementById('home-salon-note'); if (!e) return;
    var o = people().filter(function (p) { return !p.me; }), w = o.filter(function (p) { return p.w; }), seen = +ls(K_SEEN) || 0, u = msgs().filter(function (q) { return q.t > seen && q.i !== id; }).length;
    e.textContent = state !== 'on' ? '' : [w.length ? w.map(function (p) { return p.n; }).slice(0, 2).join(', ') + (w.length > 1 ? ' veulent jouer' : ' veut jouer') : (o.length ? o.length + ' en ligne' : ''), u ? u + (u > 1 ? ' nouveaux messages' : ' nouveau message') : ''].filter(Boolean).join(' · ');
  }
  function enter() {
    var c = clean(document.getElementById('sl-code').value), n = txt(document.getElementById('sl-name').value, 14);
    if (!n) { toast('Indiquez votre nom'); return; }
    if (!c) { toast('Ce code du club n\'est pas valable'); return; }
    window.PDCOnline.setName(n); club = c; lset(K_CLUB, c); stop(); start(); draw(true);
  }
  function say() {
    var x = txt(draft, 200); if (!x) return;
    if (state !== 'on') { toast('Pas de liaison avec le salon'); return; }
    var i = document.getElementById('sl-msg'); draft = ''; i.value = '';
    post(x).catch(function () { toast('Message non envoyé'); if (!draft) { draft = x; var j = document.getElementById('sl-msg'); if (j) j.value = x; } });
  }
  function onClick(e) {
    var b = e.target.closest('button'); if (!b) return; var a = b.dataset.a;
    if (b.dataset.c) { var p = people().filter(function (q) { return q.id === b.dataset.c; })[0]; if (p) challenge(p); }
    else if (b.dataset.j) { if (window.PDCOnline.status()) toast('Vous avez déjà une partie en ligne ouverte'); else { hide(); window.PDCOnline.openWith(b.dataset.j); } }
    else if (a === 'copyclub') { if (navigator.clipboard) navigator.clipboard.writeText(club).then(function () { toast('Code du club copié'); }, function () { toast('Copie impossible sur ce téléphone'); }); }
    else if (a === 'close') hide();
    else if (a === 'enter') enter();
    else if (a === 'say') say();
    else if (a === 'want') { want = want ? 0 : Date.now(); draw(); beat().catch(function () { toast('Pas de liaison avec le salon'); }); }
    else if (a === 'quit') { if (!confirm('Quitter le salon ? Il faudra redonner le code du club pour revenir.')) return; bye(); want = 0; stop(); club = ''; lset(K_CLUB, ''); draw(true); }
    else if (a === 'invite') {
      var u = location.href.split(/[?#]/)[0] + '#club=' + club, t = '🎯 Rejoignez le salon du club de fléchettes pour jouer en ligne.';
      if (navigator.share) navigator.share({ title: 'Salon du club', text: t, url: u }).catch(function () {}); else window.open('https://wa.me/?text=' + encodeURIComponent(t + '\n' + u), '_blank', 'noopener');
    }
  }
  function fromLink() {
    var m = /[#&]club=([A-Za-z0-9-]{12,40})/.exec(location.hash); if (!m) return;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    bye(); stop(); club = clean(m[1]); lset(K_CLUB, club); open();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (window.PDCOnline.status()) return; bye(); stop(); } else start();
  });
  window.addEventListener('pagehide', bye);
  window.addEventListener('hashchange', fromLink);
  window.PDCSalon = { open: open, ready: function () { return state === 'on'; }, say: post, changed: function () { if (state === 'on') { beat().catch(function () {}); check(); } } };
  function init() {
    var t = document.getElementById('home-salon'); if (t) t.addEventListener('click', open);
    id = ls(K_ID); if (!/^[A-Z0-9]{16}$/.test(id)) { id = rnd(16); lset(K_ID, id); }
    club = clean(ls(K_CLUB)); fromLink(); start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
