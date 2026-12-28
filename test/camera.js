/* LECTURE EN DIRECT (copie de test) — écran caméra : calibrage, suivi des lancers, corrections, envoi du total dans le match.
   Les calculs sont dans vision.js. Les images ne quittent pas le téléphone, sauf dans deux cas :
   la case « Envoyer mes essais » est cochée (dossier Drive du club), ou une partie en ligne est en cours (enligne.js, l'adversaire voit la cible). */
(function () {
  'use strict';
  var V = window.PDCVision;
  var K_CAL = 'pdc_cam_calib', K_AUTO = 'pdc_cam_auto', K_STAT = 'pdc_cam_stats', K_ZOOM = 'pdc_cam_zoom';
  var TICK = 110, HANDLES = [[0, -170, '20'], [170, 0, '6'], [0, 170, '3'], [-170, 0, '11']];
  var CAM = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } };
  var box = null, video = null, stream = null, track = null, timer = null, lock = null, api = null, isOpen = false, session = 0;
  var H = null, tracker = null, darts = [], mode = 'calib', drag = -1, zoom = 1, last = null, busy = false, editIdx = -1, editMult = 1, visitClosed = false, waiting = false, starting = false, byHand = false, liveT = null, tapT = null, tapI = -1;
  var cvF = document.createElement('canvas'), cvS = document.createElement('canvas'), roi = null;

  function $(id) { return document.getElementById(id); }
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function auto() { return ls(K_AUTO) !== '0'; }
  function stats() { try { var s = JSON.parse(ls(K_STAT)); if (s && s.n >= 0) return s; } catch (e) {} return { n: 0, c: 0 }; }
  function stat(dn, dc) { var s = stats(); s.n = Math.max(0, s.n + dn); s.c = Math.max(0, s.c + dc); lset(K_STAT, JSON.stringify(s)); }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  // ---------- Écran ----------
  function build() {
    if (box) return;
    box = document.createElement('div');
    box.className = 'cm-ov'; box.id = 'cm-ov'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Lecture en direct');
    box.innerHTML =
      '<div class="cm-top"><button type="button" class="cm-btn" id="cm-close">✕ Fermer</button><div class="cm-title">Lecture en direct <small>essai</small></div>' +
        '<button type="button" class="cm-btn" id="cm-cal">Recalibrer</button></div>' +
      '<div class="cm-head" id="cm-head"></div>' +
      '<div class="cm-view" id="cm-view"><video id="cm-video" playsinline muted autoplay></video><canvas id="cm-draw"></canvas><video id="cm-remote" class="cm-remote" playsinline muted autoplay></video></div>' +
      '<div class="cm-status" id="cm-status" role="status" aria-live="polite"></div>' +
      '<div class="cm-calib" id="cm-calib"><div class="cm-lights" id="cm-lights"></div><div class="cm-tip" id="cm-tip"></div>' +
        '<label class="cm-zoom" id="cm-zoom" hidden>Zoom <input type="range" id="cm-zoom-r"></label>' +
        '<div class="cm-row"><button type="button" class="cm-btn" id="cm-find">Chercher la cible</button><button type="button" class="cm-btn" id="cm-turn">Tourner le 20</button></div>' +
        '<button type="button" class="cm-btn cm-main" id="cm-go">Commencer</button>' +
        '<label class="cm-auto"><input type="checkbox" id="cm-keep"> Envoyer mes essais au dossier du club pour améliorer la lecture (images de la cible et cases, sans nom)</label>' +
        '<div class="cm-stat" id="cm-keep-n"></div><div class="cm-row" id="cm-keep-row" hidden><button type="button" class="cm-btn" id="cm-keep-save">Enregistrer le fichier</button><button type="button" class="cm-btn" id="cm-keep-clear">Effacer</button></div></div>' +
      '<div class="cm-play" id="cm-play"><div class="cm-darts" id="cm-darts"></div>' +
        '<div class="cm-hint">Un appui : choisir la case. Double appui : passer à la case voisine.</div>' +
        '<div class="cm-row"><button type="button" class="cm-btn" id="cm-clear">Effacer la volée</button><button type="button" class="cm-btn cm-main" id="cm-ok">Valider</button></div>' +
        '<label class="cm-auto"><input type="checkbox" id="cm-auto"> Valider tout seul quand les fléchettes sont retirées</label><div class="cm-stat" id="cm-stat"></div></div>' +
      '<div class="cm-edit" id="cm-edit" hidden></div>';
    document.body.appendChild(box);
    video = $('cm-video');
    $('cm-close').addEventListener('click', close);
    $('cm-cal').addEventListener('click', function () { setMode('calib'); });
    $('cm-find').addEventListener('click', function () { byHand = false; find(); });
    $('cm-turn').addEventListener('click', turn);
    $('cm-go').addEventListener('click', go);
    $('cm-keep').addEventListener('change', function () { lset(K_SEND, this.checked ? '1' : '0'); if (!this.checked) visit = null; keepShow(); });
    $('cm-keep-save').addEventListener('click', keepSave);
    $('cm-keep-clear').addEventListener('click', keepClear);
    $('cm-ok').addEventListener('click', function () { validate(false); });
    $('cm-clear').addEventListener('click', function () { visit = null; darts = []; visitClosed = !!(tracker && tracker.count); status(visitClosed ? 'Volée effacée. Retirez les fléchettes : la suivante sera lue ensuite.' : 'Volée effacée : lancez.'); paint(); });
    $('cm-auto').addEventListener('change', function () { lset(K_AUTO, this.checked ? '1' : '0'); });
    $('cm-zoom-r').addEventListener('input', function () { setZoom(parseFloat(this.value)); });
    $('cm-darts').addEventListener('click', function (e) { var b = e.target.closest('[data-d]'); if (b) tapDart(parseInt(b.dataset.d, 10)); });
    $('cm-edit').addEventListener('click', onEdit);
    var c = $('cm-draw');
    c.addEventListener('pointerdown', onDown); c.addEventListener('pointermove', onMove);
    c.addEventListener('pointerup', onUp); c.addEventListener('pointercancel', onUp);
    window.addEventListener('resize', function () { if (isOpen) draw(); });
    document.addEventListener('visibilitychange', function () {
      if (!isOpen) return;
      if (document.visibilityState === 'hidden') stopCam(); else startCam();
    });
  }
  function status(t, cls) { var s = $('cm-status'); s.textContent = t || ''; s.className = 'cm-status' + (cls ? ' ' + cls : ''); }

  // ---------- Caméra ----------
  function startCam() {
    if (stream || starting) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status('Ce navigateur ne donne pas accès à la caméra. Ouvrez l\'application dans Chrome.', 'err'); return; }
    var id = ++session; starting = true;
    status('Ouverture de la caméra…');
    var shared = window.PDCOnline && window.PDCOnline.camStream();   // partie en ligne : une seule ouverture de la caméra pour la lecture et pour l'envoi
    (shared ? Promise.resolve(shared.clone()) : navigator.mediaDevices.getUserMedia(CAM)).then(function (s) {
      starting = false;
      if (id !== session || !isOpen) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; track = s.getVideoTracks()[0]; video.srcObject = s;
      track.addEventListener('ended', function () { if (stream === s) { stopCam(); status('La caméra s\'est arrêtée. Fermez puis rouvrez cet écran.', 'err'); } });
      wake(); setupZoom();
      return video.play().then(ready, ready);
    }).catch(function (e) {
      starting = false;
      if (id !== session) return;
      var n = e && e.name;
      status(n === 'NotAllowedError' ? 'Caméra refusée. Dans Chrome, touchez l\'icône à gauche de l\'adresse, puis Autorisations, et autorisez la caméra.' :
        (n === 'NotFoundError' ? 'Aucune caméra trouvée sur cet appareil.' : 'La caméra est indisponible (' + (n || 'erreur') + '). Fermez les autres applications qui l\'utilisent.'), 'err');
    });
  }
  function ready() {
    if (!isOpen || !stream) return;
    if (!video.videoWidth) { setTimeout(ready, 150); return; }
    var saved = null; try { saved = JSON.parse(ls(K_CAL)); } catch (e) {}
    if (H && saved && (saved.w !== video.videoWidth || saved.h !== video.videoHeight)) H = null;
    if (mode === 'play') { beginTrack(); return; }
    if (!H && saved && saved.w === video.videoWidth && saved.h === video.videoHeight && Array.isArray(saved.H) && saved.H.length === 9) H = saved.H;
    setTimeout(find, 500);   // le temps que la mise au point se fasse
  }
  function stopCam() {
    session++; starting = false; clearTimeout(timer); timer = null; clearTimeout(liveT);
    if (stream) { var s = stream; stream = null; s.getTracks().forEach(function (t) { t.stop(); }); }
    track = null; if (video) video.srcObject = null;
    if (lock) { try { lock.release(); } catch (e) {} lock = null; }
  }
  function wake() { try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }, function () {}); } catch (e) {} }
  function setupZoom() {
    var c = {}; try { c = track.getCapabilities ? track.getCapabilities() : {}; } catch (e) {}
    var z = c.zoom, r = $('cm-zoom-r'); $('cm-zoom').hidden = !(z && z.max > z.min); zoom = 1;
    if (!z || !(z.max > z.min)) return;
    var lo = Math.max(1, z.min), hi = Math.min(4, z.max);
    r.min = lo; r.max = hi; r.step = z.step || 0.1;
    var v = parseFloat(ls(K_ZOOM)); v = v >= lo && v <= hi ? v : lo;
    r.value = v; applyZoom(v);
  }
  function applyZoom(v) { zoom = v; try { track.applyConstraints({ advanced: [{ zoom: v }] }).catch(function () {}); } catch (e) {} }
  var zt = null;
  function setZoom(v) { applyZoom(v); lset(K_ZOOM, String(v)); H = null; draw(); clearTimeout(zt); zt = setTimeout(find, 700); }

  // Copie une zone de la vidéo dans un canvas ; position dans l'image = k * position dans la vidéo - (ox, oy)
  function grab(cv, x, y, w, h, k) {
    var cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    var g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(video, x, y, w, h, 0, 0, cw, ch);
    return { img: g.getImageData(0, 0, cw, ch), k: k, ox: x * k, oy: y * k };
  }
  function scaleH(M, k) { return V.norm(V.mul([k, 0, 0, 0, k, 0, 0, 0, 1], M)); }

  // ---------- Calibrage ----------
  function find() {
    if (!isOpen || mode !== 'calib' || !stream || !video.videoWidth || busy) return;
    busy = true; status('Recherche de la cible…');
    setTimeout(function () {
      try {
        var w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 1000 / Math.max(w, h)), g = grab(cvF, 0, 0, w, h, k), b = V.findBoard(g.img);
        if (b && b.quality > 0.75 && b.resid <= 1.6) { H = scaleH(b.H, 1 / k); advise(b.quality); }
        else if (H && refineAt(H)) { /* calage précédent encore bon */ }
        else { H = null; status('Cible non trouvée. Vérifiez qu\'elle est entière à l\'image et bien éclairée, puis touchez « Chercher la cible ».', 'warn'); }
      } catch (e) { status('Le calibrage a échoué (' + ((e && e.message) || 'erreur') + ').', 'err'); }
      busy = false; draw(); buttons(); lights(); watch();
    }, 30);
  }
  // Pendant le calibrage, le placement est revérifié en continu : les voyants suivent quand on déplace le téléphone.
  function watch() {
    clearTimeout(liveT);
    if (!isOpen || mode !== 'calib' || !stream) return;
    liveT = setTimeout(function () {
      if (!isOpen || mode !== 'calib' || !stream || drag >= 0 || busy || document.hidden) { watch(); return; }
      if (H) { var ok = false; try { ok = refineAt(H); } catch (e) {} if (ok || byHand) { draw(); lights(); watch(); return; } }
      if (byHand) { watch(); return; }
      find();
    }, 1200);
  }
  function lights() {
    var L = [['Cible entière', 0], ['Taille', 0], ['Angle', 0]], w = video.videoWidth, h = video.videoHeight;
    if (H && w) {
      var p = place(), v = p.angle;
      L[0][1] = p.whole ? 1 : 2; L[1][1] = p.small ? 2 : 1; L[2][1] = v < 18 || v > 52 ? 2 : 1; L[2][0] = 'Angle ' + Math.round(v) + '°';
    }
    $('cm-lights').innerHTML = L.map(function (q) { return '<span class="' + ['', 'ok', 'no'][q[1]] + '">' + ['○', '✓', '✕'][q[1]] + ' ' + q[0] + '</span>'; }).join('');
  }
  function place() {
    var w = video.videoWidth, h = video.videoHeight, p = V.placement(H, w, h, zoom);
    p.whole = true;
    for (var i = 0; i < 24; i++) { var u = V.apply(H, 172 * Math.sin(i * Math.PI / 12), 172 * Math.cos(i * Math.PI / 12)); if (!(u[0] > 0 && u[1] > 0 && u[0] < w && u[1] < h)) p.whole = false; }
    p.small = p.size < 0.3 * Math.min(1080, Math.min(w, h));
    return p;
  }
  function refineAt(M) {
    var w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 1000 / Math.max(w, h)), g = grab(cvF, 0, 0, w, h, k);
    var r = V.refine(g.img, scaleH(M, k), [14, 10, 7, 5, 3, 3]);
    if (r && r.quality > 0.7 && r.resid <= 1.6) { H = scaleH(r.H, 1 / k); advise(r.quality); return true; }
    return false;
  }
  function advise() {
    var p = place(), t = [];
    if (!p.whole) t.push('La cible dépasse de l\'image : reculez ou recentrez le téléphone.');
    if (p.angle < 18) t.push('Le téléphone est trop en face : l\'ailette cachera la pointe. Placez-le plus bas ou plus sur le côté.');
    else if (p.angle > 52) t.push('Le téléphone est trop de biais : rapprochez-le un peu de l\'axe de la cible.');
    if (p.small) t.push('La cible est petite à l\'image : approchez le téléphone ou zoomez.');
    if (t.length) status(t.join(' '), 'warn'); else status('Cible trouvée. Vérifiez que les lignes suivent les fils et que le 20 est bien placé.', 'ok');
  }
  function turn() { if (!H) return; byHand = true; var a = V.SEG * 2, c = Math.cos(a), s = Math.sin(a); H = V.norm(V.mul(H, [c, -s, 0, s, c, 0, 0, 0, 1])); draw(); }
  function defaultH() {
    var w = video.videoWidth, h = video.videoHeight, r = 0.36 * Math.min(w, h) / 170;
    return [r, 0, w / 2, 0, r, h / 2, 0, 0, 1];
  }
  function fit() {   // position de la vidéo dans son cadre (object-fit: contain)
    var c = $('cm-draw'), cw = c.clientWidth, ch = c.clientHeight, w = video.videoWidth || 1, h = video.videoHeight || 1, s = Math.min(cw / w, ch / h);
    return { s: s, x: (cw - w * s) / 2, y: (ch - h * s) / 2, cw: cw, ch: ch };
  }
  function pointer(e) { var r = $('cm-draw').getBoundingClientRect(), f = fit(); return { x: (e.clientX - r.left - f.x) / f.s, y: (e.clientY - r.top - f.y) / f.s, s: f.s }; }
  function onDown(e) {
    if (mode !== 'calib' || !stream || !video.videoWidth) return;
    if (!H) { byHand = true; H = defaultH(); draw(); buttons(); status('Glissez les 4 points sur le bord extérieur des doubles 20, 6, 3 et 11.'); return; }
    var p = pointer(e), best = 1e9;
    HANDLES.forEach(function (q, i) { var u = V.apply(H, q[0], q[1]), d = Math.sqrt(Math.pow(u[0] - p.x, 2) + Math.pow(u[1] - p.y, 2)) * p.s; if (d < best) { best = d; drag = i; } });
    if (best > 44) { drag = -1; return; }
    try { e.target.setPointerCapture(e.pointerId); } catch (er) {}
  }
  function onMove(e) {
    if (drag < 0) return;
    var p = pointer(e), dst = HANDLES.map(function (q, i) { return i === drag ? [p.x, p.y] : V.apply(H, q[0], q[1]); });
    var n = V.fromPoints(HANDLES, dst);
    if (n && n.every(isFinite)) { byHand = true; H = V.norm(n); draw(); }
  }
  function onUp() {
    if (drag < 0) return; drag = -1;
    if (!refineAt(H)) status('Continuez à placer les 4 points : bord extérieur des doubles 20, 6, 3 et 11.', 'warn');
    draw(); lights();
  }

  // ---------- Dessin des fils et des fléchettes sur la vidéo ----------
  function draw() {
    var c = $('cm-draw'); if (!c || !isOpen) return;
    var f = fit(), r = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(f.cw * r); c.height = Math.round(f.ch * r);
    var g = c.getContext('2d'); g.scale(r, r);
    if (!H) return;
    var at = function (x, y) { var u = V.apply(H, x, y); return [f.x + u[0] * f.s, f.y + u[1] * f.s]; }, i, p;
    g.lineWidth = mode === 'calib' ? 1.5 : 1; g.strokeStyle = mode === 'calib' ? 'rgba(0,229,255,0.95)' : 'rgba(0,229,255,0.35)';
    [V.R.outer, V.R.t1, V.R.t2, V.R.d1, V.R.d2].forEach(function (q) { g.beginPath(); for (i = 0; i <= 72; i++) { p = at(q * Math.sin(i * Math.PI / 36), -q * Math.cos(i * Math.PI / 36)); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); });
    for (i = 0; i < 20; i++) { var a = (i + 0.5) * V.SEG, s = Math.sin(a), o = Math.cos(a); g.beginPath(); p = at(V.R.outer * s, -V.R.outer * o); g.moveTo(p[0], p[1]); p = at(170 * s, -170 * o); g.lineTo(p[0], p[1]); g.stroke(); }
    g.font = '700 14px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    var tag = function (x, y, t, bg, fg) { var w = g.measureText(t).width + 12; g.fillStyle = bg; g.fillRect(x - w / 2, y - 11, w, 22); g.fillStyle = fg; g.fillText(t, x, y + 0.5); };
    if (mode === 'calib') {
      HANDLES.forEach(function (q) { p = at(q[0], q[1]); g.beginPath(); g.arc(p[0], p[1], 11, 0, 7); g.fillStyle = 'rgba(255,193,7,0.35)'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#ffc107'; g.stroke(); p = at(q[0] * 1.2, q[1] * 1.2); tag(p[0], p[1], q[2], '#ffc107', '#1a1405'); });
    } else {
      darts.forEach(function (d) { if (d.x == null) return; p = at(d.x, d.y); g.beginPath(); g.arc(p[0], p[1], 6, 0, 7); g.lineWidth = 2.5; g.strokeStyle = d.sure || d.fixed ? '#00e676' : '#ff9100'; g.stroke(); tag(p[0], p[1] + 21, d.l, d.sure || d.fixed ? '#00e676' : '#ff9100', '#06210f'); });
    }
  }

  // ---------- Suivi de la partie ----------
  function go() {
    if (!H) return;
    wakeAudio(); visit = null;
    lset(K_CAL, JSON.stringify({ H: H, w: video.videoWidth, h: video.videoHeight }));
    darts = []; visitClosed = false; setMode('play'); beginTrack(); refresh();
  }
  function setMode(m) {
    mode = m; clearTimeout(liveT); clearTimeout(tapT); tapI = -1; clearTimeout(timer); timer = null; tracker = null;
    if (m === 'calib') { darts = []; byHand = false; lights(); keepShow(); $('cm-tip').innerHTML = 'Posez le téléphone sur un support stable, entre 1 m et 1,50 m de la cible, <b>en dessous ou sur le côté</b>, hors de la trajectoire des fléchettes. Retirez les fléchettes de la cible.'; if (stream) find(); }
    box.classList.toggle('playing', m === 'play');
    paint(); buttons();
  }
  function buttons() { $('cm-go').disabled = !H; $('cm-turn').disabled = !H; }
  function beginTrack() {
    if (!stream || !H) return;
    var w = video.videoWidth, h = video.videoHeight, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var i = 0; i < 24; i++) { var p = V.apply(H, 205 * Math.sin(i * Math.PI / 12), -205 * Math.cos(i * Math.PI / 12)); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1));
    roi = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    tracker = new V.Tracker({ H: H, w: w, h: h, zoom: zoom, onEvent: onEvent });
    status('Cible vide : mémorisation…');
    clearTimeout(timer); loop();
  }
  function loop() {
    timer = null;
    if (!isOpen || mode !== 'play' || !stream || !tracker) return;
    if (video.readyState >= 2) {
      var m = Math.max(roi.w, roi.h);
      try {
        var r = tracker.tick(performance.now(), function () { return grab(cvS, roi.x, roi.y, roi.w, roi.h, Math.min(1, 200 / m)); }, function () { return grab(cvF, roi.x, roi.y, roi.w, roi.h, Math.min(1, 900 / m)); });
        box.classList.toggle('cm-moving', r === 'bouge');
      } catch (e) { status('Lecture interrompue (' + ((e && e.message) || 'erreur') + '). Recalibrez.', 'err'); return; }
    }
    timer = setTimeout(loop, TICK);
  }
  function onEvent(t, d) {
    if (waiting) { if (t === 'vide') { H = tracker.H; darts = []; visitClosed = false; } return; }   // en ligne : l'adversaire joue, les fléchettes d'échauffement ne comptent pas
    if (t === 'dart') {
      if (visitClosed || darts.length >= 3) return;
      if (d.late && darts.some(function (q) { return q.x == null; })) return;   // déjà ajoutée à la main
      darts.push(d); stat(1, 0); beep(); keepDart(d); paint();
      if (d.late) { status('Fléchette cachée retrouvée : ' + d.l + (d.sure ? '' : ' (à vérifier)'), d.sure ? 'ok' : 'warn'); return; }
      status(d.l === '0' ? 'Fléchette hors des cases : 0' : 'Fléchette ' + darts.length + ' : ' + d.l + (d.sure ? '' : ' (à vérifier)'), d.sure ? 'ok' : 'warn');
    } else if (t === 'retrait') status(darts.length < 3 && !visitClosed ? 'Retrait. S\'il manque une fléchette, enlevez d\'abord les autres et laissez-la une seconde.' : 'Retrait des fléchettes…');
    else if (t === 'vide') {
      H = tracker.H;
      if (d.first) status('Prêt : lancez.', 'ok');
      else {
        if (visitClosed || !darts.length) { visitClosed = false; darts = []; status('Cible vide : lancez.', 'ok'); paint(); }
        else if (auto() && editIdx < 0) validate(true);
        else status('Cible vide : vérifiez puis validez la volée.', 'warn');
      }
      if (!visit || !darts.length) keepEmpty();
    } else if (t === 'gene') status('Cible cachée : la lecture reprendra quand elle sera dégagée.');
    else if (t === 'perdu') status('La cible n\'est plus reconnue. Le téléphone a peut-être bougé : touchez « Recalibrer ».', 'err');
  }
  function sum() { return darts.reduce(function (s, d) { return s + d.v; }, 0); }
  // Total à envoyer. Un reste à zéro sans finir sur un double est un « bust » : on envoie alors un total qui laisse 1.
  function totalFor(st) {
    var s = 0, i;
    if (!st || st.rem == null) return sum();
    for (i = 0; i < darts.length; i++) {
      s += darts[i].v;
      var left = st.rem - s;
      if (left < 0 || (st.dbl && left === 1)) return Math.min(180, s);
      if (left === 0) return (st.dbl && darts[i].m !== 2) ? st.rem - 1 : s;
    }
    return s;
  }
  function validate(fromTakeout) {
    var st = api && api.state ? api.state() : null, v = totalFor(st);
    if (st && st.wait) return;
    if (api && !darts.length && !fromTakeout && !confirm('Aucune fléchette lue. Compter 0 pour cette volée ?')) return;
    if (api) {
      if (!api.submit(v)) { status('Ce total ne peut pas être enregistré. Corrigez la volée ou utilisez le pavé.', 'err'); return; }
      var n = api.state();
      if (n && (n.over || n.pending)) { keepEnd(); close(); return; }
    } else speak(String(v));
    last = { v: v, who: st && st.name };
    keepEnd();
    darts = []; visitClosed = !fromTakeout && !!(tracker && tracker.count);   // validé à la main : on attend que la cible soit vide
    status((last.who ? last.who + ' : ' : 'Volée : ') + v + '. ' + (visitClosed ? 'Retirez les fléchettes.' : 'Au suivant.'), 'ok');
    if (!fromTakeout && !visitClosed) keepEmpty();
    refresh();
  }
  // En ligne : l'état du match a pu changer sur l'autre téléphone.
  function refresh() {
    if (!isOpen) return;
    var st = api && api.state ? api.state() : null, w = !!(st && st.wait);
    if (api && (!st || st.over || st.pending)) { close(); return; }
    if (waiting && !w) { darts = []; visitClosed = !!(tracker && tracker.count); if (visitClosed) visit = null; else keepEmpty(); if (mode === 'play') status(visitClosed ? 'À vous. Retirez d\'abord les fléchettes de la cible.' : 'À vous : lancez.', 'ok'); }
    else if (w && !waiting) { darts = []; clearTimeout(tapT); tapI = -1; editIdx = -1; $('cm-edit').hidden = true; }
    waiting = w;
    if (w && mode === 'play') status('À ' + st.name + ' de lancer.');
    paint();
  }
  function speak(t) { try { if (window.PDCSpeak) window.PDCSpeak(t); } catch (e) {} }
  // « Dong » à chaque fléchette lue : une petite cloche synthétisée. Le bouton de son de l'application la coupe aussi.
  var actx = null;
  function wakeAudio() {   // à appeler depuis un appui : Chrome refuse le son avant
    try { var AC = window.AudioContext || window.webkitAudioContext; if (!actx && AC) actx = new AC(); if (actx && actx.state === 'suspended') actx.resume(); } catch (e) {}
  }
  function beep() {
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (e) {}
    if (ls('pdc_son_coupe') === '1') return;
    wakeAudio();
    try {
      if (!actx) return;
      var t = actx.currentTime + 0.01;
      [[392, 0.5, 0.9], [784, 0.22, 0.6], [1078, 0.12, 0.35]].forEach(function (q) {
        var o = actx.createOscillator(), v = actx.createGain();
        o.type = 'sine'; o.frequency.value = q[0];
        v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(q[1], t + 0.008); v.gain.exponentialRampToValueAtTime(0.0001, t + q[2]);
        o.connect(v); v.connect(actx.destination); o.start(t); o.stop(t + q[2] + 0.05);
      });
    } catch (e) {}
  }

  // ---------- Essais envoyés au dossier Drive du club (seulement si la case est cochée) ----------
  // Une image par volée : la cible vide puis la cible après chaque fléchette, côte à côte. Les cases lues, les cases corrigées et le
  // calibrage sont écrits dans le commentaire du JPEG, pour rester avec l'image quel que soit le script qui la range.
  // L'envoi (file d'attente, reprise hors connexion) est celui des photos de test, dans index.html. Aucun nom n'est envoyé.
  var K_SEND = 'pdc_cam_envoi', WAIT_MAX = 100, kdb = null, visit = null;
  function sending() { return ls(K_SEND) === '1' && !!(window.PDCPhoto && window.PDCPhoto.send); }
  function shot() {   // image analysée (la cible et son bord seulement), avec le calibrage qui lui correspond
    var g = tracker && tracker.shot; if (!g) return null;
    var c = document.createElement('canvas'); c.width = g.img.width; c.height = g.img.height; c.getContext('2d').putImageData(g.img, 0, 0);
    return { c: c, H: V.norm(V.mul([g.k, 0, -g.ox, 0, g.k, -g.oy, 0, 0, 1], tracker.H)) };
  }
  function keepEmpty() { visit = sending() ? { vide: shot(), lues: [] } : null; }
  function keepDart(d) { if (visit && sending()) visit.lues.push({ s: shot(), l: d.l, x: d.x, y: d.y, sure: !!d.sure, late: !!d.late, alt: d.alt || null, raw: d.raw || null }); }
  function keepEnd() {
    var v = visit; visit = null;
    if (!v || !v.vide || !v.lues.length || !sending()) return;
    var S = [v.vide].concat(v.lues.map(function (q) { return q.s; })).filter(Boolean), w = 0, h = 0;
    S.forEach(function (q) { w = Math.max(w, q.c.width); h = Math.max(h, q.c.height); });
    var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 2 * w; c.height = h * Math.ceil(S.length / 2);
    S.forEach(function (q, i) { q.at = [(i % 2) * w, (i >> 1) * h, q.c.width, q.c.height]; g.drawImage(q.c, q.at[0], q.at[1]); });
    var ref = function (q) { return q ? { at: q.at, H: q.H.map(function (n) { return +n.toPrecision(7); }) } : null; };
    var fin = darts.map(function (d) { return { l: d.l, n: d.n, m: d.m, v: d.v }; }), total = sum();
    var data = { format: 'essai-camera-1', zoom: zoom, vide: ref(v.vide), finales: fin.map(function (d) { return d.l; }),
      lues: v.lues.map(function (q) { return { l: q.l, x: q.x, y: q.y, sure: q.sure, late: q.late, alt: q.alt, raw: q.raw, img: ref(q.s) }; }) };
    data.corrige = data.finales.join() !== data.lues.map(function (q) { return q.l; }).join();
    c.toBlob(function (b) {
      if (!b) return;
      var txt = new TextEncoder().encode(JSON.stringify(data)), n = txt.length + 2;   // segment « commentaire », juste après l'en-tête du JPEG
      var out = n < 65536 ? new Blob([b.slice(0, 2), new Uint8Array([0xFF, 0xFE, n >> 8, n & 255]), txt, b.slice(2)], { type: 'image/jpeg' }) : b;
      window.PDCPhoto.send(out, { kind: 'camera', game: '', mode: 'camera', res: data.corrige ? 'corrige' : 'ok', darts: fin, lues: data.lues.map(function (q) { return q.l; }), sum: total, w: c.width, h: c.height }, WAIT_MAX).then(keepShow, keepShow);
    }, 'image/jpeg', 0.85);
  }
  function keepShow() {
    if (!box) return;
    $('cm-keep').checked = sending();
    if (window.PDCPhoto && window.PDCPhoto.status) window.PDCPhoto.status().then(function (q) {
      $('cm-keep-n').textContent = sending() || q.wait ? (q.wait ? q.wait + ' en attente d\'envoi. ' : '') + (q.sent ? q.sent + (q.sent > 1 ? ' images envoyées.' : ' image envoyée.') : '') + (q.err ? ' Dernier envoi refusé : ' + q.err : '') : '';
    }, function () {});
    kStore('readonly', function (s) { return s.count(); }).then(function (n) { $('cm-keep-row').hidden = !n; }, function () {});
  }
  // Volées gardées sur le téléphone par la version précédente : on peut encore les enregistrer ou les effacer.
  function kStore(rw, fn) {
    kdb = kdb || new Promise(function (ok, no) {
      var q = indexedDB.open('pdc-cam-essais', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('v', { keyPath: 'id' }); };
      q.onsuccess = function () { ok(q.result); }; q.onerror = function () { kdb = null; no(q.error); };
    });
    return kdb.then(function (d) {
      return new Promise(function (ok, no) { var t = d.transaction('v', rw), r = fn(t.objectStore('v')); t.oncomplete = function () { ok(r && r.result); }; t.onerror = t.onabort = function () { no(t.error); }; });
    });
  }
  function keepSave() {
    kStore('readonly', function (s) { return s.getAll(); }).then(function (all) {
      var a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify({ format: 'essais-camera-1', volees: all })], { type: 'application/json' }));
      a.href = u; a.download = 'essais-flechettes-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      status('Fichier enregistré dans les téléchargements du téléphone.', 'ok');
    }, function () { status('Le fichier n\'a pas pu être créé.', 'err'); });
  }
  function keepClear() {
    if (!confirm('Effacer les anciennes volées gardées sur ce téléphone ?')) return;
    kStore('readwrite', function (s) { return s.clear(); }).then(keepShow, keepShow);
  }

  function paint() {
    if (!box) return;
    var st = api && api.state ? api.state() : null, h = '';
    box.classList.toggle('waiting', waiting && mode === 'play');
    if (mode === 'play') {
      var rem = st && st.rem != null ? st.rem - sum() : null, bust = rem != null && (rem < 0 || (st.dbl && rem === 1) || (st.dbl && rem === 0 && darts.length && darts[darts.length - 1].m !== 2));
      if (st && st.players && st.players.length > 1) h = '<div class="cm-players">' + st.players.map(function (p) {
        return '<div class="cm-pl' + (p.turn ? ' on' : '') + '"><b>' + esc(p.name) + '</b><span class="num">' + p.rem + '</span><small>' + (p.avg == null ? '&nbsp;' : 'moy. ' + esc(p.avg)) + '</small><small>' + p.legs + (p.legs > 1 ? ' manches' : ' manche') + '</small></div>';
      }).join('') + '</div>';
      h += '<div class="cm-who">' + (st ? esc(st.name || '') : 'Essai libre') + (st && st.out && !darts.length ? '<small>' + esc(st.out) + '</small>' : '') + '</div>' +
        '<div class="cm-big num"><span><small>Volée</small>' + sum() + '</span>' + (rem != null ? '<span class="' + (bust ? 'bust' : '') + '"><small>Reste</small>' + (bust ? 'BUST' : rem) + '</span>' : '') + '</div>';
      $('cm-darts').innerHTML = [0, 1, 2].map(function (i) {
        var d = darts[i];
        return '<button type="button" class="cm-dart num' + (d ? (d.sure || d.fixed ? '' : ' doubt') : ' none') + '" data-d="' + i + '"' + (i > darts.length ? ' disabled' : '') + ' aria-label="Fléchette ' + (i + 1) + (d ? ' : ' + d.l + ', corriger' : ' : ajouter') + '">' + (d ? esc(d.l) : '+') + '<small>' + (d ? (d.sure || d.fixed ? 'corriger' : 'à vérifier') : 'ajouter') + '</small></button>';
      }).join('');
      var s = stats(); $('cm-stat').textContent = s.n ? s.n + ' fléchettes lues, ' + s.c + ' corrigées ou ajoutées à la main' : '';
      $('cm-auto').checked = auto();
      $('cm-ok').textContent = 'Valider ' + sum();
    }
    $('cm-head').innerHTML = h;
    draw();
  }

  // ---------- Correction d'une fléchette ----------
  // Un appui ouvre le choix de la case ; un double appui passe à la case voisine la plus proche de la pointe lue.
  function tapDart(i) {
    clearTimeout(tapT);
    if (tapI === i) { tapI = -1; next(i); return; }
    tapI = i;
    tapT = setTimeout(function () { tapI = -1; if (isOpen && mode === 'play') openEdit(i); }, darts[i] && darts[i].x != null ? 300 : 0);
  }
  function next(i) {
    var d = darts[i]; if (!d || d.x == null) { openEdit(i); return; }
    if (!d.alts) { d.alts = V.neighbours(d.x, d.y, 4); d.ai = 0;
      [d.raw, d.alt].forEach(function (q) {   // l'autre pointe possible (ombre ou non) passe avant les cases voisines
        if (!q) return;
        var o = V.scoreAt(q[0], q[1]); d.alts = d.alts.filter(function (e, k) { return !k || e.l !== o.l; });
        if (o.l !== d.alts[0].l) d.alts.splice(1, 0, o);
      });
      d.alts.some(function (q, k) { if (q.l === d.l) { d.ai = k; return true; } return false; }); }
    d.ai = (d.ai + 1) % d.alts.length;
    var q = d.alts[d.ai]; d.n = q.n; d.m = q.m; d.v = q.v; d.l = q.l;
    if (!d.fixed) stat(0, 1);
    d.fixed = true; paint(); status('Fléchette ' + (i + 1) + ' corrigée : ' + d.l + '. Double appui pour la case suivante.', 'ok');
  }
  function openEdit(i) { if (i > darts.length || i > 2) return; editIdx = i; editMult = darts[i] && darts[i].m > 1 && darts[i].n !== 25 ? darts[i].m : 1; renderEdit(); }
  function renderEdit() {
    var e = $('cm-edit'), h = '<div class="cm-ecard"><div class="cm-et">Fléchette ' + (editIdx + 1) + '</div><div class="cm-row">';
    [[1, 'Simple'], [2, 'Double'], [3, 'Triple']].forEach(function (q) { h += '<button type="button" class="cm-btn' + (editMult === q[0] ? ' on' : '') + '" data-mult="' + q[0] + '">' + q[1] + '</button>'; });
    h += '</div><div class="cm-nums">';
    for (var n = 1; n <= 20; n++) h += '<button type="button" class="cm-btn num" data-n="' + n + '">' + (editMult === 3 ? 'T' : (editMult === 2 ? 'D' : '')) + n + '</button>';
    h += '<button type="button" class="cm-btn num" data-n="25">25</button><button type="button" class="cm-btn num" data-n="50">Bull</button><button type="button" class="cm-btn num" data-n="0">0</button>' +
      (darts[editIdx] ? '<button type="button" class="cm-btn" data-n="x">Retirer</button>' : '') + '</div><button type="button" class="cm-btn" data-n="c">Annuler</button></div>';
    e.innerHTML = h; e.hidden = false;
  }
  function onEdit(e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mult) { editMult = parseInt(b.dataset.mult, 10); renderEdit(); return; }
    var n = b.dataset.n, i = editIdx;
    if (n !== 'c') {
      if (n === 'x') { if (darts[i]) { darts.splice(i, 1); stat(0, 1); } }
      else {
        n = parseInt(n, 10);
        var m = n === 0 ? 0 : (n === 50 ? 2 : (n === 25 ? 1 : editMult)), num = n === 50 ? 25 : n, old = darts[i];
        var d = { n: num, m: m, v: num * m, l: n === 50 ? 'Bull' : ((m === 3 ? 'T' : (m === 2 ? 'D' : '')) + num), fixed: true, x: null, y: null };
        if (old && old.l === d.l) { old.fixed = true; } else { stat(0, 1); if (old) { d.x = old.x; d.y = old.y; } darts[i] = d; }
      }
    }
    editIdx = -1; $('cm-edit').hidden = true; paint();
  }

  // ---------- Ouverture et fermeture ----------
  function open(a) {   // a : { state() -> { name, rem, dbl, out, over, pending }, submit(total) -> bool } ou rien pour un essai libre
    build(); api = a || null; isOpen = true; darts = []; visitClosed = false; editIdx = -1; $('cm-edit').hidden = true;
    box.classList.add('show'); document.body.classList.add('cam-on');
    waiting = false; setMode('calib'); startCam(); refresh();
    if (window.PDCOnline) window.PDCOnline.showRemote($('cm-remote'));
    try { history.pushState({ pdcCam: 1 }, ''); } catch (e) {}
  }
  function close(fromBack) {
    if (!isOpen) return;
    isOpen = false; clearTimeout(tapT); tapI = -1; stopCam(); tracker = null; api = null;
    box.classList.remove('show'); document.body.classList.remove('cam-on');
    if (fromBack !== true) { try { if (history.state && history.state.pdcCam) history.back(); } catch (e) {} }
  }
  window.addEventListener('popstate', function () { if (isOpen) close(true); });   // touche Retour d'Android
  window.PDCCamera = { constraints: CAM, refresh: refresh, open: open, close: close, isOpen: function () { return isOpen; } };
  function init() { var t = document.getElementById('home-cam'); if (t) t.addEventListener('click', function () { open(null); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
