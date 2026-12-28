/* COPIE DE TEST : menu d'accueil en 3D.
   Les rubriques sont des panneaux posés sur une cible couchée. Glisser fait tourner, écarter deux doigts (ou tirer vers le bas)
   fait venir le menu vers soi, pincer (ou pousser vers le haut) l'éloigne, toucher le panneau de devant ouvre la rubrique.
   Rien n'est dupliqué : les panneaux sont construits à partir des tuiles de l'accueil classique et « cliquent » sur elles.
   Une tuile ajoutée à l'accueil apparaît donc d'elle-même ici. Aucune bibliothèque, fonctionne hors connexion. */
(function () {
  'use strict';
  var home = document.getElementById('view-home');
  if (!home || !window.CSS || !CSS.supports('transform-style', 'preserve-3d')) return;
  var KEY = 'pdc_test_menu3d';
  var ORDER = ['play', 'tournament', 'home-records', 'home-players', 'home-sound', 'home-photo', 'home-cam', 'home-salon', 'home-online', 'drill'];
  var W = 340, H = 430, D = 46, R = 590, BOARD = 860, PERSP = 1100, K0 = 0.25, K1 = 0.62, Z_START = 0.55, RAD = Math.PI / 180;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  var css = document.createElement('style');
  css.textContent =
    '.m3-stage { display: none; position: relative; isolation: isolate; overflow: hidden; height: 460px; border-radius: 26px; border: 1px solid rgba(255,255,255,.12); touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab; perspective: ' + PERSP + 'px; background: radial-gradient(90% 60% at 50% 30%, #24527f 0%, #12304f 45%, #081422 100%); }' +
    '.m3-stage:active { cursor: grabbing; }' +
    '.m3-card, .m3-front, .m3-floor { position: absolute; transform-style: preserve-3d; }' +
    '.m3-floor { left: 50%; top: 50%; width: 0; height: 0; }' +
    '.m3-floor > * { position: absolute; left: -' + BOARD + 'px; top: -' + BOARD + 'px; width: ' + 2 * BOARD + 'px; height: ' + 2 * BOARD + 'px; border-radius: 50%; }' +
    '.m3-edge { background: #05090e; } .m3-edge.up { background: #2b3440; }' +
    '.m3-card { left: calc(50% - ' + W / 2 + 'px); top: calc(50% - ' + H + 'px); width: ' + W + 'px; height: ' + H + 'px; margin: 0; padding: 0; border: 0; background: none; font: inherit; color: #fff; cursor: pointer; transform-origin: 50% 100%; -webkit-tap-highlight-color: transparent; outline: none; }' +
    '.m3-front { inset: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; text-align: left; padding: 30px 28px; background: linear-gradient(160deg, rgba(255,255,255,.2), rgba(255,255,255,0) 42%, rgba(0,0,0,.22)), var(--c); box-shadow: inset 0 0 0 3px rgba(255,255,255,.28); }' +
    '.m3-card:focus-visible .m3-front { box-shadow: inset 0 0 0 9px #fff; }' +
    '.m3-side { position: absolute; background: linear-gradient(rgba(0,0,0,.42), rgba(0,0,0,.42)), var(--c); } .m3-side.top { background: linear-gradient(rgba(255,255,255,.26), rgba(255,255,255,.26)), var(--c); }' +
    '.m3-side.l, .m3-side.r { top: 0; width: ' + D + 'px; height: ' + H + 'px; } .m3-side.top { left: 0; width: ' + W + 'px; height: ' + D + 'px; }' +
    '.m3-side.l { left: 0; transform-origin: 0 50%; transform: rotateY(90deg); } .m3-side.r { right: 0; transform-origin: 100% 50%; transform: rotateY(-90deg); } .m3-side.top { top: 0; transform-origin: 50% 0; transform: rotateX(-90deg); }' +
    '.m3-ico { position: absolute; left: 28px; top: 30px; width: 116px; height: 116px; fill: none; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; stroke: rgba(0,0,0,.38); pointer-events: none; } .m3-ico.on { stroke: var(--i, #fff); }' +
    '.m3-front b { font-family: var(--font-head); font-weight: 800; font-size: 45px; line-height: 1.04; letter-spacing: -.015em; transform: translateZ(14px); }' +
    '.m3-front span { font-size: 23px; line-height: 1.22; margin-top: 10px; opacity: .92; } .m3-front em { font-style: normal; font-weight: 700; font-size: 23px; line-height: 1.2; margin-top: 8px; color: var(--n, #ffd98a); } .m3-front em:empty { display: none; }' +
    '.m3-fog { position: absolute; inset: 0; background: #081422; opacity: 0; pointer-events: none; }' +
    '.m3-bar { display: flex; align-items: center; gap: 8px; margin: 10px 0 12px; } .m3-sw { margin-left: auto; }' +
    '.m3-hint { position: absolute; left: 50%; bottom: 10px; width: max-content; max-width: calc(100% - 24px); transform: translateX(-50%); padding: 7px 14px; border-radius: 14px; background: rgba(8,20,34,.78); transition: opacity .4s; z-index: 3000; margin: 0; text-align: center; text-wrap: balance; font-size: .78rem; line-height: 1.35; color: #dce6f0; pointer-events: none; }' +
    '.m3-bar button { font: inherit; font-size: .82rem; font-weight: 700; min-width: 48px; min-height: 48px; padding: 0 14px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; } .m3-bar .m3-z { font-size: 1.4rem; padding: 0; }' +
    '#view-home:not(.m3-on) .m3-z { display: none; } #view-home:not(.m3-on) .m3-bar { justify-content: flex-end; margin-top: 0; }' +
    '#view-home.m3-on .m3-stage { display: block; } #view-home.m3-on > .hero, #view-home.m3-on > .home-tiles, #view-home.m3-on > .toolbar { display: none; }';
  document.head.appendChild(css);

  function el(tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
  var stage = el('div', 'm3-stage'), bar = el('div', 'm3-bar');
  stage.setAttribute('role', 'group'); stage.setAttribute('aria-label', 'Menu en 3D');
  bar.innerHTML = '<button type="button" class="m3-z" data-z="-1" aria-label="Éloigner le menu">−</button><button type="button" class="m3-z" data-z="1" aria-label="Rapprocher le menu">+</button>' +
    '<button type="button" class="m3-sw"></button>';
  var hint = el('p', 'm3-hint', stage); hint.textContent = 'Glisse pour tourner, écarte deux doigts pour agrandir, touche pour ouvrir';
  home.insertBefore(bar, home.firstChild); home.insertBefore(stage, bar);

  // ---------- Panneaux, d'après les tuiles existantes ----------
  var PLAY_ICON = '<path d="M7 4.5v15l12-7.5z"/>';
  function key(t) { return t.id || t.dataset.go; }
  function rank(t) { var i = ORDER.indexOf(key(t)); return i < 0 ? ORDER.indexOf('home-photo') + 0.5 : i; }
  function colour(t) {
    if (key(t) === 'play') return ['#e0a02c', '#1b1408', '#5a2a00'];
    if (t.classList.contains('t-red')) return ['#b93422'];
    if (t.classList.contains('t-green')) return ['#0e7a53'];
    if (t.classList.contains('t-blue')) return ['#1f66a0'];
    if (t.classList.contains('t-gold')) return ['#2c323c', '#f0b94a'];
    return ['#4c5f76'];
  }
  var tiles = [home.querySelector('.hero-btn')].concat([].slice.call(home.querySelectorAll('.home-tiles .home-tile'))).filter(Boolean);
  tiles.sort(function (a, b) { return rank(a) - rank(b); });
  var N = tiles.length, STEP = 360 / N;
  var cards = tiles.map(function (t, i) {
    var play = key(t) === 'play', q = function (s) { return t.querySelector(s); }, c = colour(t);
    var name = play ? 'Nouvelle partie' : (q('b') || t).textContent, info = play ? 'Compter les points, seul ou à plusieurs' : (q('span') || {}).textContent || '';
    var src = play ? document.getElementById('home-play-note') : q('em');
    var card = el('button', 'm3-card', stage), icon = play ? PLAY_ICON : (q('svg') || {}).innerHTML || '';
    card.type = 'button'; card.style.setProperty('--c', c[0]);
    if (c[1]) card.style.setProperty('--i', c[1]);
    if (c[2]) { card.style.color = c[1]; card.style.setProperty('--n', c[2]); }
    ['l', 'r', 'top'].forEach(function (s) { el('i', 'm3-side ' + s, card); });
    var front = el('div', 'm3-front', card), fog = el('i', 'm3-fog', front);
    [6, 14, 22, 30].forEach(function (z) {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'm3-ico' + (z === 30 ? ' on' : ''));
      s.style.transform = 'translateZ(' + z + 'px)'; s.innerHTML = icon; front.appendChild(s);
    });
    el('b', '', front).textContent = name; el('span', '', front).textContent = info;
    var note = el('em', '', front), o = { el: card, tile: t, fog: fog, i: i };
    if (src) {
      var copy = function () { note.textContent = src.textContent; };
      copy(); new MutationObserver(copy).observe(src, { childList: true, characterData: true, subtree: true });
    }
    return o;
  });

  // ---------- La cible couchée ----------
  var floor = el('div', 'm3-floor'); stage.insertBefore(floor, stage.firstChild);
  (function () {
    var nums = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5], s = '', k;
    function pt(r, a) { return (r * Math.sin(a * RAD)).toFixed(1) + ' ' + (r * Math.cos(a * RAD)).toFixed(1); }
    function seg(r0, r1, a, col) { return '<path d="M' + pt(r0, a - 9) + 'L' + pt(r1, a - 9) + 'A' + r1 + ' ' + r1 + ' 0 0 0 ' + pt(r1, a + 9) + 'L' + pt(r0, a + 9) + 'A' + r0 + ' ' + r0 + ' 0 0 1 ' + pt(r0, a - 9) + 'Z" fill="' + col + '"/>'; }
    s += '<circle r="858" fill="#10151b" stroke="#8a949f" stroke-width="4"/>';
    for (k = 0; k < 20; k++) {
      var a = k * 18, d = k % 2 === 0, base = d ? '#15181c' : '#cdbb94', hot = d ? '#a82c1e' : '#0f7049';
      s += seg(60, 660, a, base) + seg(390, 430, a, hot) + seg(620, 660, a, hot);
      s += '<text transform="translate(' + pt(765, a) + ') rotate(' + (-a) + ')" y="34" font-size="98" font-weight="700" text-anchor="middle" fill="#dfe6ee" font-family="Outfit, sans-serif">' + nums[k] + '</text>';
    }
    s += '<circle r="64" fill="#0f7049" stroke="#aab3bd" stroke-width="4"/><circle r="28" fill="#a82c1e" stroke="#aab3bd" stroke-width="4"/>';
    s += '<defs><radialGradient id="m3sh"><stop offset="0" stop-color="#000" stop-opacity=".85"/><stop offset=".55" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>';
    for (k = 0; k < N; k++) s += '<ellipse rx="225" ry="105" fill="url(#m3sh)" transform="translate(' + pt(R - 10, k * STEP) + ') rotate(' + (-k * STEP) + ')"/>';
    [['m3-edge', 44], ['m3-edge', 28], ['m3-edge up', 12]].forEach(function (e) { el('i', e[0], floor).style.transform = 'translateY(' + e[1] + 'px) rotateX(90deg)'; });
    var b = el('div', '', floor); b.style.transform = 'rotateX(90deg)';
    b.innerHTML = '<svg viewBox="-860 -860 1720 1720" width="100%" height="100%" aria-hidden="true">' + s + '</svg>';
  })();

  // ---------- Placement ----------
  var rot = 0, rotTo = 0, zoom = Z_START, zoomTo = Z_START, sw = 0, sh = 0, mag = 1, raf = 0, last = 0, drag = null, opening = false;
  function mix(a, b, t) { return a + (b - a) * t; }
  function front() { return ((Math.round(-rotTo / STEP) % N) + N) % N; }
  function draw() {
    var fit = Math.min(sw / 380, sh / 440), k = K0 * Math.pow(K1 / K0, zoom) * fit, t = mix(sh > sw * 1.3 ? 50 : 40, 5, Math.min(1, zoom)), st = Math.sin(t * RAD), ct = Math.cos(t * RAD), oy = 0, n;
    function py(y, z) { var zz = (-y * st + z * ct) * k; return ((y * ct + z * st) * k + oy) * PERSP / (PERSP - zz); }
    var f = PERSP / (PERSP - R * ct * k), w = Math.min(1, Math.max(0, zoom));
    for (n = 0; n < 3; n++) oy -= (mix(py(-H, -R), py(-H, R), w) + mix(py(0, R + 200), py(0, R), w)) / 2 / f;   // centre la vue
    mag = f * k * R;
    // Chaque panneau a sa propre scène, empilée selon la distance : le navigateur n'a pas à découper des plans qui se croisent.
    var view = 'translate3d(0,' + oy.toFixed(2) + 'px,0) scale3d(' + k.toFixed(4) + ',' + k.toFixed(4) + ',' + k.toFixed(4) + ') rotateX(' + (-t).toFixed(2) + 'deg) ';
    floor.style.transform = view + 'rotateY(' + rot.toFixed(2) + 'deg)';
    cards.forEach(function (c) {
      var a = (c.i * STEP + rot) * RAD, s = Math.sin(a), co = Math.cos(a);
      c.el.style.zIndex = Math.round(co * 1000) + 1001;
      c.el.style.transform = view + 'translate3d(' + (R * s).toFixed(1) + 'px,0,' + (R * co).toFixed(1) + 'px) rotateY(' + (38 * s).toFixed(2) + 'deg) rotateX(' + (t * 0.45).toFixed(2) + 'deg)';
      c.fog.style.opacity = ((1 - co) / 2 * mix(0.3, 0.75, w)).toFixed(3);
    });
  }
  function tick(now) {
    raf = 0; if (!sw) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016), e = calm.matches ? 1 : 1 - Math.exp(-dt * (drag ? 32 : 9)); last = now;
    rot += (rotTo - rot) * e; zoom += (zoomTo - zoom) * e;
    if (Math.abs(rotTo - rot) < 0.03 && Math.abs(zoomTo - zoom) < 0.0008) { rot = rotTo; zoom = zoomTo; draw(); return; }
    draw(); raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function clampZ(z) { return Math.max(0, Math.min(1, z)); }
  function toFront(i) { var d = -i * STEP - rotTo; rotTo += d - 360 * Math.round(d / 360); wake(); }
  function measure() {
    if (!home.classList.contains('m3-on') || !stage.offsetWidth) { sw = 0; return; }
    var nav = document.getElementById('bottom-nav'), top = stage.getBoundingClientRect().top + window.scrollY;
    var h = Math.max(220, Math.min(680, Math.floor(window.innerHeight - top - (nav ? nav.offsetHeight : 0) - bar.offsetHeight - 24)));
    if (stage.offsetHeight !== h) stage.style.height = h + 'px';
    sw = stage.clientWidth; sh = h; draw(); wake();
  }

  // ---------- Gestes ----------
  var pts = {}, moved = false, speed = 0;
  function list() { return Object.keys(pts).map(function (k) { return pts[k]; }); }
  function begin() {
    var l = list();
    if (!l.length) { drag = null; return; }
    drag = { two: l.length > 1, x: l[0].x, y: l[0].y, rot: rotTo, zoom: zoomTo, axis: '', d: l.length > 1 ? Math.max(20, Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y)) : 0 };
  }
  stage.addEventListener('pointerdown', function (e) {
    if (opening || (e.pointerType === 'mouse' && e.button)) return;
    if (!list().length) moved = false;
    pts[e.pointerId] = { x: e.clientX, y: e.clientY, t: e.timeStamp }; speed = 0; begin();
    if (drag.two) moved = true;
  });
  window.addEventListener('pointermove', function (e) {
    var p = pts[e.pointerId]; if (!p || !drag) return;
    var dt = Math.max(1, e.timeStamp - p.t), step = e.clientX - p.x;
    p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
    if (drag.two) {
      var l = list(), d = Math.max(20, Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y));
      zoomTo = clampZ(drag.zoom + Math.log(d / drag.d) / Math.log(K1 / K0)); wake(); return;
    }
    var dx = p.x - drag.x, dy = p.y - drag.y;
    if (!drag.axis) {
      if (Math.hypot(dx, dy) < 9) return;
      drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'; moved = true;
      if (e.pointerType === 'mouse') try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    }
    if (drag.axis === 'x') { rotTo = drag.rot + dx / mag / RAD; speed = speed * 0.6 + step / dt * 0.4; }
    else zoomTo = clampZ(drag.zoom + dy / 260);
    wake();
  });
  function end(e) {
    var p = pts[e.pointerId]; if (!p) return;
    var turning = drag && drag.axis === 'x', fling = e.timeStamp - p.t < 80 ? speed * 170 / mag / RAD : 0;
    delete pts[e.pointerId]; begin();
    if (drag) return;
    if (moved) { hint.style.opacity = 0; setTimeout(function () { moved = false; }, 60); }   // l'aide s'efface dès le premier geste réussi
    if (turning) {   // s'arrête toujours avec un panneau bien en face
      var from = Math.round(rot / STEP), to = Math.round((rotTo + fling) / STEP);
      if (to === from && Math.abs(speed) > 0.35) to += speed > 0 ? 1 : -1;
      rotTo = to * STEP;
    }
    wake();
  }
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  stage.addEventListener('wheel', function (e) { e.preventDefault(); zoomTo = clampZ(zoomTo - e.deltaY / 900); wake(); }, { passive: false });
  stage.addEventListener('keydown', function (e) {
    var f = front(), k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowLeft') { f = (f + (k === 'ArrowRight' ? 1 : N - 1)) % N; toFront(f); cards[f].el.focus({ preventScroll: true }); }
    else if (k === 'ArrowDown' || k === '+') zoomTo = clampZ(zoomTo + 0.2);
    else if (k === 'ArrowUp' || k === '-') zoomTo = clampZ(zoomTo - 0.2);
    else return;
    e.preventDefault(); wake();
  });
  stage.addEventListener('scroll', function () { stage.scrollTop = stage.scrollLeft = 0; });
  cards.forEach(function (c) {
    c.el.addEventListener('focus', function () { if (!list().length && c.el.matches(':focus-visible')) toFront(c.i); });
    c.el.addEventListener('click', function () {
      if (moved || opening) { if (!opening) moved = false; return; }
      if (front() !== c.i) { toFront(c.i); if (zoomTo < Z_START) { zoomTo = Z_START; } return; }   // de côté : vient d'abord devant
      open(c);
    });
  });
  function open(c) {
    if (calm.matches) { c.tile.click(); return; }
    var back = zoomTo; opening = true; zoomTo = 1.25; wake();
    setTimeout(function () { opening = false; zoomTo = back; c.tile.click(); if (sw) wake(); }, 240);
  }

  // ---------- Boutons et choix du menu ----------
  function set(on) {
    home.classList.toggle('m3-on', on); bar.querySelector('.m3-sw').textContent = on ? 'Menu classique' : 'Menu en 3D';
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    measure();
  }
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.z) { zoomTo = clampZ(zoomTo + 0.225 * b.dataset.z); hint.style.opacity = 0; wake(); } else set(!home.classList.contains('m3-on'));
  });
  new ResizeObserver(measure).observe(stage); window.addEventListener('resize', measure);
  var saved = null; try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (!calm.matches) { rot = -110; zoom = 0; }   // arrivée : la cible tourne et s'approche une fois
  set(saved !== '0');
})();
