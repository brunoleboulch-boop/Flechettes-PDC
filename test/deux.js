/* DEUXIÈME TÉLÉPHONE (copie de test) — il filme la même cible de l'autre côté ; ses lectures sont croisées avec celles de l'appareil où se
   joue la partie. Au choix, il peut aussi filmer seul (partie affichée sur une tablette, par exemple).
   - Association : l'écran de la partie montre un QR code. Le lien contient un secret tiré au hasard, qui ne sert qu'à cette association.
   - Liaison : branche « salon/prive-… » de la base du club (règle déjà en place pour les parties en ligne), chacun écrit dans sa case
     (relais/0 = écran, relais/1 = téléphone caméra). Tout est chiffré avec une clé tirée du secret : la base ne voit que des caractères illisibles.
   - Seules les cases lues passent, jamais d'image. Les corrections, la validation et les scores restent sur l'écran de la partie (camera.js).
   - Chaque message a un numéro et reste dans la case jusqu'à ce que l'autre l'ait lu : une coupure de quelques secondes ne perd rien. */
(function () {
  'use strict';
  var K = 'pdc_deux', KEEP = 3 * 3600e3, BEAT = 8000, DEAD = 26000, FRESH = 40000;
  var ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var DB = String((window.PDC_ENLIGNE || {}).salonURL || '').replace(/\/+$/, '');
  var S = null;      // association : { code, cam (ce téléphone filme), ok (déjà reliée), t }
  var L = null, ov = null, up = false, note = '', bad = false, savedAt = 0, closeT = null;

  function rnd(n) { var a = new Uint8Array(n), o = ''; while (o.length < n) { crypto.getRandomValues(a); for (var i = 0; i < n && o.length < n; i++) if (a[i] < 248) o += ABC[a[i] % 31]; } return o; }
  function toast(t) { try { window.PDCToast(t); } catch (e) {} }
  function b64(u) { var o = ''; for (var i = 0; i < u.length; i++) o += String.fromCharCode(u[i]); return btoa(o); }
  function unb64(t) { var a = atob(t), u = new Uint8Array(a.length); for (var i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return u; }
  function able() { return !!(DB && window.EventSource && window.crypto && crypto.subtle); }
  // L'écran retient l'association quelques heures (application relancée) ; le téléphone caméra, seulement tant que la page reste ouverte.
  function store() {
    savedAt = Date.now();
    try { if (S) { S.t = savedAt; (S.cam ? sessionStorage : localStorage).setItem(K, JSON.stringify(S)); } } catch (e) {}
  }
  function forget() { try { sessionStorage.removeItem(K); if (!S || !S.cam) localStorage.removeItem(K); } catch (e) {} }
  function recall(st) { try { var s = JSON.parse(st.getItem(K)); return s && /^[A-Z2-9]{26}$/.test(s.code) && Date.now() - s.t < KEEP ? s : null; } catch (e) { return null; } }

  // ---------- Liaison ----------
  function Link(code, side, on) {
    var me = { sid: rnd(12), to: '', q: [], n: 0, last: 0, seen: 0, dead: false }, base = '', key = null, off = 0, es = null, busy = false, dirty = false, wrote = 0, timer = null, chain = Promise.resolve();
    var enc = new TextEncoder();
    function sha(t) { return crypto.subtle.digest('SHA-256', enc.encode(t)).then(function (h) { return new Uint8Array(h); }); }
    function put(echo) {
      var iv = crypto.getRandomValues(new Uint8Array(12)), q = [], n = 0;
      me.q.every(function (m) { n += JSON.stringify(m).length + 1; if (q.length && n > 13500) return false; q.push(m); return true; });   // la règle de la base limite la case à 20 000 caractères : la suite part après l'accusé de réception
      var txt = JSON.stringify({ s: me.sid, to: me.to, a: me.last, q: q });
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(txt)).then(function (a) {
        return fetch(base + side + '.json' + (echo ? '' : '?print=silent'), { method: 'PUT', body: JSON.stringify({ x: b64(iv) + b64(new Uint8Array(a)), t: { '.sv': 'timestamp' } }) });
      }).then(function (r) { if (!r.ok) { var e = new Error('http'); e.code = r.status; throw e; } wrote = Date.now(); return echo ? r.json() : null; });
    }
    function flush() {
      if (me.dead || !me.ready) return;
      if (busy) { dirty = true; return; }
      busy = true; dirty = false;
      var next = function (ms) { return function () { setTimeout(function () { busy = false; if (dirty) flush(); }, ms); }; };
      put().then(next(0), function () { dirty = true; next(2000)(); });
    }
    function listen() {
      if (me.dead) return;
      if (es) es.close();
      var s = es = new EventSource(base + (1 - side) + '.json');
      s.addEventListener('put', function (e) { var m; try { m = JSON.parse(e.data); } catch (er) { return; } if (m && m.path === '/' && m.data) chain = chain.then(function () { return read(m.data); }).catch(function () {}); });
      s.onerror = function () { if (s === es && s.readyState === 2 && !me.dead) setTimeout(function () { if (s === es) listen(); }, 3000); };
    }
    function read(v) {
      if (me.dead || typeof v.x !== 'string' || Date.now() + off - v.t > FRESH) return;
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.x.slice(0, 16)) }, key, unb64(v.x.slice(16))).then(function (a) {
        var d = JSON.parse(new TextDecoder().decode(a)); if (me.dead || !d || !Array.isArray(d.q)) return;
        if (side === 1 && me.bound && d.to && d.to !== me.sid && me.to === d.s) { on('pris'); return; }   // l'écran suit maintenant un autre téléphone
        var fresh = d.s !== me.to;
        if (fresh) { me.to = d.s; me.last = 0; me.q = []; }
        me.seen = Date.now();
        if (fresh) { on('la'); flush(); }
        if (d.to !== me.sid) return;
        me.bound = true;
        var left = me.q.length; me.q = me.q.filter(function (q) { return q[0] > d.a; });
        if (me.q.length && me.q.length < left) flush();
        var got = d.q.filter(function (q) { return q[0] > me.last; });
        got.forEach(function (q) { me.last = q[0]; try { on('msg', q[1]); } catch (e) {} });
        if (got.length) flush();   // accusé de réception
      });
    }
    function begin() {
      Promise.all([sha('pdc-deux-' + code), sha('pdc-deux-cle-' + code)]).then(function (h) {
        base = DB + '/salon/prive-' + Array.from(h[0].subarray(0, 20), function (x) { return 'abcdefghijklmnopqrstuvwxyz234567'[x % 32]; }).join('') + '/relais/';
        return crypto.subtle.importKey('raw', h[1], 'AES-GCM', false, ['encrypt', 'decrypt']);
      }).then(function (k) { key = k; return put(true); }).then(function (r) {
        if (me.dead) return;
        off = r && r.t ? r.t - Date.now() : 0; me.ready = true; on('pret'); listen(); if (me.q.length) flush();
      }).catch(function (e) {
        if (me.dead) return;
        on(e && (e.code === 401 || e.code === 403) ? 'refus' : 'reseau');
        setTimeout(function () { if (!me.dead) begin(); }, 5000);
      });
    }
    timer = setInterval(function () { on('bat'); if (me.ready && Date.now() - wrote > BEAT) flush(); }, 1500);
    me.send = function (m) { if (m.t === 'ring') me.q = me.q.filter(function (q) { return q[1].t !== 'ring'; }); me.q.push([++me.n, m]); if (me.q.length > 40) me.q.shift(); flush(); };
    me.wake = function () { if (me.ready) { listen(); flush(); } };
    me.stop = function (bye, wipe) {
      if (me.dead) return;
      if (bye && me.ready) me.send({ t: 'fin' });
      var end = function () { me.dead = true; clearInterval(timer); if (es) es.close(); if (me.ready && (bye || wipe)) fetch(base + side + '.json', { method: 'DELETE', keepalive: true }).catch(function () {}); };
      if (bye && me.ready) { on = function () {}; setTimeout(end, 4000); } else end();   // le temps que l'autre lise la fin
    };
    begin();
    return me;
  }

  // ---------- Association ----------
  function connect() {
    if (L) { L.stop(false); L = null; }
    up = false;
    L = Link(S.code, S.cam ? 1 : 0, function (t, m) {
      if (!S) return;
      if (t === 'la') {
        up = true; S.ok = true; store(); say(''); cam('link');
        if (S.cam) cam('filmSnap'); else { try { localStorage.setItem('pdc_saisie', 'video'); } catch (e) {} cam('farOn'); linked(); }
        marks();
      } else if (t === 'bat') {
        var a = !!L && Date.now() - L.seen < DEAD && L.seen > 0;
        if (a && Date.now() - savedAt > 60000) store();
        if (a !== up) { up = a; cam('link', up); marks(); draw(); }
      } else if (t === 'msg') {
        if (m && m.t === 'fin') { var c = S.cam; end(false); if (c) toast('L\'écran de la partie a arrêté la caméra'); else toast('Le deuxième téléphone a arrêté de filmer'); }
        else cam(S.cam ? 'filmMsg' : 'farMsg', m);
      } else if (t === 'pris') { end(false, true); toast('Un autre téléphone filme maintenant cette partie'); }
      else if (t === 'refus') say('La base du club refuse la liaison. Prévenez la personne qui gère l\'application.', true);
      else if (t === 'reseau') say('Pas de réseau. Les deux appareils doivent être reliés à Internet. Nouvel essai…', true);
      else if (t === 'pret') say('');
    });
  }
  function cam(fn, a) { var c = window.PDCCamera; if (c && c[fn]) c[fn](a); }
  function start() { S = { code: rnd(26), cam: false, ok: false, t: Date.now() }; store(); connect(); }
  function end(bye, keep) {
    if (!S) return;
    var was = S; forget(); S = null; up = false; note = ''; if (L) { L.stop(bye, !keep); L = null; }
    hide(); marks(); cam(was.cam ? 'filmOff' : 'farOff');
  }

  // ---------- Fenêtre d'association, sur l'écran de la partie ----------
  function link() { return location.href.split(/[?#]/)[0] + '#camera=' + S.code; }
  function say(t, e) { note = t; bad = !!e; if (S && S.cam && t) cam('filmSay', t); draw(); }
  function lib() {
    if (window.qrcode) return Promise.resolve();
    return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'qrcode.min.js'; s.onload = ok; s.onerror = function () { s.remove(); no(); }; document.head.appendChild(s); });
  }
  function build() {
    if (ov) return;
    ov = document.createElement('div'); ov.className = 'ol-ov dx-ov'; ov.id = 'dx-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Filmer avec un deuxième téléphone');
    ov.innerHTML = '<div class="ol-in"></div>'; document.body.appendChild(ov);
    ov.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a;
      if (a === 'solo') { S.solo = !S.solo; store(); draw(); cam('reopen'); return; }
      if (a === 'close') { if (S && !S.ok) end(false); hide(); }
      else if (a === 'stop') end(true);
      else if (a === 'new') { var c = S; end(true); if (c) pair(); }
      else if (a === 'copy') copy();
      else if (a === 'share') { if (navigator.share) navigator.share({ title: 'Caméra de la partie', url: link() }).catch(function () {}); else copy(); }
    });
  }
  function copy() {
    var no = function () { toast('Copie impossible : faites scanner le code'); };
    try { navigator.clipboard.writeText(link()).then(function () { toast('Lien copié'); }, no); } catch (e) { no(); }
  }
  function pair() {
    if (!able()) { toast('Ce navigateur ne permet pas d\'associer un deuxième téléphone'); return; }
    if (S && S.cam) return;
    build(); if (!S) start();
    ov.classList.add('show'); document.body.classList.add('dx-on'); draw(); ov.scrollTop = 0;
  }
  function hide() { clearTimeout(closeT); if (ov) { ov.classList.remove('show'); document.body.classList.remove('dx-on'); } }
  function linked() { draw(); clearTimeout(closeT); closeT = setTimeout(hide, 3500); }
  function draw() {
    if (!ov || !ov.classList.contains('show') || !S) return;
    var h = '<button type="button" class="tool-btn ol-close" data-a="close">' + (S.ok ? 'Fermer' : 'Annuler') + '</button><h2 class="pg-title">Deuxième téléphone</h2>';
    if (S.ok) h += '<div class="ol-stat' + (up ? '' : ' err') + '" role="status">' + (up ? 'Téléphone relié. Posez-le de l\'autre côté de la cible vide, puis touchez « Commencer » dessus. ' + (S.solo ? 'Lui seul lit les fléchettes.' : 'Les deux lectures seront croisées ; si elles diffèrent, la fléchette est marquée « à vérifier ».') :
        'Le deuxième téléphone ne répond pas. L\'application doit rester ouverte à l\'écran sur ce téléphone, avec Internet. La liaison reprend toute seule.') + '</div>' +
      '<button type="button" class="tool-btn dx-open" data-a="solo">' + (S.solo ? 'Filmer aussi avec cet appareil' : 'Ne pas filmer avec cet appareil') + '</button>' +
      '<div class="ol-two"><button type="button" class="tool-btn" data-a="stop">Arrêter</button><button type="button" class="tool-btn" data-a="new">Associer un autre téléphone</button></div>';
    else h += '<p class="dx-p">Il filme la même cible de l\'autre côté : les deux lectures sont croisées, utile pour les ombres et les fléchettes cachées. La partie reste sur cet appareil.</p><div class="dx-qr" id="dx-qr"></div>' +
      '<ol class="dx-ol"><li>Avec l\'autre téléphone, scannez ce code (appareil photo).</li><li>Ouvrez le lien et autorisez la caméra.</li><li>Posez-le de l\'autre côté de la cible vide et touchez « Commencer ».</li></ol>' +
      '<div class="ol-stat' + (bad ? ' err' : '') + '" role="status">' + (note || 'En attente du téléphone…') + '</div>' +
      '<div class="ol-two"><button type="button" class="tool-btn" data-a="copy">Copier le lien</button><button type="button" class="tool-btn" data-a="share">Envoyer le lien</button></div>';
    ov.firstChild.innerHTML = h;
    if (!S.ok) lib().then(function () {
      var box = document.getElementById('dx-qr'); if (!box || !S) return;
      var q = window.qrcode(0, 'M'), n, p = '', x, y; q.addData(link()); q.make(); n = q.getModuleCount();
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (q.isDark(y, x)) p += 'M' + x + ' ' + y + 'h1v1h-1z';
      box.innerHTML = '<svg viewBox="-4 -4 ' + (n + 8) + ' ' + (n + 8) + '" shape-rendering="crispEdges" role="img" aria-label="QR code à scanner avec l\'autre téléphone"><path fill="#0b1622" d="' + p + '"/></svg>';
    }, function () { var box = document.getElementById('dx-qr'); if (box) box.textContent = 'Le code n\'a pas pu s\'afficher : utilisez « Envoyer le lien ».'; });
  }
  function label() { return S && !S.cam && S.ok ? (up ? 'Deuxième téléphone relié' : 'Deuxième téléphone : liaison coupée') : 'Ajouter un deuxième téléphone'; }
  function marks() { [].forEach.call(document.querySelectorAll('[data-deux=""]'), function (b) { b.textContent = label(); b.classList.toggle('on', !!(S && !S.cam && S.ok && up)); }); }

  // ---------- Téléphone qui filme : ouvert par le lien ----------
  function fromLink() {
    var m = /[#&]camera=([A-Z2-9]{26})(?![A-Za-z0-9])/.exec(location.hash); if (!m) return false;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    if (S && S.code === m[1]) return true;   // scanné avec l'écran de la partie lui-même, ou deux fois
    if (!able()) { toast('Ouvrez ce lien dans Chrome'); return true; }
    if (window.PDCOnline && window.PDCOnline.status()) { toast('Quittez d\'abord la partie en ligne de ce téléphone'); return true; }
    if (S) end(true);
    S = { code: m[1], cam: true, ok: false, t: Date.now() }; store(); cam('filmOn'); connect(); return true;
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && L) L.wake(); });
  window.addEventListener('online', function () { if (L) L.wake(); });
  window.addEventListener('hashchange', fromLink);
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-deux]')) pair(); });
  window.PDCDeux = {
    screen: function () { return !!(S && !S.cam && S.ok); }, film: function () { return !!(S && S.cam); }, up: function () { return up; }, solo: function () { return !!(S && S.solo); },
    send: function (m) { if (L) L.send(m); }, end: function () { end(true); }, label: label, pair: pair
  };
  function init() {
    if (fromLink() || !able()) return;
    var s = recall(sessionStorage); if (s && s.cam) { S = s; cam('filmOn'); connect(); return; }
    s = recall(localStorage); if (s && !s.cam && s.ok) { S = s; connect(); marks(); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
