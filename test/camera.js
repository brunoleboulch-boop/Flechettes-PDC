/* LECTURE EN DIRECT (copie de test) — écran caméra : calibrage, suivi des lancers, corrections, envoi du total dans le match.
   Les calculs sont dans vision.js. Les images ne quittent pas le téléphone, sauf dans deux cas :
   la case « Envoyer mes essais » est cochée (dossier Drive du club), ou une partie en ligne est en cours (enligne.js, l'adversaire voit la cible).
   Avec un deuxième téléphone (deux.js) : « film » = ce téléphone filme et envoie les cases lues ; « far » = la partie est ici, les cases viennent de l'autre. */
(function () {
  'use strict';
  var V = window.PDCVision;
  var K_CAL = 'pdc_cam_calib', K_AUTO = 'pdc_cam_auto', K_STAT = 'pdc_cam_stats', K_ZOOM = 'pdc_cam_zoom', K_CALS = 'pdc_cam_calibs', K_PICK = 'pdc_cam_choix', K_MODE = 'pdc_saisie';
  var TICK = 110, HANDLES = [[0, -170, '20'], [170, 0, '6'], [0, 170, '3'], [-170, 0, '11']];
  var CAM = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } };
  // Jusqu'à trois caméras : video, stream, track, H, zoom, byHand, tracker et roi sont ceux de l'œil courant (voir within).
  var box = null, video = null, stream = null, track = null, timer = null, lock = null, api = null, isOpen = false, session = 0;
  var H = null, tracker = null, darts = [], mode = 'calib', drag = -1, zoom = 1, last = null, busy = false, editIdx = -1, editMult = 1, visitClosed = false, waiting = false, starting = false, byHand = false, liveT = null, tapT = null, tapI = -1, quick = false, chosen = null;
  var SW = '<button type="button" data-vs="c" class=""><i class="ic ic-keys"></i> Saisie classique</button><button type="button" data-vs="v" class="on"><i class="ic ic-video"></i> Vidéo</button>';
  var cvF = document.createElement('canvas'), cvS = document.createElement('canvas'), roi = null;
  var KEYS = ['video', 'stream', 'track', 'H', 'zoom', 'byHand', 'tracker', 'roi'], eyes = [], eye = null, shown = null, fusion = null, seen = [], cams = [];

  var far = false, film = false, farCount = 0, farBy = {}, farOk = false, dartId = 0, past = null, ringRef = null, ringAt = 0, ringT = null;
  // far : seul l'autre téléphone filme. duo() : les deux filment, leurs lectures sont croisées (Fusion), l'autre téléphone compte comme une caméra de plus.

  function newEye(pick) { return { pick: pick || '', video: null, stream: null, track: null, H: null, zoom: 1, byHand: false, tracker: null, roi: null, base: 1, err: '', label: '', turned: false, aligned: false }; }
  function save() { eye.video = video; eye.stream = stream; eye.track = track; eye.H = H; eye.zoom = zoom; eye.byHand = byHand; eye.tracker = tracker; eye.roi = roi; }
  function load(e) { eye = e; video = e.video; stream = e.stream; track = e.track; H = e.H; zoom = e.zoom; byHand = e.byHand; tracker = e.tracker; roi = e.roi; }
  // Exécute fn comme si la caméra e était la seule, puis revient à la précédente.
  function within(e, fn) {
    if (e === eye) return fn();
    var p = eye; save(); load(e);
    try { return fn(); } finally { save(); load(p); }
  }
  function each(fn) { eyes.slice().forEach(function (e, i) { within(e, function () { fn(e, i); }); }); }
  function duo() { return !far && !film && !!(window.PDCDeux && window.PDCDeux.screen()); }
  function farUp() { return farOk && window.PDCDeux.up(); }
  function multi() { return eyes.length > 1; }
  function nameOf(e) { return e ? 'Caméra ' + (eyes.indexOf(e) + 1) : 'Le deuxième téléphone'; }
  function count() { return far ? farCount : fusion ? fusion.count : (tracker ? tracker.count : 0); }   // fléchettes encore dans la cible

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
      '<div class="cm-top"><button type="button" class="cm-btn" id="cm-close">✕ Fermer</button><div class="cm-title">Lecture en direct <small>essai</small></div><button type="button" class="cm-btn" id="cm-again">Relancer</button>' +
        '<button type="button" class="cm-btn" id="cm-cal">Recalibrer</button></div>' +
      '<div class="cm-head" id="cm-head"></div>' +
      '<div class="cm-view" id="cm-view"><video id="cm-video" playsinline muted autoplay></video><canvas id="cm-draw"></canvas><div class="cm-tabs" id="cm-tabs" hidden></div><div class="cm-remote"><video id="cm-remote" playsinline muted autoplay></video></div></div>' +
      '<div class="cm-status" id="cm-status" role="status" aria-live="polite"></div>' +
      '<div class="cm-farbar" id="cm-farbar"><span id="cm-far-t"></span></div>' +
      '<div class="cm-calib" id="cm-calib"><div class="cm-lights" id="cm-lights"></div><div class="cm-tip" id="cm-tip"></div><button type="button" class="cm-btn cm-deux" data-deux>Ajouter un deuxième téléphone</button>' +
        '<div class="cm-pick" id="cm-pick" hidden><label>Caméra <select id="cm-sel"></select></label><button type="button" class="cm-btn" id="cm-add">+ Ajouter une caméra</button><button type="button" class="cm-btn" id="cm-del">Retirer</button></div>' +
        '<label class="cm-zoom" id="cm-zoom" hidden>Zoom <input type="range" id="cm-zoom-r"></label>' +
        '<div class="cm-row"><button type="button" class="cm-btn" id="cm-find">Chercher la cible</button><button type="button" class="cm-btn" id="cm-turn">Tourner le 20</button></div>' +
        '<button type="button" class="cm-btn cm-main" id="cm-go">Commencer</button>' +
        '<label class="cm-auto"><input type="checkbox" id="cm-keep"> Envoyer mes essais au dossier du club pour améliorer la lecture (images de la cible et cases, sans nom)</label>' +
        '<label class="cm-auto"><input type="checkbox" id="cm-model"> Lecture assistée par le modèle entraîné (essai, 7 Mo à la première utilisation)</label><div class="cm-stat" id="cm-model-c">Entraîné avec les photos <a href="https://dx.doi.org/10.21227/05e7-xs69" target="_blank" rel="noopener" style="color:inherit">DeepDarts</a> de W. McNally, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener" style="color:inherit">CC BY 4.0</a>, modifiées.</div>' +
        '<div class="cm-stat" id="cm-keep-n"></div><div class="cm-row" id="cm-keep-row" hidden><button type="button" class="cm-btn" id="cm-keep-save">Enregistrer le fichier</button><button type="button" class="cm-btn" id="cm-keep-clear">Effacer</button></div></div>' +
      '<div class="cm-play" id="cm-play"><div class="cm-darts" id="cm-darts"></div><div class="cm-vals" id="cm-vals" hidden></div>' +
        '<div class="cm-hint">Un appui : choisir la case. Double appui : passer à la case voisine.</div>' +
        '<div class="cm-row"><button type="button" class="cm-btn" id="cm-clear">Effacer la volée</button><button type="button" class="cm-btn cm-main" id="cm-ok">Valider</button></div>' +
        '<label class="cm-auto"><input type="checkbox" id="cm-auto"> Valider tout seul quand les fléchettes sont retirées</label><div class="cm-stat" id="cm-stat"></div></div>' +
      '<div class="vs-in" id="cm-sw">' + SW + '</div>' +
      '<div class="cm-edit" id="cm-edit" hidden></div>';
    document.body.appendChild(box);
    var P = []; try { P = JSON.parse(ls(K_PICK)) || []; } catch (e) {}
    eyes = (Array.isArray(P) && P.length ? P.slice(0, 3) : ['']).map(newEye);
    eyes.forEach(addVideo); shown = eyes[0]; load(eyes[0]); constrain(); face();
    $('cm-tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-eye]'); if (b) show(eyes[parseInt(b.dataset.eye, 10)]); });
    $('cm-sel').addEventListener('change', function () { choose(this.value); });
    $('cm-add').addEventListener('click', addCam);
    $('cm-del').addEventListener('click', dropCam);
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', function () { if (isOpen) listCams(); });
    $('cm-close').addEventListener('click', function () { if (film) stopFilm(); else toClassic(); });
    $('cm-sw').addEventListener('click', function (e) { var b = e.target.closest('[data-vs]'); if (b && b.dataset.vs === 'c') toClassic(); });
    $('cm-vals').addEventListener('click', function (e) { var b = e.target.closest('[data-val]'); if (b) { chosen = parseInt(b.dataset.val, 10); paint(); } });
    $('cm-head').addEventListener('click', function (e) { var b = e.target.closest('[data-turn]'); if (b && api && api.turn && !darts.length) { api.turn(b.dataset.turn); paint(); } });
    $('cm-cal').addEventListener('click', function () { if (far) { window.PDCDeux.send({ t: 'cal' }); status('Demande envoyée : le deuxième téléphone se recale. Laissez la cible vide.'); } else setMode('calib'); });
    $('cm-again').addEventListener('click', again);
    $('cm-find').addEventListener('click', function () { byHand = false; eye.aligned = false; find(); });
    $('cm-turn').addEventListener('click', turn);
    $('cm-go').addEventListener('click', go);
    $('cm-keep').addEventListener('change', function () { lset(K_SEND, this.checked ? '1' : '0'); if (!this.checked) visit = null; keepShow(); });
    if (window.PDCModele) { $('cm-model').checked = window.PDCModele.on(); $('cm-model').addEventListener('change', function () { window.PDCModele.set(this.checked); }); } else $('cm-model').parentNode.hidden = $('cm-model-c').hidden = true;
    $('cm-keep-save').addEventListener('click', keepSave);
    $('cm-keep-clear').addEventListener('click', keepClear);
    $('cm-ok').addEventListener('click', function () { validate(false); });
    $('cm-clear').addEventListener('click', function () { missStop(); visit = null; chosen = null; darts = []; visitClosed = !!count(); status(visitClosed ? 'Volée effacée. Retirez les fléchettes : la suivante sera lue ensuite.' : 'Volée effacée : lancez.'); paint(); });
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
      if (far) { if (document.visibilityState !== 'hidden') wake(); return; }
      if (document.visibilityState === 'hidden') stopCam(); else startCam();
    });
  }
  function status(t, cls) { if (mode === 'calib' && eye !== shown) return; var s = $('cm-status'); s.textContent = t || ''; s.className = 'cm-status' + (cls ? ' ' + cls : ''); }

  // ---------- Caméra ----------
  // Caméra 1 : aussi celle des parties en ligne (enligne.js lit CAM). « ideal » : si elle n'est plus branchée, le navigateur en prend une autre.
  function constrain() {
    var v = CAM.video, id = eyes[0].pick, big = !multi();
    delete v.facingMode; delete v.deviceId;
    if (id) v.deviceId = { ideal: id }; else v.facingMode = { ideal: 'environment' };
    v.width = { ideal: big ? 1920 : 1280 }; v.height = { ideal: big ? 1080 : 720 };
  }
  function addVideo(e, i) {
    if (!i) { e.video = $('cm-video'); return; }
    var v = document.createElement('video'); v.muted = true; v.autoplay = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.className = 'off';
    $('cm-view').insertBefore(v, $('cm-draw')); e.video = v;
  }
  function savePick() { lset(K_PICK, JSON.stringify(eyes.map(function (e) { return e.pick; }))); }
  function openEye(e, i) {
    var md = navigator.mediaDevices, shared = !i && window.PDCOnline && window.PDCOnline.camStream();   // partie en ligne : une seule ouverture de la caméra pour la lecture et pour l'envoi
    if (shared) return Promise.resolve(shared.clone());
    if (!i && e.pick) {   // caméra choisie dans la liste : « ideal » seul laisse parfois Chrome en ouvrir une autre
      var x = { audio: false, video: Object.assign({}, CAM.video, { deviceId: { exact: e.pick } }) };
      return md.getUserMedia(x).catch(function (er) { if (er && (er.name === 'OverconstrainedError' || er.name === 'NotFoundError')) return md.getUserMedia(CAM); throw er; });
    }
    if (!i) return md.getUserMedia(CAM);
    var c = function (w, h) { return { audio: false, video: { deviceId: { exact: e.pick }, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 15 } } }; };
    return md.getUserMedia(c(1280, 720)).catch(function (er) {   // plusieurs caméras sur le même câble USB : une image plus petite passe parfois
      if (er && er.name === 'NotReadableError') return md.getUserMedia(c(640, 480));
      throw er;
    });
  }
  function startCam() {
    if (!far && window.PDCModele) window.PDCModele.load();
    if (far || starting || eyes.every(function (e) { return (e === eye ? stream : e.stream) || e.err; })) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status('Ce navigateur ne donne pas accès à la caméra. Ouvrez l\'application dans Chrome.', 'err'); return; }
    var id = ++session, bad = ''; starting = true;
    status('Ouverture de la caméra…');
    save();
    eyes.reduce(function (p, e, i) {   // l'une après l'autre : certains appareils refusent deux ouvertures simultanées
      return p.then(function () {
        if (id !== session || !isOpen || e.stream || e.err) return;
        return openEye(e, i).then(function (s) {
          if (id !== session || !isOpen) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
          within(e, function () {
            stream = s; track = s.getVideoTracks()[0]; video.srcObject = s; e.label = track.label || '';
            try { e.real = track.getSettings().deviceId || ''; } catch (er) { e.real = ''; }
            setupZoom();
          });
          s.getVideoTracks()[0].addEventListener('ended', function () { lost(e, s); });
          return e.video.play().then(function () {}, function () {}).then(function () { return size(e, id, 40); });
        }).catch(function (er) {
          if (id !== session) return;
          var n = er && er.name;
          var m = n === 'NotAllowedError' ? 'Caméra refusée. Dans Chrome, touchez l\'icône à gauche de l\'adresse, puis Autorisations, et autorisez la caméra.' :
            (n === 'NotFoundError' || n === 'OverconstrainedError' ? (i ? nameOf(e) + ' n\'est plus branchée.' : 'Aucune caméra trouvée sur cet appareil.') :
              (i ? nameOf(e) + ' ne s\'ouvre pas en même temps que les autres (' + (n || 'erreur') + '). Essayez une autre prise USB, sans multiprise.' : 'La caméra est indisponible (' + (n || 'erreur') + '). Fermez les autres applications qui l\'utilisent.'));
          e.err = i ? m : ''; bad = bad || m;
        });
      });
    }, Promise.resolve()).then(function () {
      if (id !== session || !isOpen) return;
      starting = false; wake(); listCams();
      each(function (e) { if (!stream) return; H = recall(e); });
      save();
      if (mode === 'play') beginTrack();
      else if (quick && !bad && eyes.every(function (e) { return e.H && e.stream; })) resume(id, 4);
      else if (stream) setTimeout(function () { if (id !== session) return; find(); if (bad) status(bad, 'err'); }, 500);   // le temps que la mise au point se fasse
      if (bad) status(bad, 'err');
      tabs();
    });
  }
  // Jeu ouvert en vidéo : si la cible est toujours là où elle était, le calage précédent est repris et la lecture commence aussitôt.
  function resume(id, n) {
    status('Reprise du calage précédent…');
    setTimeout(function () {
      if (id !== session || !isOpen || mode !== 'calib') return;
      var ok = true;
      each(function () { var h = false; try { h = refineAt(H); } catch (e) {} ok = ok && h; });
      if (ok) go(); else if (n > 1) resume(id, n - 1); else { quick = false; find(); }
    }, 450);
  }
  function size(e, id, n) {   // attend la première image
    if (e.video.videoWidth || !n || id !== session) return;
    return new Promise(function (ok) { setTimeout(ok, 150); }).then(function () { return size(e, id, n - 1); });
  }
  // Dernier calibrage de cette caméra, s'il a été fait dans la même définition d'image
  function recall(e) {
    var w = video.videoWidth, h = video.videoHeight, c = null;
    var good = function (q) { return q && q.w === w && q.h === h && Array.isArray(q.H) && q.H.length === 9; };
    if (H && e.w === w && e.h === h) return H;
    e.w = w; e.h = h;
    try { c = JSON.parse(ls(K_CALS))[e.pick || '-']; } catch (er) {}
    if (!good(c) && !e.pick) { try { c = JSON.parse(ls(K_CAL)); } catch (er) {} }
    if (!good(c)) return null;
    e.turned = !!c.turned; return c.H;
  }
  function lost(e, s) {
    var on = e === eye ? stream : e.stream; if (on !== s) return;
    if (!multi()) { stopCam(); status('La caméra s\'est arrêtée. Fermez puis rouvrez cet écran.', 'err'); return; }
    within(e, function () { shut(); tracker = null; H = null; });
    e.err = nameOf(e) + ' est débranchée.'; tabs();
    if (mode === 'play') { if (seen.indexOf(e) >= 0 && fusion) fusion.add(seen.indexOf(e), 'perdu', {}, performance.now()); else status(e.err + ' Touchez « Recalibrer ».', 'err'); }
    else status(e.err, 'err');
  }
  function shut() { if (stream) { var s = stream; stream = null; s.getTracks().forEach(function (t) { t.stop(); }); } track = null; if (video) video.srcObject = null; }
  function stopCam() {
    session++; starting = false; clearTimeout(timer); timer = null; clearTimeout(liveT);
    each(function (e) { shut(); e.err = ''; });
    if (lock) { try { lock.release(); } catch (e) {} lock = null; }
  }

  // ---------- Choix des caméras ----------
  var INNER = /facing|face |avant|arri[eè]re|integrated|int[ée]gr|built-?in|facetime/i;   // caméras propres au téléphone ou à l'ordinateur
  function outer(label) { return !!label && !INNER.test(label); }
  function listCams() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (L) {
      var f = 0, b = 0;
      cams = L.filter(function (d) { return d.kind === 'videoinput' && d.deviceId; }).map(function (d, i) {
        var t = (d.label || 'Caméra ' + (i + 1)).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, ''), out = outer(d.label);
        if (/front|avant/i.test(t) && !out) { f++; t = 'Avant' + (f > 1 ? ' ' + f : ''); } else if (/back|arri/i.test(t) && !out) { b++; t = 'Arrière' + (b > 1 ? ' ' + b : ''); }
        return { id: d.deviceId, name: t, out: out };
      });
      picker();
      if (mode === 'calib' && !starting) {   // une caméra débranchée vient d'être rebranchée
        var back = eyes.filter(function (e, i) { return i && e.err && !e.tried && cams.some(function (c) { return c.id === e.pick; }); });
        if (back.length) { back.forEach(function (e) { e.err = ''; e.tried = true; }); startCam(); }
      }
    }, function () {});
  }
  function idOf(e) { return e.pick && cams.some(function (c) { return c.id === e.pick; }) && !(e === eyes[0] && e.real && e.real !== e.pick) ? e.pick : (e.real || e.pick); }
  function free(e) { return cams.filter(function (c) { return !eyes.some(function (q) { return q !== e && idOf(q) === c.id; }); }); }
  function picker() {
    if (!box) return;
    var L = free(shown), more = eyes.length < 3 && free(null).some(function (c) { return c.out; });
    $('cm-pick').hidden = !(cams.length > 1 || multi());
    var id = idOf(shown), h = L.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('');
    if (!L.some(function (c) { return c.id === id; })) h = '<option value="" selected>Non branchée</option>' + h;
    $('cm-sel').innerHTML = h;
    $('cm-add').hidden = !more; $('cm-del').hidden = shown === eyes[0];
  }
  function tabs() {
    if (!box) return; save();
    $('cm-tabs').hidden = !multi() && !duo() && !far;
    $('cm-tabs').innerHTML = (far ? [] : eyes).map(function (e, i) {
      var k = e.err || !e.stream ? 2 : (e.H && !e.moved && (!i || e.turned || e.aligned) ? 1 : 0);
      return '<button type="button" data-eye="' + i + '" class="' + (e === shown ? 'on' : '') + '" aria-pressed="' + (e === shown) + '">Caméra ' + (i + 1) + ' ' + ['○', '✓', '✕'][k] + '</button>';
    }).join('') + (duo() || far ? '<button type="button" data-deux="tab">2e téléphone ' + (farUp() ? '✓' : window.PDCDeux.up() ? '○' : '✕') + '</button>' : '');
  }
  function face() { eyes.forEach(function (e) { e.video.classList.toggle('off', e !== shown); }); }
  function show(e) {
    if (!e || e === shown || busy) return;
    drag = -1; save(); shown = e; load(e); face(); picker(); tabs();
    if (mode === 'calib') {
      if (track) setupZoom(); else $('cm-zoom').hidden = true;
      lights(); buttons();
      if (e.err) status(e.err, 'err'); else if (H) { advise(); watch(); } else find();
    }
    draw();
  }
  function choose(id) {
    if (!id || starting || busy) { picker(); return; }
    shut(); H = null; byHand = false; tracker = null; eye.pick = id; eye.err = ''; eye.tried = false; eye.real = ''; eye.turned = eye.aligned = false; eye.w = 0;
    if (eye === eyes[0]) { eyes.forEach(function (q) { q.aligned = false; }); constrain(); if (window.PDCOnline && window.PDCOnline.changeCam) window.PDCOnline.changeCam(); }
    savePick(); draw(); lights(); buttons(); startCam();
  }
  function addCam() {
    var c = free(null).filter(function (q) { return q.out; })[0];
    if (!c || eyes.length > 2 || starting || busy) return;
    var e = newEye(c.id); addVideo(e, eyes.length); eyes.push(e); constrain(); savePick();
    drag = -1; save(); shown = e; load(e); face(); tabs(); picker(); lights(); buttons(); draw(); startCam();
  }
  function dropCam() {
    if (eye !== shown || shown === eyes[0] || starting || busy) return;
    var e = eye; shut(); eyes.splice(eyes.indexOf(e), 1); e.video.remove(); constrain(); savePick();
    shown = eyes[0]; load(shown); face(); tabs(); picker(); lights(); buttons(); draw();
    if (track) setupZoom(); else $('cm-zoom').hidden = true;
    if (stream) find();
  }
  function wake() { try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }, function () {}); } catch (e) {} }
  function zoomKey() { return K_ZOOM + (eye.pick ? '_' + eye.pick : ''); }
  function setupZoom() {
    var c = {}; try { c = track.getCapabilities ? track.getCapabilities() : {}; } catch (e) {}
    var z = c.zoom, r = $('cm-zoom-r'), has = !!(z && z.max > z.min), ui = eye === shown; zoom = 1; eye.base = 1;
    if (has && z.min >= 10) { eye.base = z.min; z = { min: 1, max: z.max / eye.base, step: (z.step || 1) / eye.base }; }   // webcams USB : zoom en pour cent (100 à 500)
    if (ui) $('cm-zoom').hidden = !has;
    if (!has) return;
    var lo = Math.max(1, z.min), hi = Math.min(4, z.max);
    var v = parseFloat(ls(zoomKey())); v = v >= lo && v <= hi ? v : lo;
    if (ui) { r.min = lo; r.max = hi; r.step = z.step || 0.1; r.value = v; }
    applyZoom(v);
  }
  function applyZoom(v) { zoom = v; try { track.applyConstraints({ advanced: [{ zoom: v * eye.base }] }).catch(function () {}); } catch (e) {} }
  var zt = null;
  function setZoom(v) { applyZoom(v); lset(zoomKey(), String(v)); H = null; eye.aligned = false; draw(); clearTimeout(zt); zt = setTimeout(find, 700); }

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
        if (locate()) { orient(); advise(); }
        else status('Cible non trouvée. Vérifiez qu\'elle est entière à l\'image et bien éclairée, puis touchez « Chercher la cible ».', 'warn');
      } catch (e) { status('Le calibrage a échoué (' + ((e && e.message) || 'erreur') + ').', 'err'); }
      busy = false; draw(); buttons(); lights(); tabs(); watch();
    }, 30);
  }
  function locate() {
    var w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 1000 / Math.max(w, h)), g = grab(cvF, 0, 0, w, h, k), b = V.findBoard(g.img), old = H;
    if (V.sure(b)) {
      H = scaleH(b.H, 1 / k); eye.aligned = false;
      if (old && eye.turned) H = V.keepTop(H, old);   // le 20 a été placé à la main : la nouvelle recherche garde cette orientation
      return true;
    }
    if (H && refineAt(H)) return true;   // calage précédent encore bon
    H = null; return false;
  }
  // Caméras 2 et 3 : le 20 est placé tout seul, en superposant les chiffres sur ceux de la caméra 1.
  function flat() {
    var w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 1280 / Math.max(w, h)), g = grab(cvF, 0, 0, w, h, k);
    return V.warp(g.img, scaleH(H, k), new Uint8Array(3 * V.S * V.S), 0, 0);
  }
  function orient() {
    if (eye.turned || eye.aligned || !H || (eye === eyes[0] && !(film && ringRef))) return;
    var ref = eye === eyes[0] ? ringRef : within(eyes[0], function () { return stream && H ? flat() : null; }); if (!ref) return;
    var a = V.align(ref, flat());
    if (a.sure) { H = V.turned(H, a.turn); eye.aligned = true; }
  }
  function ringOut() {   // envoie au deuxième téléphone la couronne des chiffres vue d'ici : il place son 20 dessus
    if (!duo() || !window.PDCDeux.up() || Date.now() - ringAt < 1500) return;
    var v = null; try { v = within(eyes[0], function () { return stream && H && video.videoWidth ? V.digest(flat()) : null; }); } catch (e) {}
    if (v) { ringAt = Date.now(); window.PDCDeux.send({ t: 'ring', r: v }); }
  }
  function others() {   // les caméras qui ne sont pas à l'écran se calent aussi
    each(function (e) {
      if (e === shown || !stream || !video.videoWidth) return;
      try { if (!(H && refineAt(H)) && !byHand) locate(); orient(); } catch (er) {}
    });
    buttons(); tabs();
  }
  // Pendant le calibrage, le placement est revérifié en continu : les voyants suivent quand on déplace le téléphone.
  function watch() {
    clearTimeout(liveT);
    if (!isOpen || mode !== 'calib' || !stream) return;
    liveT = setTimeout(function () {
      if (!isOpen || mode !== 'calib' || !stream || drag >= 0 || busy || document.hidden) { watch(); return; }
      if (multi()) others();
      if (H) { var ok = false; try { ok = refineAt(H); if (ok) orient(); } catch (e) {} if (ok || byHand) { draw(); lights(); watch(); return; } }
      if (byHand) { watch(); return; }
      find();
    }, 1200);
  }
  function lights() {
    var L = [['Cible entière', 0], ['Taille', 0], ['Angle', 0]], w = video.videoWidth, h = video.videoHeight;
    if (H && w) {
      var p = place(), v = p.angle;
      L[0][1] = p.whole ? 1 : 2; L[1][1] = p.small ? 2 : 1; L[2][1] = v < 18 || v > steep() ? 2 : 1; L[2][0] = 'Angle ' + Math.round(v) + '°';
    }
    $('cm-lights').innerHTML = L.map(function (q) { return '<span class="' + ['', 'ok', 'no'][q[1]] + '">' + ['○', '✓', '✕'][q[1]] + ' ' + q[0] + '</span>'; }).join('');
  }
  function steep() { return outer(eye.label) ? 72 : 52; }   // caméras fixées autour de la cible : elles la voient plus de biais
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
    if (eye !== shown) return;
    var p = place(), t = [], ext = outer(eye.label), it = ext ? 'la caméra' : 'le téléphone';
    if (!p.whole) t.push('La cible dépasse de l\'image : reculez ou recentrez ' + it + '.');
    if (p.angle < 18) t.push(ext ? 'La caméra est trop en face : l\'ailette cachera la pointe. Placez-la plus sur le côté.' : 'Le téléphone est trop en face : l\'ailette cachera la pointe. Placez-le plus bas ou plus sur le côté.');
    else if (p.angle > steep()) t.push(ext ? 'La caméra est trop de biais : écartez-la du mur.' : 'Le téléphone est trop de biais : rapprochez-le un peu de l\'axe de la cible.');
    if (p.small) t.push('La cible est petite à l\'image : approchez ' + it + ' ou zoomez.');
    if (multi() && eye !== eyes[0] && !eye.turned && !eye.aligned) t.push('Le 20 n\'a pas pu être placé tout seul : touchez « Tourner le 20 » jusqu\'à la bonne position.');
    eyes.forEach(function (e) { if (e !== eye && e.err) t.push(e.err); });
    if (t.length) status(t.join(' '), 'warn'); else status('Cible trouvée. Vérifiez que les lignes suivent les fils et que le 20 est bien placé.', 'ok');
  }
  function turn() { if (!H) return; byHand = true; eye.turned = true; var a = V.SEG * 2, c = Math.cos(a), s = Math.sin(a); H = V.norm(V.mul(H, [c, -s, 0, s, c, 0, 0, 0, 1])); if (eye === eyes[0]) { eyes.forEach(function (e) { e.aligned = false; }); clearTimeout(ringT); ringT = setTimeout(function () { ringAt = 0; if (isOpen) ringOut(); }, 900); } draw(); tabs(); }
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
    if (far) { board(c); return; }
    if (eye !== shown) { within(shown, draw); return; }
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

  // Deuxième téléphone : pas d'image ici, une cible dessinée montre où sont les fléchettes lues.
  function board(c) {
    var cw = c.clientWidth, ch = c.clientHeight, r = Math.min(2, window.devicePixelRatio || 1), g = c.getContext('2d'), k = Math.min(cw, ch) / 420, i, a = V.SEG;
    c.width = Math.round(cw * r); c.height = Math.round(ch * r); g.setTransform(k * r, 0, 0, k * r, cw * r / 2, ch * r / 2);
    var disc = function (q, f) { g.beginPath(); g.arc(0, 0, q, 0, 7); g.fillStyle = f; g.fill(); };
    disc(208, '#15120c');
    [[V.R.d2, '#b3392f', '#1f7a4a'], [V.R.d1, '#1c1a17', '#e6d8b5'], [V.R.t2, '#b3392f', '#1f7a4a'], [V.R.t1, '#1c1a17', '#e6d8b5']].forEach(function (q) {
      for (i = 0; i < 20; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, q[0], (i - 0.5) * a - Math.PI / 2, (i + 0.5) * a - Math.PI / 2); g.closePath(); g.fillStyle = q[1 + i % 2]; g.fill(); }
    });
    disc(V.R.outer, '#1f7a4a'); disc(V.R.bull, '#b3392f');
    g.font = '700 21px Outfit, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e8e0d0';
    for (i = 0; i < 20; i++) g.fillText(V.ORDER[i], 189 * Math.sin(i * a), -189 * Math.cos(i * a));
    darts.forEach(function (d, n) {
      if (d.x == null) return;
      var s = 15, col = d.sure || d.fixed ? '#00e676' : '#ff9100'; g.beginPath(); g.arc(d.x, d.y, s, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 3; g.strokeStyle = '#06210f'; g.stroke();
      g.fillStyle = '#06210f'; g.fillText(n + 1, d.x, d.y + 1);
    });
  }

  // ---------- Suivi de la partie ----------
  function go() {
    save(); if (!eyes.some(function (e) { return e.H && e.stream; })) return;
    if (multi()) {
      each(function (e) { if (stream) try { orient(); } catch (er) {} });
      save();
      var q = eyes.filter(function (e, i) { return i && e.stream && e.H && !e.turned && !e.aligned; })[0];
      if (q) { show(q); q.turned = true; tabs(); status(nameOf(q) + ' : vérifiez que le 20 est bien placé (« Tourner le 20 » sinon), puis touchez de nouveau « Commencer ».', 'warn'); return; }
    }
    if (film) try { orient(); } catch (er) {}
    wakeAudio(); visit = null;
    var C = {}; try { C = JSON.parse(ls(K_CALS)) || {}; } catch (e) {}
    each(function (e) { if (H && stream) C[e.pick || '-'] = { H: H, w: video.videoWidth, h: video.videoHeight, turned: e.turned || e.aligned }; });
    lset(K_CALS, JSON.stringify(C));
    darts = []; visitClosed = false; setMode('play'); beginTrack(); refresh();
  }
  function setMode(m) {
    mode = m; missStop(); clearTimeout(liveT); clearTimeout(tapT); tapI = -1; clearTimeout(timer); timer = null; fusion = null; each(function (e) { tracker = null; e.moved = false; });
    if (m === 'calib') { darts = []; each(function () { byHand = false; }); lights(); keepShow(); tip(); if (stream) find(); }
    box.classList.toggle('playing', m === 'play');
    if (film) window.PDCDeux.send({ t: 'mode', m: m });
    paint(); buttons(); tabs();
  }
  function tip() {
    $('cm-tip').innerHTML = outer(eye.label) ? 'Caméra branchée : elle doit voir <b>toute la cible et ses chiffres</b>, un peu de biais. Tournez le 20 si besoin. Retirez les fléchettes de la cible.' + (multi() ? ' Les autres caméras se calent sur la caméra 1.' : '') :
      'Posez le téléphone sur un support stable, entre 1 m et 1,50 m de la cible, <b>en dessous ou sur le côté</b>, hors de la trajectoire des fléchettes. Retirez les fléchettes de la cible.';
  }
  function buttons() { if (mode === 'calib') tip(); save(); $('cm-go').disabled = !eyes.some(function (e) { return e.H && e.stream; }); $('cm-turn').disabled = !shown.H; }
  function beginTrack() {
    save(); fusion = null; seen = eyes.filter(function (e) { return e.stream && e.H; });
    if (!seen.length) return;
    var two = duo();
    seen.forEach(function (e, i) { within(e, function () { aim(i); }); });
    if (seen.length > 1 || two) fusion = new V.Fusion(seen.length + (two ? 1 : 0), onEvent);
    if (two) { fusion.wait = 2000; farJoin(); ringOut(); }   // 2 s : le temps que la lecture de l'autre téléphone arrive
    var out = eyes.filter(function (e) { return seen.indexOf(e) < 0; });
    status(out.length ? out.map(nameOf).join(' et ') + ' : cible non trouvée, lecture sans elle. Mémorisation…' : 'Cible vide : mémorisation…', out.length ? 'warn' : '');
    clearTimeout(timer); loop();
  }
  // Avis du modèle entraîné : ignoré si, entre-temps, la caméra a été fermée ou recalibrée.
  function advice(after, before, done) {
    var me = this, own = function (e) { return e.tracker && e.tracker.o === me; };
    var asked = !!window.PDCModele && window.PDCModele.ask(after, before, function (L) {
      save(); if (isOpen && mode === 'play' && eyes.some(own)) { done(L); if (isOpen && mode === 'play') reading(seen.findIndex(own), false); }
    });
    if (asked) { save(); reading(seen.findIndex(own), true); }
    return asked;
  }
  function reading(i, on) {   // prévient le croisement que cette caméra relit une fléchette : il l'attend
    if (i < 0) return;
    if (fusion) fusion.reading(i, on, performance.now());
    if (film) window.PDCDeux.send({ t: 'ev', e: 'lecture', on: on });
  }
  // Bouton « Relancer » : la cible est vide, on repart d'une image neuve sans refaire le calage.
  function again() {
    if (mode !== 'play') return;
    if ((far || duo()) && !film) window.PDCDeux.send({ t: 'relance' });
    if (far) { status('Relance demandée au deuxième téléphone. Laissez la cible vide.', 'warn'); return; }
    status('Relance : laissez la cible vide et dégagée.', 'warn');
    save(); if (!timer && seen.length) loop();
    seen.forEach(function (e) { if (e === eye) { if (tracker) tracker.restart(); } else if (e.tracker) e.tracker.restart(); });
  }
  function aim(i) {
    var w = video.videoWidth, h = video.videoHeight, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var j = 0; j < 24; j++) { var p = V.apply(H, 205 * Math.sin(j * Math.PI / 12), -205 * Math.cos(j * Math.PI / 12)); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1));
    roi = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    tracker = new V.Tracker({ H: H, w: w, h: h, zoom: zoom, ask: advice, old: eye.old || null, whole: function () { var k = Math.min(1, 1000 / Math.max(w, h)), g = grab(cvF, 0, 0, w, h, k); return { img: g.img, k: k, ox: 0, oy: 0 }; }, onEvent: function (t, d) {
      if (t === 'decale') { shifted(i, eye, d.gap); return; }
      if (t === 'vide') { H = tracker.H; eye.old = tracker.vide; }
      if (fusion) fusion.add(i, t, d, performance.now()); else onEvent(t, d);
    } });
  }
  // Le téléphone a été déplacé après le calibrage : on recale tout seul sur la cible, puis on repart d'une cible vide.
  function shifted(i, e, gap) {
    var id = session, now = Date.now(), ok = false; if (e.redo && now - e.redo < 20000) return;
    e.redo = now;
    setTimeout(function () {
      if (id !== session || !isOpen || mode !== 'play' || seen[i] !== e || !e.stream) return;
      save();
      within(e, function () {
        var old = H, turned = eye.turned; ok = false; eye.turned = true;   // le 20 reste du même côté
        try { if (locate()) { eye.old = null; aim(i); ok = true; } else H = old; } catch (er) { H = old; }
        eye.turned = turned;
      });
      save(); draw(); tabs(); if (!ok) return;
      status((multi() ? nameOf(e) + ' : l' : 'L') + 'e téléphone avait bougé, le calage a été refait.' + part(e), 'warn');
    }, 0);
  }
  function part(e) { return within(e, function () { return H && video.videoWidth && !place().whole; }) ? ' Une partie de la cible sort de l\'image : reculez ' + (outer(e.label) ? 'la caméra' : 'le téléphone') + ' ou recentrez la cible.' : ''; }
  function look() {
    if (!stream || !tracker || video.readyState < 2) return '';
    var m = Math.max(roi.w, roi.h);
    return tracker.tick(performance.now(), function () { return grab(cvS, roi.x, roi.y, roi.w, roi.h, Math.min(1, 200 / m)); }, function () { return grab(cvF, roi.x, roi.y, roi.w, roi.h, Math.min(1, 900 / m)); });
  }
  function loop() {
    timer = null;
    if (!isOpen || mode !== 'play' || !seen.length) return;
    var id = session, moving = false;
    try {
      for (var i = 0; i < seen.length; i++) {
        if (within(seen[i], look) === 'bouge') moving = true;
        if (!isOpen || mode !== 'play' || id !== session) return;   // la volée vient de finir la partie
      }
      if (fusion) fusion.tick(performance.now());
      box.classList.toggle('cm-moving', moving);
    } catch (e) { status('Lecture interrompue (' + ((e && e.message) || 'erreur') + '). Recalibrez.', 'err'); return; }
    if (isOpen && mode === 'play' && id === session) timer = setTimeout(loop, TICK);
  }
  function cut() { return !far && seen[0] ? part(seen[0]) : ''; }
  var DARK = 'La cible est trop sombre : allumez l\'éclairage. Pour jouer quand même, retirez les fléchettes et touchez « Relancer ».';
  function onEvent(t, d) {
    if (t === 'retrait' || (t === 'vide' && !(d && d.first))) keepLast();
    if (film) { filmed(t, d || {}); return; }
    if (waiting) { if (t === 'vide') { darts = []; visitClosed = false; } return; }   // en ligne : l'adversaire joue, les fléchettes d'échauffement ne comptent pas
    if (t === 'dart') {
      if (missT) missEnd();   // le joueur suivant a déjà lancé
      if (visitClosed || darts.length >= 3) return;
      if (d.late && darts.some(function (q) { return q.x == null; })) return;   // déjà ajoutée à la main
      darts.push(d); chosen = null; stat(1, 0); beep(); keepDart(d); paint();
      if (d.late) { status('Fléchette cachée retrouvée : ' + d.l + (d.sure ? '' : ' (à vérifier)'), d.sure ? 'ok' : 'warn'); return; }
      status(d.l === '0' ? 'Fléchette hors des cases : 0' : 'Fléchette ' + darts.length + ' : ' + d.l + (d.sure ? '' : ' (à vérifier)'), d.sure ? 'ok' : 'warn');
    } else if (t === 'precise') {   // une caméra de plus a vu la fléchette : la case est affinée
      if (visitClosed || darts.indexOf(d) < 0) return;
      chosen = null; paint(); status('Fléchette ' + (darts.indexOf(d) + 1) + ' précisée : ' + d.l + (d.sure ? '' : ' (à vérifier)'), d.sure ? 'ok' : 'warn');
    } else if (t === 'desaccord') status('Les deux caméras ne placent pas les fléchettes au même endroit. Cible vide, touchez « Recalibrer » sur les deux.', 'warn');
    else if (t === 'retrait') status(darts.length && darts.length < 3 && !visitClosed ? 'Retrait. Une fléchette pas encore lue ? Laissez-la une seconde après les autres. Sinon elle comptera 0.' : 'Retrait des fléchettes… Si la lecture ne repart pas ensuite, touchez « Relancer ».');
    else if (t === 'reste') status('Il reste une fléchette dans la cible : retirez-la. Si la cible est vide, touchez « Relancer ».', 'warn');
    else if (t === 'vide') {
      if (d.first) { status(quick ? 'Prêt : lancez. S\'il restait des fléchettes dans la cible, retirez-les et touchez « Recalibrer ».' : 'Prêt : lancez.' + cut(), cut() ? 'warn' : 'ok'); quick = false; }
      else {
        if (visitClosed || !darts.length) { visitClosed = false; darts = []; status('Cible vide : lancez.', 'ok'); paint(); }
        else if (missT) return;
        else {
          var m = missing();
          if (auto() && editIdx < 0 && !choices().ask) {
            if (!m) validate(true);
            else { missT = setTimeout(missEnd, MISS); status(m + ' Pour corriger, touchez la case.', 'warn'); }
          } else status(m ? m + ' Vérifiez puis validez.' : 'Cible vide : vérifiez puis validez la volée.', 'warn');
        }
      }
      if (!visit || !darts.length) keepEmpty();
    } else if (t === 'noir') status(DARK, 'warn');
    else if (t === 'clair') { if (!missT) status(count() ? 'Lumière revenue : la lecture reprend.' : 'Lumière revenue.', 'ok'); }
    else if (t === 'gene') status('Cible cachée : la lecture reprendra quand elle sera dégagée.');
    else if (t === 'perdu' && d && d.left) { if (seen[d.eye]) seen[d.eye].moved = true; tabs(); status(((seen[d.eye] || {}).err || nameOf(seen[d.eye]) + ' ne reconnaît plus la cible.') + ' La lecture continue avec ' + (d.left > 1 ? 'les autres' : 'l\'autre') + '. Touchez « Recalibrer » entre deux volées.', 'warn'); }
    else if (t === 'perdu') status('La cible n\'est plus reconnue. Touchez « Relancer », ou « Recalibrer » si le téléphone a bougé.', 'err');
  }
  // Volée retirée avec moins de trois fléchettes lues : les autres sont parties hors de la cible, elles comptent 0.
  // Une fléchette simplement manquée par la lecture peut encore être corrigée d'un appui avant que la volée soit enregistrée.
  var MISS = 6000, missT = null;
  function missing() {
    var n = darts.length, st = api && api.state ? api.state() : null, s = 0, i;
    if (!n || n >= 3 || film) return '';
    if (st && st.rem != null) for (i = 0; i < n; i++) { s += darts[i].v; if (st.rem - s <= 0 || (st.dbl && st.rem - s === 1)) return ''; }   // manche finie ou dépassée : la volée s'arrête là
    while (darts.length < 3) darts.push({ n: 0, m: 0, v: 0, l: '0', x: null, y: null, miss: true });
    chosen = null; paint();
    return n === 2 ? 'Fléchette 3 pas vue : elle compte 0.' : 'Fléchettes 2 et 3 pas vues : elles comptent 0.';
  }
  function missEnd() {
    clearTimeout(missT); missT = null;
    if (!isOpen || mode !== 'play' || waiting || visitClosed || !darts.length) return;
    if (tapI >= 0 || editIdx >= 0) { missT = setTimeout(missEnd, 3000); return; }   // correction en cours
    if (choices().ask) { status('Vérifiez puis validez la volée.', 'warn'); return; }
    validate(true); if (isOpen && !darts.length) keepEmpty();
  }
  function missStop() { clearTimeout(missT); missT = null; }
  // ---------- Deuxième téléphone ----------
  // Côté caméra : chaque lecture est envoyée à l'écran de la partie, qui décide du reste.
  function flatDart(d) { return { id: d.id, x: +d.x.toFixed(1), y: +d.y.toFixed(1), ax: d.ax ? +d.ax.toFixed(4) : 0, ay: d.ay ? +d.ay.toFixed(4) : 0, sure: !!d.sure, late: !!d.late, cams: d.cams || 1, alt: d.alt || null, raw: d.raw || null, both: d.both || null }; }
  function filmed(t, d) {
    var m = { t: 'ev', e: t };
    if (t === 'retrait' || t === 'vide') try { m.mod = window.PDCModele ? window.PDCModele.info() : null; } catch (e) {}
    if (t === 'dart') {
      if (!d.id) d.id = ++dartId;
      if (darts.length < 3) { darts.push(d); keepDart(d); }
      m.d = flatDart(d); beep(); status('Fléchette ' + darts.length + ' : ' + d.l + ' (envoyée)', 'ok');
    } else if (t === 'precise') { m.d = flatDart(d); status('Fléchette précisée : ' + d.l, 'ok'); }
    else if (t === 'vide') { m.first = !!d.first; if (!d.first) past = visit; darts = []; keepEmpty(); status(d.first ? 'Prêt : lancez. Suivez la partie sur l\'autre écran.' + cut() : 'Cible vide : lancez.', cut() ? 'warn' : 'ok'); }
    else if (t === 'desaccord') return;
    else if (t === 'retrait') status('Retrait des fléchettes…');
    else if (t === 'reste') status('Il reste une fléchette dans la cible : retirez-la. Si la cible est vide, touchez « Relancer ».', 'warn');
    else if (t === 'noir') { status(DARK, 'warn'); return; }
    else if (t === 'clair') { status('Lumière revenue.', 'ok'); return; }
    else if (t === 'gene') status('Cible cachée : la lecture reprendra quand elle sera dégagée.');
    else if (t === 'perdu' && d.left) { seen[d.eye].moved = true; tabs(); status(nameOf(seen[d.eye]) + ' ne reconnaît plus la cible. La lecture continue.', 'warn'); return; }
    else if (t === 'perdu') status('La cible n\'est plus reconnue. Touchez « Relancer », ou « Recalibrer » si le téléphone a bougé.', 'err');
    window.PDCDeux.send(m); paint();
  }
  function stopFilm() { window.pdcAsk('Arrêter de filmer la partie ? L\'autre appareil continuera seul.', { ok: 'Arrêter', no: 'Continuer' }).then(function (y) { if (y && film) window.PDCDeux.end(); }); }
  function filmOn() { close(); film = true; ringRef = null; open(null); }
  function filmOff() { if (!film) return; film = false; past = null; if (isOpen) close(); }
  function filmSnap() { window.PDCDeux.send({ t: 'mode', m: mode, n: mode === 'play' ? count() : 0, L: mode === 'play' ? darts.map(flatDart) : [] }); paint(); }
  function filmSay(t) { if (film && isOpen) $('cm-head').textContent = t; }
  function filmMsg(m) {
    if (!film || !m) return;
    if (m.t === 'ring') { try { ringRef = V.undigest(m.r); } catch (e) { ringRef = null; } if (ringRef && isOpen && mode === 'calib' && !busy && stream && H) { eye.aligned = false; orient(); draw(); }
      else if (ringRef && isOpen && mode === 'play' && !darts.length && seen.length === 1 && stream && H && !eye.turned) {   // le 20 a été corrigé sur l'autre appareil
        var a = V.align(ringRef, flat()); if (a.sure && a.turn) { H = V.turned(H, a.turn); beginTrack(); draw(); }
      }
      return; }
    if (m.t === 'relance' && isOpen && stream) again();
    if (m.t === 'cal' && isOpen && stream) { if (mode === 'play') setMode('calib'); quick = true; resume(session, 4); }
    else if (m.t === 'volee' && Array.isArray(m.L) && past) {   // volée validée, avec les corrections : l'essai peut partir au dossier du club, si la case est cochée ici
      var now = darts, v = visit; darts = m.L; visit = past; past = null; try { keepEnd(); } finally { darts = now; visit = v; }
    }
  }
  // Côté partie : les lectures de l'autre téléphone suivent le même chemin que celles d'une caméra d'ici.
  function farDart(q) {
    var x = +q.x, y = +q.y; if (!isFinite(x) || !isFinite(y)) return null;
    var pt = function (a) { return Array.isArray(a) && isFinite(a[0]) && isFinite(a[1]) ? [+a[0], +a[1]] : null; };
    var s = V.scoreAt(x, y), ax = +q.ax || 0, ay = +q.ay || 0, l = Math.sqrt(ax * ax + ay * ay); if (!(l > 0.5)) { ax = 0; ay = l = 1; }
    return { id: q.id, x: x, y: y, ax: ax / l, ay: ay / l, n: s.n, m: s.m, v: s.v, l: s.l, sure: !!q.sure, late: !!q.late, cams: +q.cams || 1, alt: pt(q.alt), raw: pt(q.raw), both: q.both && pt(q.both.regle) && pt(q.both.modele) ? { regle: pt(q.both.regle), modele: pt(q.both.modele).concat(+q.both.modele[2] || 0) } : null };
  }
  var farMod = null;
  function cross(m) {   // les deux filment : même traitement que deux caméras branchées sur un seul appareil
    var i = seen.length, live = isOpen && mode === 'play' && fusion && fusion.eye[i], now = performance.now(), d;
    if (m.mod && typeof m.mod === 'object') farMod = m.mod;   // état du modèle sur l'autre téléphone, gardé avec les essais
    if (m.e === 'dart') {
      if (!m.d || farBy[m.d.id] || !(d = farDart(m.d))) return;
      farBy[d.id] = d; farCount++; if (live && fusion.eye[i].ok) fusion.add(i, 'dart', d, now);
    } else if (m.e === 'vide') {
      farCount = 0; farBy = {}; if (live) { if (!farOk) { farOk = true; farJoin(); } fusion.add(i, 'vide', { first: !!m.first }, now); }
    } else if (m.e === 'retrait') { if (live) fusion.add(i, 'retrait', {}, now); }
    else if (m.e === 'lecture') { if (live) fusion.reading(i, !!m.on, now); return; }
    else if (m.e === 'perdu') { farOk = false; if (live) fusion.add(i, 'perdu', {}, now); }
    if (isOpen) tabs();
  }
  function farMsg(m) {
    if (!m) return; var d;
    if (m.t === 'mode') {
      farCount = +m.n || 0; farOk = m.m === 'play';
      if (!far) { farBy = {}; if (isOpen) { if (farOk) farJoin(); else { var q = fusion && fusion.eye[seen.length]; if (q) q.ok = false; ringOut(); } tabs(); } return; }
      if (m.m === 'calib') { farBy = {}; if (isOpen && far) { darts = []; visitClosed = false; status('Le deuxième téléphone se cale sur la cible. Touchez « Commencer » dessus si besoin.', 'warn'); paint(); } }
      else if (Array.isArray(m.L)) m.L.forEach(function (q) { if (q && !farBy[q.id]) farMsg({ t: 'ev', e: 'dart', d: q, snap: true }); });   // liaison rétablie en pleine volée
      return;
    }
    if (m.t !== 'ev') return;
    if (!far) { cross(m); return; }
    if (m.e === 'dart') { if (!m.d || farBy[m.d.id] || !(d = farDart(m.d))) return; farBy[d.id] = d; if (!m.snap) farCount++; }
    else if (m.e === 'precise') {
      var o = m.d && farBy[m.d.id], n = o && farDart(m.d); if (!n || o.fixed) return;
      ['x', 'y', 'n', 'm', 'v', 'l', 'sure', 'cams'].forEach(function (k) { o[k] = n[k]; }); o.alt = o.raw = o.alts = null; d = o;
    } else if (m.e === 'vide') { farCount = 0; farBy = {}; d = { first: !!m.first }; }
    else if (['retrait', 'gene', 'perdu', 'reste'].indexOf(m.e) < 0) return;
    if (isOpen && far) onEvent(m.e, d);
  }
  function farJoin() {   // l'autre téléphone entre dans le croisement, ou en sort ; s'il voit encore des fléchettes, il attend la volée suivante
    if (!fusion || !duo()) return;
    var e = fusion.eye[seen.length], ok = farUp(); if (!e) return;
    if (ok && !e.ok || !e.joined) { e.fresh = !farCount && !count(); e.empty = true; e.count = 0; e.joined = true; }
    e.ok = ok;
  }
  function farOn() {   // le téléphone vient d'être relié : l'écran vidéo ouvert ici laisse sa caméra
    farCount = 0; farBy = {}; farOk = false; ringAt = 0; linkLine();
    if (!isOpen || film) return;
    if (mode === 'play' && !fusion && !far && !darts.length) beginTrack(); else ringOut();
  }
  function reopen() { if (isOpen && !film) { var a = api; close(); open(a); } }   // changement de réglage : seul l'autre téléphone filme, ou les deux
  function farOff() { farOk = false; if (far) { far = false; reopen(); return; } if (fusion && fusion.eye[seen.length]) fusion.eye[seen.length].ok = false; if (isOpen) tabs(); }
  function linkLine() {
    if (!box) return; var up = window.PDCDeux && window.PDCDeux.up();
    $('cm-far-t').textContent = film ? (up ? 'Relié à l\'écran de la partie' : 'Recherche de l\'écran de la partie…') : (up ? 'Le deuxième téléphone filme' : 'Le deuxième téléphone ne répond pas');
    $('cm-farbar').classList.toggle('bad', !up); if (far && isOpen) tabs();
    if (isOpen && duo()) { if (fusion && mode === 'play') { var e = fusion.eye[seen.length], was = e && e.ok; farJoin(); if (was && !e.ok) status('Le deuxième téléphone ne répond plus. La lecture continue avec cet appareil.', 'warn'); else if (e && !was && e.ok) status('Le deuxième téléphone est de nouveau relié.', 'ok'); } tabs(); }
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
  // Capital : plusieurs totaux possibles selon le contrat ; le joueur garde celui proposé ou en touche un autre.
  function choices() {
    var st = api && api.state ? api.state() : null, c = st && st.choices && darts.length ? st.choices(darts) : null;
    return c || { list: [], ask: false };
  }
  function askZero() {   // si une fléchette ou une autre volée arrive pendant la question, elle ne compte plus
    var a = api, l = last, s = session;
    pdcAsk('Compter 0 pour cette volée ? Aucune fléchette n\'a été lue.', { ok: 'Compter 0' }).then(function (oui) { if (oui && isOpen && api === a && last === l && session === s && !darts.length) validate(false, true); });
  }
  function validate(fromTakeout, sure0) {
    var st = api && api.state ? api.state() : null, v = totalFor(st), c = choices();
    if (st && st.choices) v = chosen != null ? chosen : (c.list.length ? c.list[0].v : 0);
    var res = st && st.live ? st.live(darts) : null;
    if (st && st.wait) return;
    missStop();
    if (api && !darts.length && !fromTakeout && !sure0) { askZero(); return; }
    if (api) {
      var done = api.submit(v, darts.slice());
      if (done !== true) { status(done || 'Ce total ne peut pas être enregistré. Corrigez la volée ou passez en saisie classique.', 'err'); return; }
      if (far) window.PDCDeux.send({ t: 'volee', L: darts.map(function (d) { return { l: d.l, n: d.n, m: d.m, v: d.v, miss: !!d.miss }; }) });
      if (st && st.say) speak(String(v));
      var n = api.state();
      if (n && (n.over || n.pending)) { keepEnd(); close(); return; }
    } else speak(String(v));
    last = { v: res && res.done ? res.done : v, who: st && st.name };
    keepEnd(); chosen = null;
    darts = []; visitClosed = !fromTakeout && !!count();   // validé à la main : on attend que la cible soit vide
    status((last.who ? last.who + ' : ' : 'Volée : ') + last.v + '. ' + (visitClosed ? 'Retirez les fléchettes.' : 'Au suivant.'), 'ok');
    if (!fromTakeout && !visitClosed) keepEmpty();
    refresh();
  }
  // En ligne : l'état du match a pu changer sur l'autre téléphone.
  function refresh() {
    if (!isOpen) return;
    var st = api && api.state ? api.state() : null, w = !!(st && st.wait);
    if (api && (!st || st.over || st.pending)) { close(); return; }
    if (waiting && !w) { darts = []; visitClosed = !!count(); if (visitClosed) visit = null; else keepEmpty(); if (mode === 'play') status(visitClosed ? 'À vous. Retirez d\'abord les fléchettes de la cible.' : 'À vous : lancez.', 'ok'); }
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
  function keepLast() {   // moins de trois fléchettes lues : l'image d'avant le retrait dira où est passée la dernière
    if (!visit || !visit.lues.length || visit.lues.length >= 3 || visit.fin || !sending()) return;
    visit.fin = shot(true);
  }
  function shot(before) {   // image analysée (la cible et son bord seulement), avec le calibrage qui lui correspond
    if (seen[0] && eye !== seen[0]) return within(seen[0], function () { return shot(before); });   // plusieurs caméras : images de la première seulement
    var g = tracker && (before ? tracker.last : tracker.shot); if (!g) return null;
    var c = document.createElement('canvas'); c.width = g.img.width; c.height = g.img.height; c.getContext('2d').putImageData(g.img, 0, 0);
    return { c: c, H: V.norm(V.mul([g.k, 0, -g.ox, 0, g.k, -g.oy, 0, 0, 1], tracker.H)) };
  }
  function keepEmpty() { visit = sending() ? { vide: shot(), lues: [] } : null; }
  function keepDart(d) { if (visit && sending()) visit.lues.push({ s: shot(), l: d.l, x: d.x, y: d.y, sure: !!d.sure, late: !!d.late, cams: d.cams || 1, alt: d.alt || null, raw: d.raw || null, both: d.both || null, yeux: d.yeux || null }); }
  function keepEnd() {
    var v = visit; visit = null;
    if (!v || !v.vide || !v.lues.length || !sending()) return;
    var S = [v.vide].concat(v.lues.map(function (q) { return q.s; }), v.lues.length < 3 ? v.fin : null).filter(Boolean), w = 0, h = 0;
    S.forEach(function (q) { w = Math.max(w, q.c.width); h = Math.max(h, q.c.height); });
    var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 2 * w; c.height = h * Math.ceil(S.length / 2);
    S.forEach(function (q, i) { q.at = [(i % 2) * w, (i >> 1) * h, q.c.width, q.c.height]; g.drawImage(q.c, q.at[0], q.at[1]); });
    var ref = function (q) { return q ? { at: q.at, H: q.H.map(function (n) { return +n.toPrecision(7); }) } : null; };
    var fin = darts.map(function (d) { return { l: d.l, n: d.n, m: d.m, v: d.v }; }), total = sum();
    var data = { format: 'essai-camera-1', zoom: seen[0] && seen[0] !== eye ? seen[0].zoom : zoom, cameras: Math.max(1, seen.length) + (duo() ? 1 : 0), role: film ? 'deuxieme' : 'partie', version: (document.querySelector('meta[name="pdc-build"]') || {}).content || '', vide: ref(v.vide), finales: fin.map(function (d) { return d.l; }),
      lues: v.lues.map(function (q) { return { l: q.l, x: q.x, y: q.y, sure: q.sure, late: q.late, cams: q.cams, alt: q.alt, raw: q.raw, both: q.both, yeux: q.yeux, img: ref(q.s) }; }) };
    try { data.journal = ((seen[0] && seen[0] !== eye ? seen[0].tracker : tracker) || {}).log; } catch (e) {}
    try { data.modele = window.PDCModele ? window.PDCModele.info() : null; if (duo() && farMod && JSON.stringify(farMod).length < 1500) data.modele2 = farMod; } catch (e) {}
    if (v.fin && v.lues.length < 3) data.fin = ref(v.fin);
    data.nonVues = darts.filter(function (d) { return d.miss; }).length;
    data.corrige = data.finales.slice(0, 3 - data.nonVues).join() !== data.lues.map(function (q) { return q.l; }).join();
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
    pdcAsk('Effacer les anciennes volées gardées sur ce téléphone ?', { ok: 'Effacer', danger: true }).then(function (oui) { if (oui) kStore('readwrite', function (s) { return s.clear(); }).then(keepShow, keepShow); });
  }

  function paint() {
    if (!box) return;
    var st = api && api.state ? api.state() : null, h = '';
    box.classList.toggle('waiting', waiting && mode === 'play');
    if (window.PDCOnline && window.PDCOnline.camView(box, waiting, mode === 'play')) draw();
    if (mode === 'play') {
      var rem = st && st.rem != null ? st.rem - sum() : null, bust = rem != null && (rem < 0 || (st.dbl && rem === 1) || (st.dbl && rem === 0 && darts.length && darts[darts.length - 1].m !== 2));
      if (st && st.board) h = '<table class="cm-board"><tr><th></th>' + st.board.cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '<th>Pts</th></tr>' + st.board.rows.map(function (w, k) {
        return '<tr class="' + (w.turn ? 'on' : '') + '"' + (api.turn ? ' data-turn="' + k + '"' : '') + '><td>' + esc(w.name) + '</td>' + w.marks.map(function (m) { return '<td>' + ['', '／', '✕', 'Ⓧ'][Math.min(3, m)] + '</td>'; }).join('') + '<td class="num">' + w.pts + '</td></tr>';
      }).join('') + '</table>';
      else if (st && st.players && st.players.length > 1) h = '<div class="cm-players">' + st.players.map(function (p) {
        return '<div class="cm-pl' + (p.turn ? ' on' : '') + '"' + (p.id != null && api.turn ? ' data-turn="' + esc(p.id) + '"' : '') + '><b>' + esc(p.name) + '</b><span class="num">' + p.rem + '</span>' + (p.small != null ? '<small>' + esc(p.small) + '&nbsp;</small>' :
          '<small>' + (p.avg == null ? '&nbsp;' : 'moy. ' + esc(p.avg)) + '</small><small>' + p.legs + (p.legs > 1 ? ' manches' : ' manche') + '</small>') + '</div>';
      }).join('') + '</div>';
      var live = st && st.live ? st.live(darts) : null, ch = choices();
      if (ch.list.length && chosen == null) chosen = ch.list[0].v;
      if (st && st.goal) h += '<div class="cm-goal">' + esc(st.goal) + '</div>';
      h += '<div class="cm-who">' + (st ? esc(st.name || '') : film ? 'Caméra de la partie' : 'Essai libre') + (st && st.out && !darts.length ? '<small>' + esc(st.out) + '</small>' : '') + '</div>' +
        '<div class="cm-big num"><span><small>Volée</small>' + sum() + '</span>' + (rem != null ? '<span class="' + (bust ? 'bust' : '') + '"><small>Reste</small>' + (bust ? 'BUST' : rem) + '</span>' : (live ? '<span><small>' + esc(live.l) + '</small>' + esc(live.v) + '</span>' : '')) + '</div>';
      $('cm-darts').innerHTML = [0, 1, 2].map(function (i) {
        var d = darts[i];
        return '<button type="button" class="cm-dart num' + (d ? (d.sure || d.fixed ? '' : ' doubt') : ' none') + '" data-d="' + i + '"' + (i > darts.length ? ' disabled' : '') + ' aria-label="Fléchette ' + (i + 1) + (d ? ' : ' + d.l + ', corriger' : ' : ajouter') + '">' + (d ? esc(d.l) : '+') + '<small>' + (d ? (d.miss ? 'pas vue' : d.sure || d.fixed ? 'corriger' : 'à vérifier') : 'ajouter') + '</small></button>';
      }).join('');
      var s = stats(); $('cm-stat').textContent = s.n ? s.n + ' fléchettes lues, ' + s.c + ' corrigées ou ajoutées à la main' : '';
      $('cm-auto').checked = auto();
      $('cm-ok').textContent = 'Valider ' + (chosen != null ? chosen : (live && live.done ? '' : sum()));
      $('cm-vals').hidden = !ch.list.length;
      $('cm-vals').innerHTML = ch.list.map(function (q) { return '<button type="button" class="cm-btn' + (q.v === chosen ? ' on' : '') + '" data-val="' + q.v + '">' + esc(q.t) + ' : <b>' + q.v + '</b></button>'; }).join('');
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
    chosen = null; d.fixed = true; paint(); status('Fléchette ' + (i + 1) + ' corrigée : ' + d.l + '. Double appui pour la case suivante.', 'ok');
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
        if (old && old.l === d.l) { old.fixed = true; old.miss = false; } else { stat(0, 1); if (old) { d.x = old.x; d.y = old.y; } darts[i] = d; }
      }
    }
    editIdx = -1; chosen = null; $('cm-edit').hidden = true; paint();
  }

  // ---------- Ouverture et fermeture ----------
  // a : rien pour un essai libre, ou un jeu (voir PDCGames dans index.html) :
  //   state() -> { name, rem, dbl, out, over, pending, wait, players ou board, goal, live(fléchettes), choices(fléchettes), say }
  //   submit(total, fléchettes) -> true, ou false, ou un message d'erreur ; turn(joueur) et carry(fléchettes) sont facultatifs
  function open(a) {
    build(); far = !film && !!(window.PDCDeux && window.PDCDeux.screen() && window.PDCDeux.solo()); box.classList.toggle('far', far); box.classList.toggle('film', film); linkLine();
    [].forEach.call(box.querySelectorAll('[data-deux=""]'), function (b) { b.textContent = window.PDCDeux ? window.PDCDeux.label() : ''; });
    api = a || null; quick = !!a; chosen = null; $('cm-sw').hidden = !a; isOpen = true; darts = []; visitClosed = false; editIdx = -1; $('cm-edit').hidden = true;
    box.classList.add('show'); document.body.classList.add('cam-on');
    waiting = false;
    if (far) { setMode('play'); visitClosed = farCount > 0; status(visitClosed ? 'Retirez d\'abord les fléchettes de la cible.' : 'Lancez quand le deuxième téléphone est prêt.'); wake(); refresh(); }
    else { setMode('calib'); picker(); startCam(); refresh(); }
    if (window.PDCOnline) window.PDCOnline.showRemote($('cm-remote')); paint();
  }
  function close() {   // la touche Retour d'Android passe par retour.js
    if (!isOpen) return;
    isOpen = false; missStop(); clearTimeout(tapT); tapI = -1; stopCam(); fusion = null; seen = []; each(function () { tracker = null; }); api = null;
    box.classList.remove('show'); document.body.classList.remove('cam-on');
  }
  // ---------- Saisie classique ou vidéo : une barre en bas de tous les jeux ----------
  // Le dernier choix est gardé : un match ou un exercice lancé ensuite s'ouvre directement dans ce mode.
  var bar = null, lastKey = '', tapAt = 0;
  function toClassic() {
    var a = api, D = visitClosed ? [] : darts.slice();
    if (a) lset(K_MODE, 'classique');
    if (a && D.length) {
      if (a.carry) a.carry(D);
      if (window.PDCToast) window.PDCToast('Volée lue, pas encore enregistrée : ' + D.map(function (d) { return d.l; }).join(', ') + ' (' + sum() + ')');
    }
    close();
  }
  function game() {
    var L = window.PDCGames || [];
    for (var i = 0; i < L.length; i++) { var g = null; try { g = L[i](); } catch (e) {} if (g) return g; }
    return null;
  }
  function toVideo(g) {
    var st = g && g.state();
    if (!st || st.over || st.pending) { if (window.PDCToast) window.PDCToast(st && st.pending ? 'Désignez d\'abord qui commence la manche' : 'La partie est terminée'); return false; }
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    lset(K_MODE, 'video'); open(g); return true;
  }
  function follow() {
    if (isOpen) return;
    var g = game(); bar.hidden = !g; document.body.classList.toggle('has-vs', !!g);
    var k = g ? g.key : '';
    if (k === lastKey) return;
    lastKey = k;
    if (g && g.auto && ls(K_MODE) === 'video' && Date.now() - tapAt < 1500) { var st = g.state(); if (st && !st.over && !st.pending && !st.wait) toVideo(g); }
  }
  function initBar() {
    bar = document.createElement('div'); bar.className = 'vs-bar'; bar.id = 'vs-bar'; bar.hidden = true;
    bar.innerHTML = '<div class="vs-in">' + SW.replace('data-vs="c" class=""', 'data-vs="c" class="on"').replace('data-vs="v" class="on"', 'data-vs="v" class=""') + '</div>';
    document.body.appendChild(bar);
    bar.addEventListener('mousedown', function (e) { e.preventDefault(); });
    bar.addEventListener('click', function (e) { var b = e.target.closest('[data-vs]'); if (b && b.dataset.vs === 'v') toVideo(game()); });
    document.addEventListener('click', function () { tapAt = Date.now(); setTimeout(follow, 0); });
    setInterval(follow, 500); follow();
  }
  window.PDCCamera = { filmOn: filmOn, filmOff: filmOff, filmMsg: filmMsg, filmSnap: filmSnap, filmSay: filmSay, farOn: farOn, farOff: farOff, reopen: reopen, farMsg: farMsg, link: linkLine,
    back: function () { if (film) stopFilm(); else toClassic(); }, constraints: CAM, refresh: refresh, open: open, close: close, isOpen: function () { return isOpen; } };
  function init() { var t = document.getElementById('home-cam'); if (t) t.addEventListener('click', function () { open(null); }); initBar(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
