/* PARTIE EN LIGNE (copie de test) — deux téléphones, chacun devant sa cible.
   - Mise en relation : serveur public de PeerJS (peerjs.min.js), avec un code de partie. Ensuite les scores et l'image passent
     directement d'un téléphone à l'autre, chiffrés (WebRTC). Si cette liaison directe échoue, ils passent
     par la branche « salon » de la base du club, le temps de la partie (voir « Secours »).
   - Scores : le moteur de match est celui de l'application (PDCMatch). Chaque téléphone envoie la colonne de son joueur, en entier, à chaque
     changement et à chaque reconnexion : une coupure ne fait donc rien perdre.
   - Image : la caméra n'est envoyée qu'après l'accord de celui qui a créé la partie. Elle s'éteint à la fin de la partie. Le son, à part, demande l'accord des deux et continue sur la page du résultat (voir « Vocal »). */
(function () {
  'use strict';
  var PROTO = 1, PREFIX = 'pdc-pornic-', K_SESS = 'pdc_online_sess', K_NAME = 'pdc_online_name', K_OPTS = 'pdc_online_opts', KEEP_MS = 3 * 60 * 60 * 1000;
  var ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', PING = 3000, DEAD = 12000;
  var NOPATH = 'Les deux appareils se trouvent, mais la liaison directe est bloquée. Sur Android 17, autorisez « Appareils à proximité » pour Chrome, sur les deux : Paramètres, Applications, Chrome, Autorisations. Puis rouvrez l\'application. La recherche continue…';
  var env = '';   // version d'Android et droit d'accès au réseau local, pour le détail d'un échec
  try { navigator.userAgentData.getHighEntropyValues(['platformVersion']).then(function (v) { env += ', Android ' + v.platformVersion.split('.')[0]; }, function () {}); } catch (e) {}
  try { navigator.permissions.query({ name: 'local-network' }).then(function (p) { env += ', réseau local ' + ({ granted: 'autorisé', denied: 'refusé', prompt: 'à demander' }[p.state] || p.state); }, function () {}); } catch (e) {}
  var CFG = window.PDC_ENLIGNE || {};
  var S = null;            // partie : { code, host, token, names, opts, g, fin, his, last, t }
  var peer = null, conn = null, asking = null, linked = false, seen = 0, tick = null, retryT = null, tries = 0, view = '', msg = '', msgErr = false, gone = false, hisFin = false, inMatch = false;
  var inAt = 0, hidAt = 0, watchT = null, diag = '';   // dernière demande reçue, mise en arrière-plan, surveillance de l'attente, détail technique d'un échec
  var cam = null, camOn = true, camErr = '', camId = 0, outCall = null, inCall = null, remote = null, lock = null, ov = null, bar = null;

  function ls(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lset(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML.replace(/"/g, '&quot;'); }
  function toast(t) { try { window.PDCToast(t); } catch (e) {} }
  function rnd(n) { var a = new Uint8Array(n), o = ''; crypto.getRandomValues(a); for (var i = 0; i < n; i++) o += ABC[a[i] % ABC.length]; return o; }
  function newCode() { var c; do c = rnd(6); while (!/[2-9]/.test(c)); return c; }   // toujours un chiffre : le code se reconnaît ainsi dans un message
  function P() { return window.PDCPlay.online; }
  function name() { return cleanName(ls(K_NAME)); }
  function cleanName(s) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 14); }
  // Trouve un code de partie dans un texte collé : lien d'invitation, message entier ou code seul.
  function findCode(s) {
    s = String(s || '');
    var m = /[#&]partie=([A-Za-z0-9]{6})(?![A-Za-z0-9])/.exec(s) || /(?:^|[^A-Za-z0-9])(?=[A-HJKMNP-Z]*[2-9])([A-HJKMNP-Z2-9]{6})(?![A-Za-z0-9])/.exec(s);
    return m ? m[1].toUpperCase() : '';
  }
  function cleanCode(s) { return findCode(s) || String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
  function opts() {
    var o = ls(K_OPTS) || {};
    return { game: [301, 501, 701].indexOf(o.game) < 0 ? 501 : o.game, dbl: o.dbl !== false, legs: [1, 3, 5, 7].indexOf(o.legs) < 0 ? 3 : o.legs };
  }
  function me() { return S && S.host ? 0 : 1; }
  function store() { if (S) { S.t = Date.now(); lset(K_SESS, S); } }
  function saved() { var s = ls(K_SESS); return s && s.names && s.token && !s.fin && Date.now() - s.t < KEEP_MS && P().canResume() ? s : null; }

  // ---------- Liaison ----------
  function lib() {
    if (window.Peer) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'peerjs.min.js';
      s.onload = function () { ok(); }; s.onerror = function () { s.remove(); no(new Error('script')); };
      document.head.appendChild(s);
    });
  }
  function openPeer() {
    dropPeer();
    lib().then(function () {
      if (!S || peer) return;
      var o = { debug: 0, config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }].concat(CFG.iceServers || []) } }, sv = CFG.serveur;
      if (sv) Object.keys(sv).forEach(function (k) { o[k] = sv[k]; });
      if (S.host) relOpen();
      var p = peer = S.host ? new window.Peer(PREFIX + S.code, o) : new window.Peer(o);
      p.on('open', function () {
        if (p !== peer) return;
        if (voxLive()) voxSync();
        if (S.host) { if (!linked && !asking && !S.yes && Date.now() - inAt > 15000 && !(msgErr && diag)) say(S.names ? 'En attente du retour de votre adversaire…' : S.vs ? 'Défi envoyé à ' + S.vs + '. En attente de sa réponse…' : 'Partie ouverte. En attente de votre adversaire…'); }
        else dial();
      });
      p.on('connection', function (c) { if (p === peer) incoming(c); });
      p.on('call', function (c) { if (p === peer) onCall(c); });
      p.on('disconnected', function () { if (p === peer && !p.destroyed) again(3000); });
      p.on('error', function (e) { if (p === peer) peerError(e && e.type); });
    }).catch(function () { if (S && S.host) relOpen(); say('Pas de réseau pour ouvrir la partie. Nouvel essai…', true); again(4000); });
  }
  function dropPeer() { clearTimeout(retryT); retryT = null; var p = peer; peer = null; unlink(); if (p) { try { p.destroy(); } catch (e) {} } }
  function peerError(t) {
    diag = '';
    if (t !== 'unavailable-id' && t !== 'peer-unavailable' && S && !linked) relOpen();   // serveur de mise en relation injoignable
    if (t === 'unavailable-id') {
      if (S.names) { say('Reprise de la partie…'); again(5000, true); }        // l'ancienne connexion met un moment à expirer
      else if (S.key) again(4000, true);        // idem : le code du défi est déjà chez l'adversaire, on le garde
      else { S.code = newCode(); draw(); openPeer(); }
    } else if (t === 'peer-unavailable') {
      if (S.names || S.wasIn) { say('Votre adversaire n\'est pas connecté. Nouvel essai…', true); again(4000); }
      else { say((S.vs ? S.vs + ' n\'est pas joignable.' : 'Aucune partie ouverte avec le code ' + S.code + '.') + ' L\'application doit rester ouverte à l\'écran sur l\'autre appareil. La recherche continue…', true); again(4000); }
    } else if (t === 'browser-incompatible') say('Ce navigateur ne permet pas de jouer en ligne. Ouvrez l\'application dans Chrome.', true);
    else if (t === 'webrtc' || t === 'negotiation-failed') noPath();
    else { say('Pas de liaison avec le serveur de mise en relation. Vérifiez le réseau. Nouvel essai…', true); again(5000); }
  }
  function noPath() { if (relWait()) say('Liaison directe impossible, passage par Internet…'); else say(NOPATH, true); again(5000); }
  function relWait() { if (!DB || !S) return false; if (!S.host && !rel) relOpen(); return !!rel && Date.now() - rel.t0 < (S.host ? 60000 : 20000); }
  function asleep() { say((S.vs || 'L\'autre appareil') + ' ne répond pas. L\'application doit rester ouverte à l\'écran sur l\'autre appareil. La recherche continue…', true); again(3000, true); }
  // Détail affiché en petit sous un échec : sur une capture d'écran, il dit où la liaison s'arrête. Aucune adresse n'y figure.
  function detail(c) {
    var pc = c && c.peerConnection; if (!pc) return '';
    var kinds = function (d) { var o = {}, r = / typ (\w+)/g, m, s = d && d.sdp || ''; while ((m = r.exec(s))) o[m[1]] = 1; return Object.keys(o).join('+') || 'aucune'; };
    return 'Détail : réponse ' + (pc.remoteDescription ? 'reçue' : 'non reçue') + ', voies ' + kinds(pc.localDescription) + ' / ' + kinds(pc.remoteDescription) + ', ' + pc.iceConnectionState + env;
  }
  // Après une pause d'Android ou un changement de Wi-Fi, la liaison avec le serveur peut être morte sans que le navigateur le dise : on la refait.
  function refresh() {
    if (!S || linked || gone || asking || Date.now() - inAt < 20000) return;
    if (!S.host || !peer || peer.destroyed || !peer.id && !peer.disconnected) { if (!S.host || !peer || peer.destroyed) { clearTimeout(retryT); retryT = null; openPeer(); } return; }
    try { peer.disconnect(); peer.reconnect(); } catch (e) { openPeer(); }
  }
  function watch() { clearInterval(watchT); watchT = setInterval(function () { if (!S) { clearInterval(watchT); return; } if (S.host && !document.hidden) refresh(); }, 40000); }
  function again(ms, fresh) {
    if (retryT || !S) return;
    retryT = setTimeout(function () {
      retryT = null;
      if (!S || linked) { if (S && peer && peer.disconnected && !peer.destroyed) { try { peer.reconnect(); } catch (e) {} } return; }
      if (fresh || !peer || peer.destroyed) { openPeer(); return; }
      if (peer.disconnected) { try { peer.reconnect(); } catch (e) { openPeer(); return; } again(6000); return; }
      if (!S.host) dial();
    }, ms);
  }
  function dial() {
    if (!S || S.host || linked || !peer || peer.disconnected) return;
    if (!relT && !rel) relT = setTimeout(function () { relT = null; if (S && !linked) relOpen(); }, S.via ? 0 : 6000);   // secours si la liaison directe tarde
    if (conn) { var old = conn; conn = null; try { old.close(); } catch (e) {} }
    if (!S.names && !msgErr) say(S.vs ? 'Liaison avec ' + S.vs + '…' : 'Recherche de la partie ' + S.code + '…');
    var c = conn = peer.connect(PREFIX + S.code, { reliable: true, serialization: 'json' }), opened = false;
    c.on('open', function () { if (c !== conn) return; if (rel && rel.his) { conn = null; try { c.close(); } catch (e) {} return; } relStop(rel); opened = true; tries = 0; diag = ''; S.wasIn = true; seen = Date.now(); send({ t: 'hello', v: PROTO, name: name(), token: S.token || '', key: S.key || '' }); say('Partie trouvée. En attente de l\'accord de votre adversaire…'); });
    c.on('data', function (d) { if (c === conn) onData(d); });
    c.on('close', function () { if (c === conn) lost(); });
    c.on('error', function () { if (c === conn && !opened) { diag = detail(c); noPath(); } });
    setTimeout(function () {
      if (c !== conn || opened || !S || linked) return;
      diag = detail(c); if (c.peerConnection && c.peerConnection.remoteDescription) noPath(); else { if (DB && !rel) relOpen(); asleep(); }
    }, 12000);
  }
  function incoming(c) {
    var hello = false; inAt = Date.now();
    if (S && S.host && !linked && !asking && !(msgErr && diag)) say((S.vs || 'Votre adversaire') + ' arrive, liaison en cours…');
    c.on('data', function (d) {
      if (c === conn) { onData(d); return; }
      if (hello || !d || d.t !== 'hello' || !S || !S.host) return;
      hello = true;
      if (d.v !== PROTO) { refuse(c, 'version'); return; }
      if (S.names) { if (d.token && d.token === S.token || S.key && d.key === S.key) adopt(c); else refuse(c, 'busy'); return; }
      if (asking && asking.c.open && !((asking.c.rel || c.rel) && asking.name === cleanName(d.name))) { refuse(c, 'busy'); return; }
      asking = { c: c, name: cleanName(d.name) || 'Adversaire' };
      if (S.key && d.key === S.key) { answer(true); return; }   // défi lancé depuis le salon : l'adversaire est déjà choisi
      draw();
    });
    c.on('close', function () { if (c === conn) lost(); else if (asking && asking.c === c) { asking = null; say('Votre adversaire est reparti. En attente…'); draw(); } });
    c.on('error', function () {});
    setTimeout(function () {
      if (hello) return;
      if (S && S.host && !linked && !asking) { diag = detail(c); if (relWait()) say('Liaison directe impossible, passage par Internet…'); else say(NOPATH, true); }
      try { c.close(); } catch (e) {}
    }, 11000);
  }
  function refuse(c, why) { try { c.send({ t: 'no', why: why }); } catch (e) {} setTimeout(function () { try { c.close(); } catch (e) {} }, 600); }
  function answer(yes) {
    var a = asking; asking = null; if (!a) return;
    if (!yes) { refuse(a.c, 'no'); say('En attente de votre adversaire…'); draw(); return; }
    var h = name() || 'Joueur 1', o = a.name;
    if (o.toLowerCase() === h.toLowerCase()) o = o.slice(0, 12) + ' 2';
    S.names = [h, o]; S.token = rnd(24); S.g = 0; S.fin = false; S.last = null;
    adopt(a.c);
  }
  function adopt(c) {   // téléphone qui a créé la partie : la liaison est acceptée
    var old = conn; conn = c; if (old && old !== c) { try { old.close(); } catch (e) {} }
    send({ t: 'go', token: S.token, names: S.names, opts: S.opts, g: S.g });
    up();
  }
  function up() {
    linked = true; gone = false; seen = Date.now(); clearTimeout(retryT); retryT = null; store();
    S.via = !!conn.rel; clearTimeout(relT); relT = null; if (!S.host && !conn.rel) relStop(rel);
    store(); clearInterval(tick); tick = setInterval(beat, PING);
    if (!inMatch && !S.fin) begin();
    sendState(); callOut(); hide(); voxTell(true); voxSync(); sendFrame(); paintBar(); wake();
  }
  function beat() {
    if (!conn || !linked) return;
    if (S && S.fin && !inMatch && !shown('.ol-end')) { if (++away > 1) { leave(); return; } } else away = 0;   // page du résultat quittée : la liaison et le micro se ferment
    var R = conn.rel;
    if (!R || Date.now() - (R.pingAt || 0) > 9000) { if (R) R.pingAt = Date.now(); send({ t: 'ping' }); }
    if (Date.now() - seen > (R ? 32000 : DEAD)) lost();
  }
  function unlink() {
    linked = false; clearInterval(tick); tick = null;
    var c = conn; conn = null; if (c) { try { c.close(); } catch (e) {} }
    if (asking) { try { asking.c.close(); } catch (e) {} asking = null; }
    [outCall, inCall].forEach(function (k) { if (k) { try { k.close(); } catch (e) {} } }); outCall = inCall = null; voxSync(); setRemote(null);
  }
  function lost() {
    var was = linked; unlink(); paintBar();
    if (!S || gone) return;
    if (!was && !S.host && !S.names) say('La liaison a été coupée. Nouvel essai…', true);
    if (!S.host) again(1500);
    else { inAt = 0; setTimeout(refresh, 1500); }
  }
  function send(m) { try { if (conn && conn.open) conn.send(m); } catch (e) {} }

  // ---------- Secours : passage par la base du club quand la liaison directe échoue ----------
  // Chaque appareil écrit dans sa case (relais/0 = créateur, relais/1 = invité) d'une branche au nom imprévisible sans le code ; l'autre la lit
  // en direct. La case garde le dernier message de chaque sorte : un état plus récent remplace l'ancien. L'image devient une photo toutes les
  // quelques secondes, chiffrée entre les deux appareils. Tout est effacé en quittant la partie.
  var DB = String(CFG.salonURL || '').replace(/\/+$/, ''), SNAP = 4000, SNAP_IDLE = 20000;
  var rel = null, relT = null;
  function b64(u) { var o = '', i; for (i = 0; i < u.length; i += 8192) o += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(o); }
  function unb64(t) { var a = atob(t), u = new Uint8Array(a.length), i; for (i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return u; }
  function relOpen() {
    if (rel || !S || !DB || !window.EventSource || !crypto.subtle || !S.host && conn && conn.open) return;
    var R = rel = { side: me(), sid: rnd(12), to: '', out: {}, n: 0, vc: null, his: '', last: 0, ok: false, dead: false, t0: Date.now() }, code = S.code;
    crypto.subtle.digest('SHA-256', new TextEncoder().encode('pdc-relais-' + code)).then(function (h) {
      R.base = DB + '/salon/prive-' + Array.from(new Uint8Array(h).subarray(0, 20), function (x) { return 'abcdefghijklmnopqrstuvwxyz234567'[x % 32]; }).join('') + '/';
      return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
    }).then(function (k) { R.keys = k; return crypto.subtle.exportKey('raw', k.publicKey); }).then(function (p) {
      R.pub = b64(new Uint8Array(p));
      return relPut(R, 'relais/' + R.side, relBody(R), true);
    }).then(function (q) {
      if (R.dead) return;
      R.off = q && q.t ? q.t - Date.now() : 0; R.ok = true;
      if (R.side === 1) { R.vc = relConn(R); R.vc.send({ t: 'hello', v: PROTO, name: name(), token: S.token || '', key: S.key || '' }); }
      relListen(R, 'relais/' + (1 - R.side), function (v) { relRead(R, v); });
    }).catch(function (e) {
      if (R.dead) return;
      R.dead = true; if (rel === R) rel = null;
      if (e && (e.code === 401 || e.code === 403)) { DB = ''; if (S && !linked && diag) noPath(); return; }   // règles du salon pas à jour : pas de secours
      clearTimeout(relT); relT = setTimeout(function () { relT = null; if (S && !linked) relOpen(); }, 5000);
    });
  }
  function relPut(R, p, v, echo) {
    return fetch(R.base + p + '.json' + (echo ? '' : '?print=silent'), { method: v === null ? 'DELETE' : 'PUT', body: v === null ? undefined : JSON.stringify(v), keepalive: v === null }).then(function (r) {
      if (!r.ok) { var e = new Error('http'); e.code = r.status; throw e; }
      return echo ? r.json() : null;
    });
  }
  function relBody(R) { return { x: JSON.stringify({ s: R.sid, to: R.to, m: R.out }), t: { '.sv': 'timestamp' } }; }
  function relFlush(R) {
    if (R.busy) { R.dirty = true; return; }
    R.busy = true; R.dirty = false;
    var next = function (ms) { return function () { setTimeout(function () { R.busy = false; if (R.dirty && !R.gone) relFlush(R); }, ms); }; };
    relPut(R, 'relais/' + R.side, relBody(R)).then(next(0), function () { R.dirty = true; next(2000)(); });
  }
  function relListen(R, p, cb) {
    if (R.dead) return;
    var s = new EventSource(R.base + p + '.json'); (R.es = R.es || []).push(s);
    s.addEventListener('put', function (e) { if (R.dead) return; var m; try { m = JSON.parse(e.data); } catch (er) { return; } if (m && m.path === '/') cb(m.data); });
    s.onerror = function () { if (s.readyState === 2 && !R.dead) { R.es.splice(R.es.indexOf(s), 1); setTimeout(function () { relListen(R, p, cb); }, 3000); } };
  }
  function relConn(R) {   // même forme qu'une liaison PeerJS
    var h = {}, c = { rel: R, open: true, on: function (k, f) { h[k] = f; }, emit: function (k, d) { if (c.open && h[k]) h[k](d); },
      send: function (m) { if (!c.open || R.vc !== c) return; if (m.t === 'hello' || m.t === 'go') m.pk = R.pub; R.out[m.t] = [++R.n, m]; relFlush(R); },
      close: function () { c.open = false; if (R.side === 1) relStop(R); } };
    return c;
  }
  function relRead(R, v) {
    if (!v) { if (R.vc && R.his) { R.his = ''; R.vc.emit('close'); } return; }
    var d; try { d = JSON.parse(v.x); } catch (e) { return; }
    if (!d || typeof d.s !== 'string' || !d.m || typeof d.m !== 'object' || Date.now() + R.off - v.t > 40000) return;
    if (R.side === 1) {
      if (d.to !== R.sid) return;
      if (d.s !== R.his) { R.his = d.s; R.last = 0; if (!linked) { diag = ''; S.wasIn = true; say('Partie trouvée. En attente de l\'accord de votre adversaire…'); } }
    } else if (d.s !== R.his) {
      if (R.vc) R.vc.open = false;
      R.his = d.s; R.last = 0; R.to = d.s; R.out = {}; R.n = 0; R.aes = null; R.vc = relConn(R); incoming(R.vc); relFlush(R);
    }
    Object.keys(d.m).map(function (k) { return d.m[k]; }).filter(function (q) { return Array.isArray(q) && q[0] > R.last && q[1]; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (q) {
      R.last = q[0]; var c = R.vc; if (!c || R.dead) return;
      if (typeof q[1].pk === 'string') relKey(R, q[1].pk);
      if (R.side === 1 && c !== conn) {   // la réponse du créateur arrive par ici : on abandonne l'essai direct
        if (linked || q[1].t !== 'go' && q[1].t !== 'no') return;
        var old = conn; conn = c; if (old) { try { old.close(); } catch (e) {} }
      }
      if (R.side === 1) onData(q[1]); else c.emit('data', q[1]);
    });
  }
  function relKey(R, pk) {
    R.aes = null;
    try {
      crypto.subtle.importKey('raw', unb64(pk), { name: 'ECDH', namedCurve: 'P-256' }, false, []).then(function (k) {
        return crypto.subtle.deriveKey({ name: 'ECDH', public: k }, R.keys.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      }).then(function (k) { R.aes = k; relPics(R); }).catch(function () {});
    } catch (e) {}
  }
  function relPics(R) {
    if (!R.pics) { R.pics = true; relListen(R, 'image/' + (1 - R.side), function (v) { relShow(R, v); }); }
    clearInterval(R.snapT); R.snapAt = 0; R.snapT = setInterval(function () { relSnap(R); }, 1000);
  }
  function relSnap(R) {
    if (R.dead || !linked || !conn || conn.rel !== R || !R.aes || !cam || document.hidden || R.snapping) return;
    var mine = inMatch && !document.querySelector('.tm-screen.away');
    if (Date.now() - R.snapAt < (mine ? SNAP : SNAP_IDLE)) return;
    var v = R.v = R.v || document.createElement('video'); v.muted = true; v.playsInline = true; attach(v, cam);
    if (!v.videoWidth) return;
    R.snapAt = Date.now(); R.snapping = true;
    var k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'), iv = crypto.getRandomValues(new Uint8Array(12)), fin = function () { R.snapping = false; };
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(function (b) {
      if (!b) { fin(); return; }
      b.arrayBuffer().then(function (a) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, R.aes, a); }).then(function (a) {
        if (R.dead || !cam) return;
        return relPut(R, 'image/' + R.side, { x: b64(iv) + b64(new Uint8Array(a)), t: { '.sv': 'timestamp' } });
      }).then(fin, fin);
    }, 'image/jpeg', 0.55);
  }
  function relShow(R, v) {   // la photo est redessinée dans un flux vidéo : l'écran du match et celui de la caméra l'affichent comme une vidéo
    if (!v || typeof v.x !== 'string') { if (conn && conn.rel === R) setRemote(null); return; }
    if (v.x.charAt(0) === '!') { recRead(R, v); return; }
    if (!R.aes || Date.now() + R.off - v.t > 60000) return;
    var u; try { u = unb64(v.x.slice(16)); } catch (e) { return; }
    crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.x.slice(0, 16)) }, R.aes, u).then(function (a) { return createImageBitmap(new Blob([a], { type: 'image/jpeg' })); }).then(function (im) {
      if (R.dead || !linked || !conn || conn.rel !== R) return;
      var c = R.cv = R.cv || document.createElement('canvas'), first = !R.im; R.im = im;
      if (c.width !== im.width || c.height !== im.height) { c.width = im.width; c.height = im.height; }
      var paint = function () { if (R.im) c.getContext('2d').drawImage(R.im, 0, 0); }; paint();
      if (first) { clearInterval(R.paintT); R.paintT = setInterval(paint, 500); R.flux = c.captureStream(4); }
      if (remote !== R.flux) setRemote(R.flux);
    }).catch(function () {});
  }
  function relStop(R) {
    if (!R || R.dead) return;
    R.dead = true; if (rel === R) rel = null; if (R.vc) R.vc.open = false;
    (R.es || []).forEach(function (s) { s.close(); }); clearInterval(R.snapT); clearInterval(R.paintT); if (R.v) R.v.srcObject = null;
    if (!R.ok) return;
    // Laisse à l'autre le temps de lire le « au revoir », puis efface. Une case reprise entre-temps par une nouvelle liaison est laissée.
    setTimeout(function () {
      R.gone = true; if (rel && rel.base === R.base) return;
      ['relais/', 'image/'].forEach(function (p) { relPut(R, p + R.side, null).catch(function () {}); });
    }, 4000);
  }

  // ---------- Messages reçus : tout est contrôlé, car n'importe qui connaissant le code peut écrire ----------
  function onData(d) {
    if (!d || typeof d !== 'object' || !S) return;
    seen = Date.now();
    if (d.t === 'no' && !linked) {
      var w = { busy: 'Cette partie est déjà complète.', version: 'Les deux téléphones n\'ont pas la même version. Fermez puis rouvrez l\'application sur chacun.' }[d.why] || 'Votre adversaire a refusé la demande.';
      leave(); view = 'home'; show(); say(w, true); draw();
    } else if (d.t === 'go' && !S.host) {
      var n = Array.isArray(d.names) ? d.names.slice(0, 2).map(cleanName) : [], o = d.opts || {};
      if (n.length !== 2 || !n[0] || !n[1] || [301, 501, 701].indexOf(o.game) < 0 || [1, 3, 5, 7].indexOf(o.legs) < 0 || typeof d.token !== 'string' || !/^[A-Z0-9]{24}$/.test(d.token)) return;
      if (S.token !== d.token) { S.token = d.token; S.names = n; S.opts = { game: o.game, dbl: !!o.dbl, legs: o.legs }; S.g = num(d.g); S.fin = false; S.last = null; }
      up();
    } else if (!linked) return;
    else if (d.t === 'st') onState(d);
    else if (d.t === 'vox') voxRecv(d);
    else if (d.t === 'fr') { fr.his = okFrame(d); paintFrames(); }
    else if (d.t === 'cam') { if (!d.on) setRemote(null); }
    else if (d.t === 'bye') {
      voxReset(); gone = true; toast(S.names[1 - me()] + ' a quitté la partie');
      unlink(); if (peer) { var p = peer; peer = null; try { p.destroy(); } catch (e) {} } relStop(rel); paintBar();
    }
  }
  function num(v) { return typeof v === 'number' && v >= 0 && v < 1e6 ? Math.floor(v) : 0; }
  function onState(d) {
    var g = num(d.g);
    if (g < S.g) { sendState(); return; }
    if (g > S.g) { S.g = g; S.fin = false; S.last = null; begin(); sendState(); }
    if (d.cols && Array.isArray(d.cols) && inMatch) {
      var b = d.bull, st = { bn: num(d.bn), bull: b && num(b.leg) < 20 && (b.starter === 0 || b.starter === 1) ? { leg: num(b.leg), starter: b.starter } : null,
        cols: d.cols.slice(0, 9).map(function (c) { return (Array.isArray(c) ? c : []).slice(0, 200).map(function (v) { return typeof v === 'string' && /^\d{1,3}$/.test(v) && +v <= 180 ? v : ''; }); }) };
      P().match.netMerge(st);
      S.last = P().match.netState() || S.last; store();
    }
    if (d.fin) hisFin = true;
    if (hisFin && inMatch && P().match.isOver()) P().match.finish();   // validé par l'adversaire : même résultat ici
  }
  function sendState() { if (S && S.last) send({ t: 'st', g: S.g, fin: S.fin, cols: S.last.cols, bull: S.last.bull, bn: S.last.bn }); else if (S) send({ t: 'st', g: S.g, fin: S.fin }); }
  function changed(st) { if (!S) return; S.last = st; store(); sendState(); viewPaint(); }

  // ---------- Partie ----------
  var cbs = {
    onFinish: function () { inMatch = false; bar = null; viewClose(); if (!S) { voxReset(); return; } S.fin = true; store(); sendState(); hisFin = false; stopCam(); voxPaint(); salon(); },
    onQuit: function () { inMatch = false; voxReset(); bar = null; viewClose(); leave(); }
  };
  function salon() { if (window.PDCSalon) window.PDCSalon.changed(); }
  function begin() {
    hisFin = false; inMatch = true; away = 0; salon();
    if (window.PDCCamera && window.PDCCamera.isOpen()) window.PDCCamera.close();
    if (P().busy()) P().match.drop();
    P().start({ game: S.opts.game, dbl: S.opts.dbl, legs: S.opts.legs, names: S.names, me: me(), first: S.g % 2 }, cbs);
    S.last = P().match.netState(); store(); startCam(); wake();
  }
  function rematch() {
    if (!S) { toast('La partie en ligne est terminée. Créez-en une nouvelle.'); return; }
    if (!linked) { toast('Votre adversaire n\'est plus connecté'); return; }
    S.g++; S.fin = false; begin(); sendState();
  }
  function leave() {
    voxReset(); if (linked) send({ t: 'bye' });
    var p = peer, R = rel; peer = null; clearTimeout(retryT); retryT = null; clearTimeout(relT); relT = null;
    var c = conn; conn = null; linked = false;   // on laisse partir le « au revoir » avant de fermer
    setTimeout(function () { try { if (c) c.close(); } catch (e) {} try { if (p) p.destroy(); } catch (e) {} }, 500);
    conn = null; unlink(); relStop(R); S = null; gone = false; hisFin = false; tries = 0; lset(K_SESS, null); stopCam();
    if (lock) { try { lock.release(); } catch (e) {} lock = null; }
    document.body.classList.remove('net-on'); note(); salon();
  }
  function openGame(host, code, key) {
    inAt = 0; diag = ''; watch();
    S = { key: key || '', code: host ? newCode() : code, host: host, token: '', names: null, opts: opts(), g: 0, fin: false, last: null };
    document.body.classList.add('net-on'); gone = false; tries = 0; msg = 'Connexion…'; msgErr = false;
    view = 'wait'; draw(); startCam(); openPeer(); wake();
  }
  // Défi lancé ou accepté depuis le salon du club.
  function fromSalon(host, code, key, vs) {
    if (!ready()) return '';
    openGame(host, code, key); if (vs) S.vs = vs; view = 'wait'; show();
    return S.code;
  }
  function resume() {
    var s = saved(); if (!s) { draw(); return; }
    S = s; inAt = 0; watch(); document.body.classList.add('net-on'); gone = false; tries = 0; inMatch = true; hisFin = false;
    if (!P().resume(cbs)) { inMatch = false; S = null; lset(K_SESS, null); toast('Cette partie ne peut plus être reprise'); draw(); return; }
    S.last = P().match.netState() || S.last;
    hide(); startCam(); openPeer(); paintBar();
  }

  // ---------- Image ----------
  function startCam() {
    if (cam || !camOn || !S) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { camErr = 'La caméra n\'est pas accessible dans ce navigateur.'; paintBar(); draw(); return; }
    var id = ++camId;
    navigator.mediaDevices.getUserMedia(window.PDCCamera.constraints).then(function (s) {
      if (id !== camId || !S || !camOn) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      cam = s; camErr = '';
      var t = s.getVideoTracks()[0]; try { t.contentHint = 'detail'; } catch (e) {}
      t.addEventListener('ended', function () { if (cam === s) { cam = null; paintBar(); if (!document.hidden) startCam(); } });
      callOut(); paintBar(); self();
    }).catch(function (e) {
      if (id !== camId) return;
      camErr = e && e.name === 'NotAllowedError' ? 'Caméra refusée : la partie marche quand même, sans votre image. Pour l\'autoriser, touchez l\'icône à gauche de l\'adresse, puis Autorisations.' : 'Caméra indisponible : la partie marche quand même, sans votre image.';
      paintBar(); draw();
    });
  }
  function stopCam() { camId++; var s = cam; cam = null; if (s) s.getTracks().forEach(function (t) { t.stop(); }); if (outCall) { try { outCall.close(); } catch (e) {} outCall = null; } }
  function toggleCam() {
    camOn = !camOn; camErr = '';
    if (camOn) startCam(); else { stopCam(); send({ t: 'cam', on: false }); if (rel && rel.ok) relPut(rel, 'image/' + rel.side, null).catch(function () {}); }
    paintBar(); draw();
  }
  function callOut() {
    if (!linked || !cam || !peer || !conn || conn.rel || peer.disconnected) return;
    if (outCall) { try { outCall.close(); } catch (e) {} }
    var k = outCall = peer.call(conn.peer, cam); if (!k) return;
    k.on('error', function () {});
    // 720p, 15 images par seconde et 700 kbit/s au plus : une cible bouge peu et la partie peut se jouer en 4G.
    var n = 0, lim = setInterval(function () {
      if (k !== outCall || ++n > 20) { clearInterval(lim); return; }
      var pc = k.peerConnection, sd = pc && pc.getSenders().filter(function (x) { return x.track; })[0];
      if (!sd || pc.connectionState !== 'connected') return;
      var h = sd.track.getSettings(), q = sd.getParameters(); if (!q.encodings || !q.encodings.length) return;
      q.encodings[0].maxBitrate = 700000; q.encodings[0].maxFramerate = 15; q.encodings[0].scaleResolutionDownBy = Math.max(1, Math.min(h.width || 0, h.height || 0) / 720);
      sd.setParameters(q).catch(function () {}); clearInterval(lim);
    }, 500);
  }
  function onCall(k) {
    if (!linked || !conn || k.peer !== conn.peer) { try { k.close(); } catch (e) {} return; }
    if (k.metadata && k.metadata.vox) { voxIn(k); return; }
    var old = inCall; inCall = k; if (old) { try { old.close(); } catch (e) {} }
    k.on('stream', function (s) { if (k === inCall) setRemote(s); });
    k.on('close', function () { if (k === inCall) { inCall = null; setRemote(null); } });
    k.on('error', function () {});
    k.answer();
  }
  function setRemote(s) { if (!s) fr.his = okFrame({}); remote = s; paintBar(); showRemote(document.getElementById('cm-remote')); }
  function attach(v, s) { if (!v) return; if (v.srcObject !== s) { v.srcObject = s; } if (s) { var p = v.play(); if (p) p.catch(function () {}); } }
  // Écran « Lecture en direct » : l'image de l'adversaire y est ajoutée, avec les boutons du vocal sous l'image.
  function showRemote(v) {
    if (!v) return;
    var w = v.closest('.cm-view'), b = v.closest('.cm-ov');
    if (!b.querySelector('.ol-vox')) {
      w.insertAdjacentElement('afterend', voxBox());
      w.insertAdjacentHTML('beforeend', '<button type="button" class="ol-sw" aria-label="Échanger la grande et la petite image" hidden>⇄</button><button type="button" class="ol-max" hidden>⤢ Cadrer</button>');
      w.querySelector('.ol-sw').addEventListener('click', function () { swap(b.classList.contains('waiting') ? 'w' : 'm'); window.PDCCamera.refresh(); });
      w.querySelector('.ol-max').addEventListener('click', viewOpen);
    }
    voxPaint(); attach(v, remote); paintFrames(); if (window.PDCCamera.isOpen()) window.PDCCamera.refresh();
  }
  // Appelé par camera.js à chaque changement ; répond vrai si la place de l'image a changé.
  function camView(b, waiting, play) {
    var on = !!(S && linked && remote && play), his = on && big[waiting ? 'w' : 'm'] === 'his', old = b.classList.contains('his-big');
    var w = b.querySelector('.cm-remote'), sw = b.querySelector('.ol-sw'), mx = b.querySelector('.ol-max');
    w.classList.toggle('on', on); b.classList.toggle('his-big', his);
    if (sw) { sw.hidden = !on; mx.hidden = !(S && S.names && linked && play); }
    paintFrames(); return old !== his;
  }

  // ---------- Les deux images : laquelle est en grand, et quel cadrage ----------
  // big : c = saisie classique, m = vidéo à mon tour, w = vidéo au tour de l'adversaire. Le cadrage de ma caméra est envoyé :
  // l'adversaire voit ma cible comme je l'ai cadrée. Celui de son image, je peux aussi le changer, sur mon écran seulement.
  var K_BIG = 'pdc_ol_grand', K_FR = 'pdc_ol_cadre', away = 0, big = { c: 'his', m: 'me', w: 'his' }, fr = { me: okFrame({}), his: okFrame({}) }, frT = null, viewEl = null, ro = null;
  try { var b0 = ls(K_BIG) || {}; Object.keys(big).forEach(function (k) { if (b0[k] === 'me' || b0[k] === 'his') big[k] = b0[k]; }); } catch (e) {}
  try { fr.me = okFrame(ls(K_FR) || {}); } catch (e) {}
  function okFrame(d) { var f = function (v, a, b, z) { return typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : z; }; return { z: f(d.z, 1, 5, 1), x: f(d.x, 0, 1, 0.5), y: f(d.y, 0, 1, 0.5) }; }
  function sendFrame() { if (linked) send({ t: 'fr', z: fr.me.z, x: fr.me.x, y: fr.me.y }); }
  function shown(q) { var e = document.querySelector(q); return !!e && e.getClientRects().length > 0; }
  function swap(k) { big[k] = big[k] === 'me' ? 'his' : 'me'; lset(K_BIG, big); }
  function pairHtml() { return '<div class="ol-p" data-p="his"><video class="ol-his" playsinline muted autoplay></video></div><div class="ol-p" data-p="me"><video class="ol-self" playsinline muted autoplay></video></div><div class="ol-none"></div><button type="button" class="ol-sw" aria-label="Échanger la grande et la petite image">⇄</button>'; }
  function pairPaint(box) {
    var me1 = !!cam && (big.c === 'me' || !remote && !!viewEl && box === viewEl.querySelector('.ol-stage')), o = S.names[1 - me()], n = box.querySelector('.ol-none');
    attach(box.querySelector('.ol-his'), remote); attach(box.querySelector('.ol-self'), cam);
    [].forEach.call(box.querySelectorAll('.ol-p'), function (p) { var m = p.dataset.p === 'me'; p.classList.toggle('lg', m === me1); p.classList.toggle('sm', m !== me1); p.hidden = !(m ? cam : remote); });
    n.hidden = me1 || !!remote; n.textContent = linked ? o + ' n\'envoie pas d\'image' : '';
    box.querySelector('.ol-sw').hidden = !cam || !remote;
    return me1 ? 'me' : 'his';
  }
  // Taille affichée : zoom 1 = image entière ; ensuite, un carré de plus en plus petit autour du centre choisi, quelle que soit la forme du cadre.
  function geo(v, f) {
    var b = v.parentNode, W = b.clientWidth, H = b.clientHeight, w = v.videoWidth, h = v.videoHeight; if (!W || !H || !w || !h) return null;
    var fit = Math.min(W / w, H / h), s = fit + (Math.min(W, H) / Math.min(w, h) * f.z - fit) * Math.min(1, (f.z - 1) * 2);
    var lim = function (c, q, Q) { var m = Math.max(0, (q * s - Q) / 2); return Math.max(-m, Math.min(m, (0.5 - c) * q * s)); };
    return { s: s, k: s / fit, w: w, h: h, dx: lim(f.x, w, W), dy: lim(f.y, h, H) };
  }
  function frame(v, f) {
    if (!v) return;
    if (!v._ol) { v._ol = true; v.addEventListener('resize', paintFrames); v.addEventListener('loadedmetadata', paintFrames); if (window.ResizeObserver) { ro = ro || new ResizeObserver(paintFrames); ro.observe(v.parentNode); } }
    var g = geo(v, f); v.style.transform = g && f.z > 1 ? 'translate(' + g.dx.toFixed(1) + 'px,' + g.dy.toFixed(1) + 'px) scale(' + g.k.toFixed(4) + ')' : '';
  }
  function paintFrames() {
    [].forEach.call(document.querySelectorAll('.ol-his, #cm-remote'), function (v) { frame(v, fr.his); });
    [].forEach.call(document.querySelectorAll('.ol-self'), function (v) { frame(v, fr.me); });
  }
  function viewOpen() {
    if (!S || !S.names) return;
    if (!viewEl) {
      viewEl = document.createElement('div'); viewEl.className = 'ol-ov ol-view'; viewEl.setAttribute('role', 'dialog'); viewEl.setAttribute('aria-modal', 'true'); viewEl.setAttribute('aria-label', 'Les deux images');
      viewEl.innerHTML = '<div class="ol-vh"><button type="button" class="tool-btn" data-a="close">✕ Fermer</button><b></b></div><div class="ol-stage">' + pairHtml() + '</div><div class="ol-vp"><div class="ol-vt"></div>' +
        '<label class="ol-vz">Zoom <input type="range" min="1" max="5" step="0.05"></label><div class="ol-two"><button type="button" class="tool-btn" data-a="reset">Image entière</button><button type="button" class="tool-btn" data-a="cam"></button></div></div>';
      viewEl.querySelector('.ol-vp').appendChild(voxBox()); document.body.appendChild(viewEl);
      viewEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-a]'), a = b && b.dataset.a;
        if (a === 'close') viewClose(); else if (a === 'reset') reframe({}); else if (a === 'cam') toggleCam();
        else if (e.target.closest('.ol-sw')) { swap('c'); paintBar(); }
      });
      viewEl.querySelector('input').addEventListener('input', function (e) { var f = fr[viewWho()]; reframe({ z: parseFloat(e.target.value), x: f.x, y: f.y }); });
      gestures(viewEl.querySelector('.ol-stage'));
    }
    viewEl.classList.add('show'); paintBar();
  }
  function viewClose() { if (viewEl) viewEl.classList.remove('show'); }
  function viewWho() { return viewEl.dataset.who === 'me' ? 'me' : 'his'; }
  function reframe(f) {
    var w = viewWho(); fr[w] = okFrame(f); paintFrames(); viewEl.querySelector('input').value = fr[w].z;
    if (w === 'me') { lset(K_FR, fr.me); if (!frT) frT = setTimeout(function () { frT = null; sendFrame(); }, 400); }
  }
  function gestures(el) {   // un doigt déplace, deux doigts zooment
    var pts = {}, st = null;
    var start = function () { var k = Object.keys(pts), f = fr[viewWho()], a = pts[k[0]], b = pts[k[1]]; st = a ? { n: k.length, f: f, x: b ? (a.x + b.x) / 2 : a.x, y: b ? (a.y + b.y) / 2 : a.y, d: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 } : null; };
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; pts[e.pointerId] = { x: e.clientX, y: e.clientY }; try { el.setPointerCapture(e.pointerId); } catch (er) {} start(); });
    el.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId] || !st) return; pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]], z = st.f.z, v = el.querySelector('.ol-p.lg video');
      if (b && st.d > 0) z = okFrame({ z: st.f.z * Math.hypot(a.x - b.x, a.y - b.y) / st.d }).z;
      var g = v && geo(v, { z: z, x: st.f.x, y: st.f.y }); if (!g) return;
      var x = b ? (a.x + b.x) / 2 : a.x, y = b ? (a.y + b.y) / 2 : a.y, W = v.parentNode.clientWidth, H = v.parentNode.clientHeight, sw = g.w * g.s, sh = g.h * g.s;
      var cl = function (dx, q, Q) { var m = Math.max(0, (q - Q) / 2); return 0.5 - Math.max(-m, Math.min(m, dx)) / q; };   // le centre gardé est celui qu'on voit : pas de course morte au bord
      reframe({ z: z, x: cl(g.dx + x - st.x, sw, W), y: cl(g.dy + y - st.y, sh, H) });
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { el.addEventListener(n, function (e) { if (pts[e.pointerId]) { delete pts[e.pointerId]; start(); } }); });
  }
  function viewPaint() {
    if (!viewEl || !viewEl.classList.contains('show')) return;
    if (!S || !S.names) { viewClose(); return; }
    var o = S.names[1 - me()], w = viewEl.dataset.who = pairPaint(viewEl.querySelector('.ol-stage'));
    viewEl.querySelector('b').textContent = gone ? o + ' a quitté la partie' : (document.querySelector('.tm-screen.away') ? 'À ' + o + ' de lancer' : 'À vous de lancer');
    viewEl.querySelector('.ol-vt').innerHTML = w === 'me' ? '<b>Ma caméra.</b> Glissez l\'image et zoomez : ' + esc(o) + ' voit votre cible avec ce cadrage.' : '<b>Image de ' + esc(o) + '.</b> Glissez l\'image et zoomez : cela ne change que votre écran.';
    viewEl.querySelector('input').value = fr[w].z; viewEl.querySelector('[data-a=cam]').textContent = camOn ? 'Couper ma caméra' : 'Montrer ma cible';
  }
  // Page du résultat : on reste en ligne, donc on peut continuer à parler.
  function paintEnd() {
    var e = document.querySelector('.ol-end'); if (!e) return;
    if (!e.firstChild) { e.innerHTML = '<div class="ol-line"><span></span></div>'; e.appendChild(voxBox()); }
    var on = !!(S && S.names && S.fin); e.hidden = !on; if (!on) return;
    var o = S.names[1 - me()], l = e.querySelector('.ol-line span');
    l.className = linked ? '' : 'bad'; l.textContent = gone ? o + ' a quitté la partie' : linked ? '● Toujours en ligne avec ' + o + '. Le vocal se ferme quand vous quittez cette page.' : 'Liaison coupée, reconnexion…';
  }
  function wake() { try { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').then(function (l) { if (S) lock = l; else l.release(); }, function () {}); } catch (e) {} }

  // ---------- Vocal : seulement si les deux joueurs ont dit oui, pendant le match ----------
  // Liaison directe : les deux micros sont ouverts, chacun peut couper le sien. Passage par la base du club : pas de vocal en direct, mais des
  // messages parlés de 15 secondes au plus, chiffrés comme les photos. Le micro n'est ouvert que lorsqu'il sert et se tait pendant les annonces.
  var vox = { me: false, his: false, mute: false, hisMute: false, mic: null, id: 0, out: null, inc: null, err: '', rec: null, timer: null, quiet: 0, since: 0, el: null, queue: [] }, REC_MS = 15000;
  function voxOn() { return !!(linked && conn && S && S.names && vox.me && vox.his); }
  function voxLive() { return voxOn() && !conn.rel; }
  function voxTell(sync) { send({ t: 'vox', on: vox.me, mute: vox.mute, sync: !!sync }); }
  function voxStart() { vox.err = ''; vox.me = true; vox.mute = false; voxTell(); voxSync(); }
  function voxEnd(why) { vox.me = vox.his = vox.mute = vox.hisMute = false; vox.err = why || ''; voxTell(); voxSync(); }
  function voxReset() { vox.me = vox.his = vox.mute = vox.hisMute = false; vox.err = ''; voxSync(); }
  function voxRecv(d) {
    var o = S.names[1 - me()], was = vox.his;
    vox.his = d.on === true; vox.hisMute = d.mute === true;
    if (vox.his) { vox.err = ''; if (!was && !vox.me) { try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) {} } }
    else if (vox.me && (was || !d.sync)) { vox.me = false; vox.err = was ? o + ' a arrêté le vocal.' : o + ' ne souhaite pas parler pour l\'instant.'; voxTell(); }
    voxSync();
  }
  function micOpen() {
    if (vox.mic) return Promise.resolve(vox.mic);
    var id = ++vox.id, md = navigator.mediaDevices;
    return (md && md.getUserMedia ? md.getUserMedia({ video: false, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }) : Promise.reject(new Error('micro'))).then(function (s) {
      if (id !== vox.id || !voxOn()) { s.getTracks().forEach(function (t) { t.stop(); }); return null; }
      vox.mic = s; gate();
      s.getAudioTracks()[0].addEventListener('ended', function () { if (vox.mic === s) { micStop(); voxEnd('Le micro s\'est arrêté.'); } });
      return s;
    }, function (e) {
      if (id !== vox.id) return null;
      voxEnd(e && e.name === 'NotAllowedError' ? 'Micro refusé. Pour l\'autoriser : ' + (/Android/.test(navigator.userAgent) ? 'Paramètres d\'Android, Applications, Chrome, Autorisations, Micro.' : 'réglages de l\'appareil, puis le navigateur, puis Micro.') : 'Micro indisponible sur cet appareil.');
      return null;
    });
  }
  function micStop() { vox.id++; var s = vox.mic; vox.mic = null; if (s) s.getTracks().forEach(function (t) { t.stop(); }); }
  function voxHang() {
    var a = vox.out, b = vox.inc; vox.out = vox.inc = null;
    [a, b].forEach(function (k) { if (k) { try { k.close(); } catch (e) {} } });
    if (vox.el) { vox.el.srcObject = null; vox.el = null; }
  }
  function voxSync() {
    if (!voxOn()) { recStop(false); voxHang(); micStop(); clearInterval(vox.timer); vox.timer = null; vox.queue = []; if (vox.play) { vox.play.pause(); vox.play = null; } }
    else {
      if (!vox.timer) vox.timer = setInterval(gate, 80);
      if (conn.rel) { voxHang(); if (!vox.rec) micStop(); }
      else { recStop(false); if (!vox.mic) { if (!vox.opening) { vox.opening = true; micOpen().then(function (s) { vox.opening = false; if (s || voxLive()) voxSync(); }); } } else if (!vox.out) voxCall(); }
    }
    voxPaint();
  }
  function voxCall() {
    if (!peer || peer.disconnected) return;   // repris quand la liaison avec le serveur revient
    var k = vox.out = peer.call(conn.peer, vox.mic, { metadata: { vox: 1 } }); if (!k) { vox.out = null; return; }
    k.on('error', function () {});
    k.on('close', function () { if (k === vox.out) { vox.out = null; setTimeout(function () { if (voxLive()) voxSync(); }, 2000); } });
  }
  function voxIn(k) {
    if (!voxLive()) { try { k.close(); } catch (e) {} return; }
    var old = vox.inc; vox.inc = k; if (old) { try { old.close(); } catch (e) {} }
    k.on('stream', function (s) {
      if (k !== vox.inc) return;
      var a = vox.el = vox.el || new Audio(); a.autoplay = true;
      if (a.srcObject !== s) { a.srcObject = s; var p = a.play(); if (p) p.catch(function () {}); }
      voxPaint();
    });
    k.on('close', function () { if (k === vox.inc) { vox.inc = null; if (vox.el) { vox.el.srcObject = null; vox.el = null; } voxPaint(); } });
    k.on('error', function () {});
    k.answer();
  }
  // Pendant une annonce (Julie ou la voix du téléphone), le micro se tait et l'adversaire est entendu moins fort : l'annonce ne lui est pas renvoyée.
  // Au-delà de 8 secondes d'affilée, on n'y croit plus : certains téléphones oublient de signaler la fin d'une annonce.
  function gate() {
    var t = Date.now(), sp = false;
    try { sp = !!(window.PDCVoix && window.PDCVoix.busy && window.PDCVoix.busy()) || !!(window.speechSynthesis && window.speechSynthesis.speaking); } catch (e) {}
    if (!sp) vox.since = 0; else { if (!vox.since) vox.since = t; if (t - vox.since < 8000) vox.quiet = t + 250; }
    var q = t < vox.quiet, on = !q && !document.hidden && (!!vox.rec || !vox.mute);
    if (vox.mic) vox.mic.getAudioTracks().forEach(function (k) { if (k.enabled !== on) k.enabled = on; });
    [vox.el, vox.play].forEach(function (a) { if (a) a.volume = q ? 0.25 : 1; });
  }
  // Messages parlés
  function recStart() {
    if (vox.rec || !voxOn() || !conn.rel || !conn.rel.aes) return;
    var type = window.MediaRecorder && ['audio/webm;codecs=opus', 'audio/mp4'].filter(function (m) { return MediaRecorder.isTypeSupported(m); })[0];
    if (!type) { toast('Ce navigateur ne permet pas d\'enregistrer un message'); return; }
    var q = vox.rec = { R: conn.rel, parts: [], t: 0 }; voxPaint();
    micOpen().then(function (s) {
      if (vox.rec !== q) { if (!vox.rec) micStop(); return; }
      if (!s) { vox.rec = null; voxPaint(); return; }
      var m; try { m = q.m = new MediaRecorder(s, { mimeType: type, audioBitsPerSecond: 16000 }); } catch (e) { vox.rec = null; micStop(); toast('Enregistrement impossible sur cet appareil'); voxPaint(); return; }
      m.ondataavailable = function (e) { if (e.data && e.data.size) q.parts.push(e.data); };
      m.onstop = function () { if (q.send) recSend(q.R, new Blob(q.parts), type); };
      m.start(); q.t = Date.now(); gate(); voxPaint();
      q.tick = setInterval(function () { if (Date.now() - q.t >= REC_MS) recStop(true); else voxPaint(); }, 1000);
    });
  }
  function recStop(sendIt) {
    var q = vox.rec; if (!q) return;
    vox.rec = null; clearInterval(q.tick); q.send = sendIt && q.t && Date.now() - q.t > 400;
    if (q.m && q.m.state !== 'inactive') q.m.stop();
    micStop(); voxPaint();
  }
  function recSend(R, blob, type) {   // même case que la photo : un message la remplace, et la photo suivante attend quelques secondes
    var iv = crypto.getRandomValues(new Uint8Array(12)), tries = 0;
    var go = function () {
      if (R.dead || !R.aes || !voxOn()) return;
      if (R.snapping) { if (++tries < 50) setTimeout(go, 100); return; }
      R.snapping = true; R.snapAt = Date.now();
      blob.arrayBuffer().then(function (a) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, R.aes, a); }).then(function (a) {
        var x = '!' + (type.indexOf('mp4') > 0 ? 'm' : 'w') + b64(iv) + b64(new Uint8Array(a)); if (x.length > 150000) throw new Error('long');
        return relPut(R, 'image/' + R.side, { x: x, t: { '.sv': 'timestamp' } });
      }).then(function () { R.snapping = false; R.snapAt = Date.now(); toast('Message envoyé'); }, function () { R.snapping = false; toast('Message non envoyé'); });
    };
    go();
  }
  function recRead(R, v) {
    var iv = v.x.slice(2, 18), type = v.x.charAt(1) === 'm' ? 'audio/mp4' : 'audio/webm';
    if (R.lastVox === iv || !R.aes || !voxOn() || Date.now() + R.off - v.t > 60000) return;
    R.lastVox = iv; var u; try { u = [unb64(iv), unb64(v.x.slice(18))]; } catch (e) { return; }
    crypto.subtle.decrypt({ name: 'AES-GCM', iv: u[0] }, R.aes, u[1]).then(function (a) { if (!voxOn()) return; vox.queue.push(new Blob([a], { type: type })); recNext(); }).catch(function () {});
  }
  function recNext() {
    if (vox.play || !vox.queue.length) return;
    var url = URL.createObjectURL(vox.queue.shift()), a = vox.play = new Audio(url), end = function () { URL.revokeObjectURL(url); if (vox.play === a) { vox.play = null; voxPaint(); recNext(); } };
    a.onended = a.onerror = end; gate(); var p = a.play(); if (p) p.catch(end); voxPaint();
  }
  function voxHtml() {
    var o = esc(S.names[1 - me()]), b = function (a, t, c) { return '<button type="button" data-x="' + a + '"' + (c ? ' class="' + c + '"' : '') + '>' + t + '</button>'; };
    if (vox.his && !vox.me) return '<span role="alert"><b>' + o + '</b> propose de parler à la voix.</span>' + b('yes', 'Accepter', 'go') + b('no', 'Refuser');
    if (vox.me && !vox.his) return '<span>En attente de l\'accord de ' + o + '…</span>' + b('stop', 'Annuler');
    if (!voxOn()) return (vox.err ? '<span>' + esc(vox.err) + '</span>' : '') + b('ask', 'Parler avec ' + o);
    if (conn.rel) {
      if (vox.rec) return '<span class="rec">' + (vox.rec.t ? '● Enregistrement, ' + Math.max(0, Math.ceil((REC_MS - Date.now() + vox.rec.t) / 1000)) + ' s' : 'Ouverture du micro…') + '</span>' + b('send', 'Envoyer', 'go') + b('drop', 'Annuler');
      return '<span>' + (vox.play ? o + ' vous parle…' : 'Vocal en direct impossible sur ce réseau : messages parlés.') + '</span>' + b('rec', 'Parler', 'go') + b('stop', 'Arrêter');
    }
    return '<span' + (vox.mute ? '' : ' class="rec"') + '>' + (!vox.inc || !vox.out ? 'Ouverture du vocal…' : (vox.mute ? 'Votre micro est coupé' : '● Votre micro est ouvert') + (vox.hisMute ? ' · ' + o + ' a coupé le sien' : '')) + '</span>' + b('mute', vox.mute ? 'Rouvrir mon micro' : 'Couper mon micro') + b('stop', 'Arrêter');
  }
  function voxPaint() {
    paintEnd(); var h = S && S.names && linked ? voxHtml() : '';
    document.querySelectorAll('.ol-vox').forEach(function (e) { if (e._h !== h) { e._h = h; e.innerHTML = h; } e.hidden = !h; });
  }
  function voxBox() {
    var e = document.createElement('div'); e.className = 'ol-vox'; e.hidden = true;
    ['pointerdown', 'pointerup', 'touchstart'].forEach(function (k) { e.addEventListener(k, function (v) { v.stopPropagation(); }, { passive: true }); });
    e.addEventListener('click', function (v) {
      v.stopPropagation(); var b = v.target.closest('[data-x]'); if (!b || !S || !linked) return; var a = b.dataset.x;
      if (a === 'ask' || a === 'yes') voxStart();
      else if (a === 'no' || a === 'stop') voxEnd();
      else if (a === 'mute') { vox.mute = !vox.mute; gate(); voxTell(); voxPaint(); }
      else if (a === 'rec') recStart();
      else if (a === 'send' || a === 'drop') recStop(a === 'send');
    });
    return e;
  }

  // ---------- Bandeau du match ----------
  function mountBar(el) {
    bar = el; if (!bar) return;
    bar.innerHTML = '<div class="ol-vid">' + pairHtml() + '<button type="button" class="ol-max">⤢ <i>Agrandir, cadrer</i></button></div>' +
      '<div class="ol-line"><span></span><button type="button"></button></div>';
    bar.querySelector('.ol-line button').addEventListener('click', toggleCam);
    bar.querySelector('.ol-vid').addEventListener('click', function (e) { if (e.target.closest('.ol-sw')) { swap('c'); paintBar(); } else viewOpen(); });
    bar.appendChild(voxBox()); paintBar();
  }
  function paintBar() {
    voxPaint(); viewPaint(); paintFrames();
    if (!bar || !S || !S.names) return;
    var o = S.names[1 - me()], l = bar.querySelector('.ol-line span');
    pairPaint(bar.querySelector('.ol-vid')); paintFrames();
    l.className = linked ? '' : 'bad';
    l.textContent = gone ? o + ' a quitté la partie' : (linked ? (camErr || '● En ligne avec ' + o + (conn && conn.rel ? ' · une photo toutes les ' + SNAP / 1000 + ' secondes' : '')) : 'Liaison coupée, reconnexion… Les scores sont gardés.');
    bar.querySelector('.ol-line button').textContent = camOn ? 'Couper ma caméra' : 'Montrer ma cible';
  }

  // ---------- Écran d'accueil de la partie en ligne ----------
  function say(t, err) { msg = t; msgErr = !!err; if (!asking || view === 'wait') draw(); }
  function retry() { msgErr = false; tries = 0; inAt = 0; say(S.host ? (S.vs ? 'En attente de ' + S.vs + '…' : 'En attente de votre adversaire…') : 'Nouvelle recherche…'); refresh(); }
  function build() {
    if (ov) return;
    ov = document.createElement('div'); ov.className = 'ol-ov'; ov.id = 'ol-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Jouer en ligne');
    document.body.appendChild(ov);
    ov.addEventListener('click', onClick);
    ov.addEventListener('input', function (e) { if (e.target.id === 'ol-name') lset(K_NAME, e.target.value); else if (e.target.id === 'ol-codein') { var c = findCode(e.target.value); if (c && e.target.value !== c) e.target.value = c; } });
    ov.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'ol-codein') join(); });
  }
  function show() { build(); ov.classList.add('show'); draw(); }
  function hide() { if (ov) ov.classList.remove('show'); }
  function link() { return location.href.split(/[?#]/)[0] + '#partie=' + S.code; }
  function tiles(k, list, cur, cls) { return '<div class="opt-grid ' + cls + '">' + list.map(function (q) { return '<button type="button" class="opt' + (cur === q[0] ? ' on' : '') + '" data-o="' + k + '" data-v="' + q[0] + '"><b>' + q[1] + '</b><span>' + q[2] + '</span></button>'; }).join('') + '</div>'; }
  function copy(t, done) {
    var no = function () { toast('Copie impossible sur ce téléphone'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(done); }, no); else no();
  }
  function inviteHtml() {
    return '<div class="pg-label">Code de la partie</div><button type="button" class="ol-code" data-a="copycode" aria-label="Copier le code ' + S.code.split('').join(' ') + '">' + S.code + '<small>Toucher pour copier</small></button>' +
      '<button type="button" class="pg-go" style="margin-top:0" data-a="share">Envoyer l\'invitation</button><div class="ol-two"><button type="button" class="tool-btn" data-a="copylink">Copier le lien</button>' +
      (window.PDCSalon && window.PDCSalon.ready() ? '<button type="button" class="tool-btn" data-a="tosalon"' + (S.posted ? ' disabled' : '') + '>' + (S.posted ? '✓ Proposée au salon' : 'Proposer au salon') + '</button>' : '') + '</div>';
  }
  function draw() {
    if (!ov || !ov.classList.contains('show')) return;
    var h = '<button type="button" class="tool-btn ol-close" data-a="close">✕ Fermer</button><div class="pg-eyebrow">Essai</div><h2 class="pg-title">Jouer en ligne</h2>', o = opts();
    if (view === 'wait' && S) {
      if (S.host && !S.vs) h += inviteHtml();
      if (asking) h += '<div class="ol-stat ask" id="ol-stat"><b>' + esc(asking.name) + '</b> veut jouer avec vous.' + (camOn ? ' Votre caméra lui sera montrée.' : '') + '<div class="ol-two"><button type="button" class="tool-btn primary" data-a="yes">Accepter</button><button type="button" class="tool-btn" data-a="no">Refuser</button></div></div>';
      else h += '<div class="ol-stat' + (msgErr ? ' err' : '') + '" id="ol-stat" role="status">' + esc(msg) + (msgErr && diag ? '<small class="ol-diag">' + esc(diag) + '</small>' : '') + '</div>' + (msgErr ? '<button type="button" class="pg-go" style="margin-top:0" data-a="retry">Réessayer maintenant</button>' : '');
      if (S.host && S.vs && !asking) h += '<div class="pg-hint">La partie démarre toute seule dès que ' + esc(S.vs) + ' touche « Jouer ». Aucun code à donner.</div><button type="button" class="tool-btn pg-add" data-a="nolonger">Pas de réponse ? Envoyer un lien</button>';
      h += '<div class="pg-label">Votre cible</div>' + (camOn && !camErr ? '<div class="ol-prev"><video id="ol-self" playsinline muted autoplay></video></div>' : '') +
        '<div class="pg-hint">' + (camErr ? esc(camErr) : 'Posez le téléphone sur un support stable, la cible entière à l\'image. Votre adversaire la verra pendant la partie. Le micro reste fermé : vous pourrez proposer de parler une fois la partie lancée. Le Wi-Fi est conseillé.') + '</div>' +
        '<button type="button" class="tool-btn pg-add" data-a="cam">' + (camOn ? 'Jouer sans montrer ma cible' : 'Montrer ma cible') + '</button>';
    } else {
      var r = saved(), ro = []; try { ro = window.PDCRoster.getAll(); } catch (e) {}
      if (msg) h += '<div class="ol-stat' + (msgErr ? ' err' : '') + '" id="ol-stat" role="status">' + esc(msg) + '</div>';
      if (r) h += '<div class="pg-resume"><div><b>Partie en cours</b><span>' + esc(r.names[0]) + ' contre ' + esc(r.names[1]) + '</span></div><button type="button" class="tool-btn primary" data-a="resume">Reprendre</button></div>';
      if (pend.length === 6 && name()) h += '<button type="button" class="pg-go" style="margin-top:0" data-a="joinnow">Rejoindre la partie ' + esc(pend) + '</button>';
      h += '<div class="pg-label">Votre nom</div><input class="text-field" id="ol-name" type="text" maxlength="14" autocomplete="off" placeholder="Prénom ou pseudo" aria-label="Votre nom" value="' + esc(name()) + '">' +
        (ro.length ? '<div class="chip-row" style="margin-top:8px">' + ro.slice(0, 40).map(function (x) { return '<button type="button" class="pick-chip" data-n="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>' : '') +
        '<div class="pg-label">Rejoindre une partie</div><div class="ol-join"><input class="text-field" id="ol-codein" type="text" maxlength="400" autocomplete="off" autocapitalize="characters" placeholder="Code ou lien" aria-label="Code ou lien de la partie" value="' + esc(pend) + '"><button type="button" class="tool-btn primary" data-a="join">Rejoindre</button></div><button type="button" class="tool-btn pg-add" style="margin-top:8px" data-a="paste">Coller le code ou le lien reçu</button>' +
        '<div class="pg-label">Ou créer une partie</div>' + tiles('game', [[501, '501', 'Référence du club'], [301, '301', 'Partie rapide'], [701, '701', 'Longue partie']], o.game, 'g3') +
        '<div style="height:8px"></div>' + tiles('dbl', [[1, 'Double', 'Sortie sur un double'], [0, 'Simple', 'N\'importe quelle case']], o.dbl ? 1 : 0, 'g2') +
        '<div style="height:8px"></div>' + tiles('legs', [[1, '1', 'Sèche'], [3, '3', 'Meilleur de 3'], [5, '5', 'Meilleur de 5'], [7, '7', 'Meilleur de 7']], o.legs, 'g4') +
        '<button type="button" class="pg-go" data-a="create">Créer la partie</button>';
    }
    var st = ov.scrollTop; ov.innerHTML = '<div class="ol-in">' + h + '</div>'; ov.scrollTop = st; self();
  }
  function self() { attach(document.getElementById('ol-self'), cam); }
  var pend = '';
  function ready() {
    if (!name()) { toast('Indiquez votre nom'); var i = document.getElementById('ol-name'); if (i) i.focus(); return false; }
    if (P().busy()) { toast('Terminez ou quittez d\'abord la partie en cours'); return false; }
    return true;
  }
  // Vérifie, demande s'il faut abandonner une partie en ligne restée ouverte, puis lance fn
  function sure(fn) {
    if (!ready()) return;
    var r = saved(), go = function () { lset(K_SESS, null); fn(); };
    if (!r) { go(); return; }
    pdcAsk('Abandonner la partie en ligne en cours contre ' + r.names[r.host ? 1 : 0] + ' ?', { ok: 'Abandonner', no: 'Garder la partie', danger: true }).then(function (oui) { if (oui && !S && !P().busy()) go(); });
  }
  function join() {
    var c = cleanCode(document.getElementById('ol-codein').value); pend = c;
    if (c.length !== 6) { toast('Le code compte 6 caractères'); return; }
    sure(function () { openGame(false, c); });
  }
  function paste() {
    var no = function () { toast('Restez appuyé dans la case, puis touchez « Coller »'); var i = document.getElementById('ol-codein'); if (i) i.focus(); };
    if (!navigator.clipboard || !navigator.clipboard.readText) { no(); return; }
    navigator.clipboard.readText().then(function (t) {
      var c = findCode(t); if (!c) { toast('Pas de code de partie dans ce que vous avez copié'); return; }
      pend = c; draw();
    }, no);
  }
  function onClick(e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.n) { lset(K_NAME, b.dataset.n); document.getElementById('ol-name').value = name(); return; }
    if (b.dataset.o) { var o = opts(), v = parseInt(b.dataset.v, 10); o[b.dataset.o] = b.dataset.o === 'dbl' ? v === 1 : v; lset(K_OPTS, o); keepCode(); draw(); return; }
    var a = b.dataset.a;
    if (a === 'close') { if (S && view === 'wait') { leave(); view = 'home'; msg = ''; } pend = ''; hide(); }
    else if (a === 'create') sure(function () { openGame(true); });
    else if (a === 'join') join();
    else if (a === 'joinnow') { var pc = pend; sure(function () { openGame(false, pc); }); }
    else if (a === 'paste') paste();
    else if (a === 'copycode') copy(S.code, 'Code copié');
    else if (a === 'copylink') copy(link(), 'Lien copié');
    else if (a === 'nolonger') { S.vs = ''; say('Partie ouverte. En attente de votre adversaire…'); draw(); }
    else if (a === 'tosalon') { S.posted = true; draw(); window.PDCSalon.say('Je propose une partie en ' + S.opts.game + ', code ' + S.code).catch(function () { if (S) S.posted = false; draw(); toast('Message non envoyé'); }); }
    else if (a === 'resume') { if (P().busy()) toast('Terminez ou quittez d\'abord la partie en cours'); else resume(); }
    else if (a === 'yes' || a === 'no') answer(a === 'yes');
    else if (a === 'retry') retry();
    else if (a === 'cam') toggleCam();
    else if (a === 'share') share();
  }
  function keepCode() { var i = document.getElementById('ol-codein'); if (i) pend = cleanCode(i.value); }
  function share() {
    var t = name() + ' vous invite à une partie de fléchettes en ligne (' + S.opts.game + '). Code : ' + S.code, u = link();
    if (navigator.share) { navigator.share({ title: 'Fléchettes PDC', text: t, url: u }).catch(function () {}); return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(t + '\n' + u), '_blank', 'noopener');
  }
  function openHome(code) {
    if (inMatch) { window.PDCNav.show('play'); return; }
    if (S && S.names) leave();   // partie terminée, encore reliée
    if (code) pend = code;
    if (!S) { view = 'home'; msg = code && !name() ? 'Indiquez votre nom, puis touchez « Rejoindre ».' : ''; msgErr = false; }
    show();
  }
  function note() { var n = document.getElementById('home-online-note'); if (n) n.textContent = saved() ? 'Partie en cours : reprendre' : ''; }
  function fromLink() {
    var m = /[#&]partie=([A-Za-z0-9]{6})/.exec(location.hash); if (!m) return;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    if (!S) openHome(cleanCode(m[1]));
  }
  document.addEventListener('visibilitychange', function () {
    if (vox.rec && document.hidden) recStop(false); else if (vox.mic) gate();   // micro muet dès que l'application n'est plus à l'écran
    if (document.hidden) { hidAt = Date.now(); return; }
    if (!S) return;
    wake(); if (camOn && (!cam || cam.getVideoTracks()[0].readyState === 'ended')) { cam = null; startCam(); }
    if (!linked && !gone && hidAt && Date.now() - hidAt > 4000) { inAt = 0; refresh(); } else if (!linked && !gone && peer) again(300);
  });
  window.addEventListener('online', function () { inAt = 0; refresh(); });
  // Quitter la page du résultat termine la liaison : une revanche ne doit pas rallumer la caméra de quelqu'un parti ailleurs.
  document.addEventListener('click', function (e) { if (S && S.fin && !inMatch && e.target.closest && e.target.closest('#bottom-nav button, [data-go]')) leave(); }, true);
  window.addEventListener('hashchange', fromLink);
  window.PDCOnline = {
    host: function (key, vs) { return fromSalon(true, '', key, vs); }, join: function (code, key, vs) { return fromSalon(false, code, key, vs); },
    accepted: function () { if (S && S.host && !linked && !S.yes) { S.yes = true; if (!msgErr) say(S.vs + ' a accepté. Liaison en cours…'); setTimeout(function () { if (!inAt) refresh(); }, 5000); } },
    sure: sure, findCode: findCode, openWith: function (code) { openHome(code); }, status: function () { return inMatch ? 'match' : (S ? (S.names ? 'fin' : 'wait') : ''); }, name: name, setName: function (n) { lset(K_NAME, cleanName(n)); }, game: function () { return opts().game; },
    changed: changed, mountBar: mountBar, rematch: rematch, leave: function () { leave(); hide(); }, showRemote: showRemote, camView: camView, changeCam: function () { if (S && cam) { stopCam(); startCam(); } }, camStream: function () { return S && camOn ? cam : null; } };
  function init() { var t = document.getElementById('home-online'); if (t) t.addEventListener('click', function () { openHome(''); }); note(); fromLink(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
