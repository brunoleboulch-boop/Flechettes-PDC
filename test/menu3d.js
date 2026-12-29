/* COPIE DE TEST : menu d'accueil en 3D.
   Les rubriques sont des panneaux posés sur une cible couchée. Glisser fait tourner, écarter deux doigts (ou tirer vers le bas)
   fait venir le menu vers soi, pincer (ou pousser vers le haut) l'éloigne, toucher le panneau de devant ouvre la rubrique.
   Toute la scène est peinte dans UNE seule image par la carte graphique (WebGL). La première version empilait une centaine de
   calques CSS : la mémoire d'un vrai téléphone n'y suffisait pas, des morceaux de panneaux et la cible manquaient.
   Rien n'est dupliqué : les panneaux sont construits à partir des tuiles de l'accueil classique et « cliquent » sur elles.
   Une tuile ajoutée à l'accueil apparaît donc d'elle-même ici. Les rubriques ont chacune une petite roue du même dessin (voir « Petites
   roues ») : une seule image est partagée, elle passe d'une roue à l'autre. Aucune bibliothèque, fonctionne hors connexion. */
(function () {
  'use strict';
  var home = document.getElementById('view-home'), cv = document.createElement('canvas');
  var gl = home && cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return;   // téléphone sans WebGL 2 : l'accueil classique reste en place
  var KEY = 'pdc_test_menu3d';
  var ORDER = ['play', 'tournament', 'home-records', 'home-players', 'home-sound', 'home-photo', 'home-cam', 'home-salon', 'home-online', 'drill'];
  var W = 340, H = 430, D = 46, R0 = 590, R = R0, BOARD = 860, PERSP = 1100, K0 = 0.25, K1 = 0.62, Z_START = 0.5, RAD = Math.PI / 180, TX = 2;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  var css = document.createElement('style'), L = 'html.m3-look ';
  css.textContent =
    '.m3-stage { display: none; position: relative; isolation: isolate; overflow: hidden; height: 460px; border-radius: 26px; border: 1px solid rgba(255,255,255,.12); touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; cursor: grab; background: radial-gradient(90% 60% at 50% 30%, #24527f 0%, #12304f 45%, #081422 100%); }' +
    '.m3-stage:active { cursor: grabbing; } .m3-stage canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; }' +
    '.m3-key { position: absolute; left: 50%; top: 50%; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); }' +
    '.m3-title { position: absolute; left: 0; right: 0; top: 16px; margin: 0; text-align: center; pointer-events: none; font-family: var(--font-head); font-weight: 900; font-size: 2.1rem; line-height: 1; letter-spacing: -.02em; color: #fff; text-shadow: 0 1px 0 #8fa3b8, 0 2px 0 #71869c, 0 3px 0 #566a80, 0 4px 0 #3a4c60, 0 5px 0 #22313f, 0 10px 14px rgba(0,0,0,.5); } .m3-title span { color: #ffc65a; text-shadow: 0 1px 0 #c08a28, 0 2px 0 #a07018, 0 3px 0 #80560f, 0 4px 0 #5c3c08, 0 5px 0 #3a2504, 0 10px 14px rgba(0,0,0,.5); }' +
    '.m3-hint { position: absolute; left: 50%; bottom: 10px; width: max-content; max-width: calc(100% - 24px); transform: translateX(-50%); padding: 7px 14px; border-radius: 14px; background: rgba(8,20,34,.78); transition: opacity .4s; margin: 0; text-align: center; text-wrap: balance; font-size: .78rem; line-height: 1.35; color: #dce6f0; pointer-events: none; }' +
    '.m3-bar { display: flex; align-items: center; gap: 8px; margin: 10px 0 12px; } .m3-sw { margin-left: auto; }' +
    '.m3-bar button { font: inherit; font-size: .82rem; font-weight: 700; min-width: 48px; min-height: 48px; padding: 0 14px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; } .m3-bar .m3-z { font-size: 1.4rem; padding: 0; }' +
    '#view-home:not(.m3-on) .m3-z { display: none; } #view-home:not(.m3-on) .m3-bar { justify-content: flex-end; margin-top: 0; }' +
    '#view-home.m3-on .m3-stage { display: block; } #view-home.m3-on > .hero, #view-home.m3-on > .home-tiles, #view-home.m3-on > .toolbar { display: none; }' +
    '.m3-small, .m3-cap { display: none; } html.m3-gl.m3-look .m3-small { display: block; height: 290px; margin: 0 0 10px; border-radius: 18px; touch-action: pan-y; } html.m3-gl.m3-look .m3-src { display: none !important; }' +
    'html.m3-gl.m3-look .m3-cap { display: flex; align-items: center; gap: 14px; min-height: 60px; margin: 0 5px 18px 0; } .m3-cap > div { flex: 1; min-width: 0; } .m3-cap b { display: block; font-family: var(--font-head); font-weight: 800; font-size: 1.2rem; line-height: 1.15; } .m3-cap small { display: block; margin-top: 3px; font-size: .82rem; line-height: 1.35; color: var(--ink-soft); } .m3-cap button { flex: none; min-height: 48px; } .m3-cap button[hidden] { display: none; }' +
    'html.m3-gl.m3-look .m3-only > .m3-cap ~ * { display: none !important; }' +
    // Bandeau du haut et barre du bas : les blocs sont peints dans une image derrière les vrais textes et boutons.
    '.m3-back { display: none; } ' + L + '.m3-back { display: block; position: absolute; left: 0; top: 0; z-index: -1; pointer-events: none; }' +
    L + '#app-header { box-sizing: border-box; margin-left: calc(50% - var(--m3w, 100vw) / 2); margin-right: calc(50% - var(--m3w, 100vw) / 2); grid-template-columns: 48px 1fr auto; column-gap: 14px; align-content: start; height: calc(env(safe-area-inset-top, 0px) + 90px); padding: calc(env(safe-area-inset-top, 0px) + 15px) 27px 0; background: radial-gradient(80% 130% at 50% 0%, #1b4065 0%, #0d2239 60%, #081422 100%); border-bottom: 0; -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: 0 8px 18px -8px rgba(0,0,0,.75); }' +
    L + '#app-header img { width: 46px !important; height: 46px !important; box-sizing: border-box; border: 2px solid #f0b94a !important; box-shadow: 1px 0 0 #c98f2c, 2px 0 0 #8f641a, 3px 0 0 #c98f2c, 4px 1px 0 #8f641a, 5px 1px 0 #6d4a10, 8px 5px 8px rgba(0,0,0,.45); cursor: pointer; }' +
    L + '#app-header img.spin { animation: m3spin .9s cubic-bezier(.3,.1,.2,1); } @keyframes m3spin { from { transform: rotateY(-360deg); } to { transform: rotateY(0); } }' +
    L + '#app-header h1 { font-size: 1.28rem; color: #fff; text-shadow: 0 1px 0 #7f93a8, 0 2px 0 #5c7086, 0 3px 0 #2a3b4d, 0 5px 6px rgba(0,0,0,.45); } ' + L + '#app-header h1 .gold { color: #ffc65a; text-shadow: 0 1px 0 #b07a1e, 0 2px 0 #8a5c12, 0 3px 0 #4d3206, 0 5px 6px rgba(0,0,0,.45); }' +
    L + '#app-header .club-sub { color: #d4e2f0; margin-top: 4px; letter-spacing: .1em; white-space: nowrap; }' +
    L + '.hdr-btn, ' + L + '.m3-bar button { border: 0; color: #fff; background: linear-gradient(160deg, rgba(255,255,255,.22), rgba(255,255,255,0) 50%), #4c5f76; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.28), 0 2px 0 #35445a, 0 4px 0 #283548, 0 6px 0 #1c2737, 0 10px 12px -2px rgba(0,0,0,.55); }' +
    L + '.hdr-btn { width: 44px; height: 44px; } ' + L + '.m3-bar button { border-radius: 6px; } ' + L + '.m3-bar { margin-bottom: 18px; }' +
    L + '.hdr-btn:active, ' + L + '.m3-bar button:active { transform: translateY(5px); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.28), 0 1px 0 #1c2737; }' +
    L + '.bottom-nav { height: calc(89px + env(safe-area-inset-bottom, 0px)); overflow: hidden; border-top: 0; -webkit-backdrop-filter: none; backdrop-filter: none; background: linear-gradient(#1b4065, #12304f 16%, #081422); }' +
    L + '.bottom-nav .bn-in { box-sizing: border-box; max-width: 560px; gap: 10px; padding: 16px 14px 15px; }' +
    L + '.bottom-nav button, ' + L + '.bottom-nav button.on { min-width: 0; height: 58px; padding: 5px 0 6px; font-size: min(.74rem, 2.85vw); font-weight: 700; letter-spacing: -.02em; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,.35); } ' + L + '.bottom-nav button.on { color: var(--t, #fff); font-weight: 800; text-shadow: none; }' +
    '@media (min-width: 700px) { #view-home.m3-on { max-width: 1000px; } html.m3-gl.m3-look .dr-wrap:has(.m3-small) { max-width: 900px; } html.m3-gl.m3-look #view-play:has(.m3-small), html.m3-gl.m3-look #records-panel { max-width: 760px !important; } ' + L + '.bottom-nav .bn-in { max-width: min(94vw, 900px); gap: 34px; } ' + L + '.bottom-nav button, ' + L + '.bottom-nav button.on { font-size: .92rem; } }' +
    L + '.bottom-nav button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }' +
    L + '.bottom-nav button svg, ' + L + '.bottom-nav button.on svg { width: 25px; height: 25px; margin: 0 auto 3px; padding: 0; background: none; }' +
    L + '.wrap { padding-bottom: calc(108px + env(safe-area-inset-bottom, 0px)); } ' + L + '.sl-pop { bottom: calc(98px + env(safe-area-inset-bottom)); }' +
    '@media (prefers-reduced-motion: reduce) { #app-header img.spin { animation: none !important; } }';
  document.head.appendChild(css);

  function el(tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  var stage = el('div', 'm3-stage'), bar = el('div', 'm3-bar');
  stage.setAttribute('role', 'group'); stage.setAttribute('aria-label', 'Menu en 3D');
  bar.innerHTML = '<button type="button" class="m3-z" data-z="-1" aria-label="Éloigner le menu">−</button><button type="button" class="m3-z" data-z="1" aria-label="Rapprocher le menu">+</button><button type="button" class="m3-sw"></button>';
  var slogan = el('p', 'm3-title', stage); slogan.innerHTML = 'Pornic vise <span>juste</span>.';
  cv.setAttribute('aria-hidden', 'true'); stage.appendChild(cv);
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
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; }); }
  var tiles = [home.querySelector('.hero-btn')].concat([].slice.call(home.querySelectorAll('.home-tiles .home-tile'))).filter(Boolean);
  tiles.sort(function (a, b) { return rank(a) - rank(b); });
  function makeCard(st, i, o) {   // o : tile, col, ink, ico, note… ; ajoute le bouton invisible utilisé au clavier et par les lecteurs d'écran
    o.i = i; o.rgb = rgb(o.col); o.icoRgb = rgb(o.icoCol || o.ink); o.quad = null; o.key = el('button', 'm3-key', st);
    o.key.type = 'button'; o.key.textContent = o.name + '. ' + o.info; return o;
  }
  // Une roue : ses panneaux, son rayon, sa position. arc = quatre choix ou moins, en éventail, sans boucler.
  function makeWheel(st, list, small) {
    var n = list.length, arc = n < 5, step = arc ? 50 : 360 / n;
    var w = { stage: st, cards: list, N: n, STEP: step, R: Math.max(540, (W + 25) / 2 / Math.sin(step / 2 * RAD)), arc: arc, small: small, per: n < 8 ? 2.7 : 2.1, rot: 0, rotTo: 0, zoom: Z_START, zoomTo: Z_START, user: false };
    list.forEach(function (c) {
      c.key.addEventListener('focus', function () { if (wheel !== w) return; focused = c.key.matches(':focus-visible') ? c.i : -1; toFront(c.i); });
      c.key.addEventListener('blur', function () { focused = -1; wake(); });
      c.key.addEventListener('click', function () { if (wheel === w) choose(c); });
    });
    return w;
  }
  var homeCards = tiles.map(function (t, i) {
    var play = key(t) === 'play', q = function (s) { return t.querySelector(s); }, c = colour(t), src = play ? document.getElementById('home-play-note') : q('em');
    var o = makeCard(stage, i, { tile: t, col: c[0], ink: play ? c[1] : '#ffffff', icoCol: c[1], noteCol: c[2] || '#ffd98a',
      name: play ? 'Nouvelle partie' : (q('b') || t).textContent, info: play ? 'Compter les points, seul ou à plusieurs' : (q('span') || {}).textContent || '',
      note: src ? src.textContent : '', icon: play ? PLAY_ICON : (q('svg') || {}).innerHTML || '' });
    if (src) new MutationObserver(function () { if (src.textContent === o.note) return; o.note = src.textContent; if (o.tex) { paintCard(o); wake(); } }).observe(src, { childList: true, characterData: true, subtree: true });
    return o;
  });

  // ---------- Dessins (une image par panneau, une pour la cible) ----------
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function shapes(x, markup) {   // trace un pictogramme SVG simple : path, circle, rect
    var s = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + markup + '</svg>', 'image/svg+xml').documentElement;
    [].forEach.call(s.children, function (e) {
      var a = function (n) { return +e.getAttribute(n) || 0; };
      if (e.tagName === 'path') { x.stroke(new Path2D(e.getAttribute('d'))); return; }
      x.beginPath();
      if (e.tagName === 'circle') x.arc(a('cx'), a('cy'), a('r'), 0, 7);
      else if (e.tagName === 'rect') { if (x.roundRect) x.roundRect(a('x'), a('y'), a('width'), a('height'), a('rx')); else x.rect(a('x'), a('y'), a('width'), a('height')); }
      x.stroke();
    });
  }
  function wrap(x, text, w, max) {
    var out = [], line = '';
    String(text).split(/\s+/).forEach(function (m) { var t = line ? line + ' ' + m : m; if (line && x.measureText(t).width > w) { out.push(line); line = m; } else line = t; });
    if (line) out.push(line);
    if (out.length > max) { out.length = max; out[max - 1] += '…'; }
    return out;
  }
  function paintSmall(o) {   // petite roue : un pictogramme ou un grand nombre, et un nom écrit gros
    var t = 1.25, c = canvas(W * t, H * t), x = c.getContext('2d'), size = 70, lines, y = H - 38, i, e;
    x.scale(t, t); ground(x, o);
    do { size -= 4; x.font = '800 ' + size + 'px Outfit, sans-serif'; lines = wrap(x, o.name, W - 44, 9); } while (size > 34 && (lines.length > (o.big ? 2 : 3) || lines.some(function (l) { return x.measureText(l).width > W - 44; })));
    function put(txt, px, py) { if (o.ink === '#ffffff') { x.fillStyle = 'rgba(0,0,0,.32)'; for (e = 4; e > 0; e--) x.fillText(txt, px + e, py + e); } x.fillStyle = o.ink; x.fillText(txt, px, py); }
    if (o.big && o.big === o.name) { x.textAlign = 'center'; size = 172; x.font = '800 172px Outfit, sans-serif'; while (x.measureText(o.big).width > W - 40) { size -= 6; x.font = '800 ' + size + 'px Outfit, sans-serif'; } put(o.big, W / 2, H / 2 + size * 0.35); }
    else {
      for (i = lines.length - 1; i >= 0; i--) { put(lines[i], 24, y); y -= size * 1.03; }
      if (o.big) { x.font = '800 130px Outfit, sans-serif'; put(o.big, 22, 138); }
    }
    o.tex = upload(o.tex, c); paintIcon(o);
  }
  function paintIcon(o) {
    if (o.ico || !o.icon) return;
    var c = canvas(256, 256), x = c.getContext('2d'); x.scale(256 / 24, 256 / 24); x.lineWidth = 2; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#fff'; shapes(x, o.icon); o.ico = upload(null, c);
  }
  function ground(x, o) {
    x.fillStyle = o.col; x.fillRect(0, 0, W, H);
    var g = x.createLinearGradient(0, 0, W * 0.6, H); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(0.42, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.22)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
  }
  function paintCard(o) {
    var c = canvas(W * TX, H * TX), x = c.getContext('2d'), w = W - 56, y = H - 30;
    x.scale(TX, TX); ground(x, o);
    x.textBaseline = 'alphabetic';
    function block(lines, size, lh, col, ext) {   // écrit de bas en haut
      for (var i = lines.length - 1; i >= 0; i--) {
        if (ext && col === '#ffffff') { x.fillStyle = 'rgba(0,0,0,.3)'; for (var e = 3; e > 0; e--) x.fillText(lines[i], 28 + e, y - size * 0.2 + e); }
        x.fillStyle = col; x.fillText(lines[i], 28, y - size * 0.2); y -= lh;
      }
    }
    if (o.note) { x.font = '700 23px "DM Sans", sans-serif'; block(wrap(x, o.note, w, 2), 23, 28, o.noteCol); y -= 8; }
    x.font = '500 23px "DM Sans", sans-serif'; block(wrap(x, o.info, w, 4), 23, 28, o.ink); y -= 10;
    x.font = '800 45px Outfit, sans-serif'; if ('letterSpacing' in x) x.letterSpacing = '-0.7px'; block(wrap(x, o.name, w, 3), 45, 47, o.ink, true);
    o.tex = upload(o.tex, c);
    paintIcon(o);
  }
  var NUMS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  function boardSegs(fn) {   // fn(rayon intérieur, rayon extérieur, angle, couleur)
    for (var k = 0; k < 20; k++) { var d = k % 2 === 0, hot = d ? '#a82c1e' : '#0f7049'; fn(60, 660, k * 18, d ? '#15181c' : '#cdbb94'); fn(390, 430, k * 18, hot); fn(620, 660, k * 18, hot); }
  }
  var boardTex = null, shadowTex = null, SIDE = 1536;
  function paintBoard() {
    var c = canvas(SIDE, SIDE), x = c.getContext('2d'), k; x.scale(SIDE / 1720, SIDE / 1720); x.translate(860, 860);
    function disc(r, f) { x.beginPath(); x.arc(0, 0, r, 0, 7); x.fillStyle = f; x.fill(); }
    disc(859, '#8a949f'); disc(853, '#10151b');
    boardSegs(function (r0, r1, a, col) { var m = Math.PI / 2 - a * RAD, h = 9 * RAD; x.beginPath(); x.arc(0, 0, r1, m - h, m + h); x.arc(0, 0, r0, m + h, m - h, true); x.closePath(); x.fillStyle = col; x.fill(); });
    x.font = '700 98px Outfit, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#dfe6ee';
    for (k = 0; k < 20; k++) { x.save(); x.rotate(-k * 18 * RAD); x.fillText(NUMS[k], 0, 799); x.restore(); }
    disc(66, '#aab3bd'); disc(62, '#0f7049'); disc(30, '#aab3bd'); disc(26, '#a82c1e');
    boardTex = upload(boardTex, c);
    c = canvas(128, 128); x = c.getContext('2d'); var g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.55, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); shadowTex = upload(shadowTex, c);
  }

  // ---------- Carte graphique ----------
  var prog, U, vaoBox, vaoRim, nRim, ready = false, focused = -1, aniso = null;
  function upload(tex, c) {
    tex = tex || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    c.width = c.height = 0;   // rend tout de suite la mémoire du dessin
    return tex;
  }
  function mesh(data) {
    var v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    return v;
  }
  // un sommet = position (3), coordonnées dans l'image (2), teinte : 0 image, 1 côté, 2 dessus
  function quad(a, b, c, d, s) { var p = [a.concat(0, 0, s), b.concat(1, 0, s), c.concat(1, 1, s), d.concat(0, 1, s)]; return [].concat(p[0], p[1], p[2], p[0], p[2], p[3]); }
  function initGL() {
    var vs = '#version 300 es\nlayout(location=0) in vec3 p; layout(location=1) in vec3 q; uniform mat4 m; out vec3 v; void main(){ v = q; gl_Position = m * vec4(p, 1.); }';
    var fs = '#version 300 es\nprecision mediump float; in vec3 v; uniform sampler2D t; uniform vec3 col; uniform float fog, tint, foc, glo; out vec4 o; void main(){ vec4 c;' +
      ' if (v.z > 1.5) c = vec4(mix(col, vec3(1.), .26), 1.); else if (v.z > .5) c = vec4(col * .55, 1.);' +
      ' else { c = texture(t, v.xy); if (tint > .5) c = vec4(col, 1.) * c.a; else if (glo > -5.) { float b = v.x + v.y * .35 - glo; c.rgb += vec3(.13) * exp(-b * b * 22.); vec2 e = min(v.xy, 1. - v.xy); if (foc > .5 && min(e.x * 340., e.y * 430.) < 9.) c = vec4(1.); } }' +
      ' o = vec4(mix(c.rgb, vec3(.031, .078, .133) * c.a, fog), c.a); }';
    prog = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) { var h = gl.createShader(s[0]); gl.shaderSource(h, s[1]); gl.compileShader(h); gl.attachShader(prog, h); });
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    U = {}; ['m', 't', 'col', 'fog', 'tint', 'foc', 'glo'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    var a = W / 2;
    vaoBox = mesh([].concat(
      quad([-a, -H, -D], [-a, -H, 0], [-a, 0, 0], [-a, 0, -D], 1), quad([a, -H, 0], [a, -H, -D], [a, 0, -D], [a, 0, 0], 1), quad([-a, -H, -D], [a, -H, -D], [a, -H, 0], [-a, -H, 0], 2),
      quad([-a, -H, 0], [a, -H, 0], [a, 0, 0], [-a, 0, 0], 0),                                   // face : sommets 18 à 23
      quad([-a + 28, -H + 30, 0], [-a + 144, -H + 30, 0], [-a + 144, -H + 146, 0], [-a + 28, -H + 146, 0], 0),   // pictogramme : 24 à 29
      quad([-BOARD, 0, -BOARD], [BOARD, 0, -BOARD], [BOARD, 0, BOARD], [-BOARD, 0, BOARD], 0),   // cible : 30 à 35
      quad([-225, -2, -115], [225, -2, -115], [225, -2, 95], [-225, -2, 95], 0)));                 // ombre : 36 à 41
    var rim = [], n = 96, i;
    for (i = 0; i < n; i++) [[0, 12, 2], [12, 44, 1]].forEach(function (h) {
      var p = function (j, y) { var an = j / n * 2 * Math.PI; return [BOARD * Math.sin(an), y, BOARD * Math.cos(an)]; };
      rim = rim.concat(quad(p(i, h[0]), p(i + 1, h[0]), p(i + 1, h[1]), p(i, h[1]), h[2]));
    });
    vaoRim = mesh(rim); nRim = rim.length / 6; gl.bindVertexArray(null);
    paintBoard(); wheels.forEach(function (w) { w.cards.forEach(function (c) { c.tex = c.ico = null; }); w.painted = false; });
    return true;
  }
  // matrices 4 × 4 rangées par lignes
  function mul(a, b) { var o = [], i, j; for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) o.push(a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + a[i * 4 + 3] * b[12 + j]); return o; }
  function mv(x, y, z) { return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1]; }
  function sc(k) { return [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]; }
  function rx(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; }
  function ry(a) { var c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]; }
  function setM(m) { gl.uniformMatrix4fv(U.m, true, m); }

  // ---------- Placement ----------
  var wheels = [], wheel = null, cards = [], N = 1, STEP = 36, homeStage = stage;
  // La roue visible prête ses réglages au dessin et aux gestes ; l'image unique (cv) est déplacée dans son cadre.
  function use(w) {
    if (wheel === w) return;
    if (wheel) {
      wheel.rot = wheel.rotTo = rotTo; wheel.zoom = wheel.zoomTo = opening ? wheel.zoomTo : zoomTo;
      if (wheel.small && ready) { wheel.cards.forEach(function (c) { gl.deleteTexture(c.tex); if (c.ico) gl.deleteTexture(c.ico); c.tex = c.ico = null; }); wheel.painted = false; }   // une petite roue quittée rend sa mémoire
    }
    wheel = w; stage = w.stage; cards = w.cards; N = w.N; STEP = w.STEP; R = w.R; rot = w.rot; rotTo = w.rotTo; zoom = w.zoom; zoomTo = w.zoomTo; drag = null; pts = {}; focused = -1;
    if (!w.seen && !calm.matches) { w.seen = true; rot = rotTo - (w.small ? 70 : 110); if (!w.small) zoom = 0; }   // arrivée : la roue tourne une fois
    if (cv.parentNode !== stage) stage.insertBefore(cv, stage.querySelector('.m3-hint'));
  }
  function pick() {
    var w = wheels.filter(function (o) { return o.stage.offsetWidth > 0; })[0];
    if (w) use(w);
    measure();
  }
  var rot = 0, rotTo = 0, zoom = Z_START, zoomTo = Z_START, sw = 0, sh = 0, mag = 1, raf = 0, last = 0, drag = null, opening = false;
  function front() { var i = Math.round(-rotTo / STEP); return wheel.arc ? clamp(i, 0, N - 1) : ((i % N) + N) % N; }
  // ---------- Cadrage ----------
  function rim() { return wheel.small ? R + 170 : BOARD * R / R0; }   // rayon du socle
  // Contour de toute la scène (panneaux dans toutes les positions, et socle) : x et y à l'écran avant décalage, et agrandissement dû à la perspective
  function outline(k, t, P) {
    var st = Math.sin(t * RAD), ct = Math.cos(t * RAD), l = t * 0.45 * RAD, B = rim(), out = [];
    function add(x, y, z) { var g = P / (P - (-y * st + z * ct) * k); out.push([Math.abs(x * k * g), (y * ct + z * st) * k, g]); }
    for (var a = 0; a < 360; a += 15) {
      var s = Math.sin(a * RAD), c = Math.cos(a * RAD), q = 38 * s * RAD;
      add(B * s, 0, B * c); add(B * s, 60, B * c);
      [-W / 2, W / 2].forEach(function (x) { [0, -H].forEach(function (y) { var z = y * Math.sin(l); add(R * s + x * Math.cos(q) + z * Math.sin(q), y * Math.cos(l), R * c - x * Math.sin(q) + z * Math.cos(q)); }); });
    }
    return out;
  }
  function span(o, oy) { var lo = 1e9, hi = -1e9, x = 0; o.forEach(function (p) { var y = (p[1] + oy) * p[2]; lo = Math.min(lo, y); hi = Math.max(hi, y); x = Math.max(x, p[0]); }); return { lo: lo, hi: hi, x: x }; }
  function centre(o) { var oy = 0, n, b; for (n = 0; n < 5; n++) { b = span(o, oy); oy -= (b.lo + b.hi) / 2; } return oy; }
  // Point de vue pour un agrandissement donné. Petite roue : 0 = toute la roue tient dans le cadre, 1 = le panneau de devant le remplit.
  function view3(zoom) {
    var w = clamp(zoom, 0, 1), k, t, P, oy = 0, f, n, title = false;
    function py(y, z) { var st = Math.sin(t * RAD), ct = Math.cos(t * RAD); return ((y * ct + z * st) * k + oy) * P / (P - (-y * st + z * ct) * k); }
    if (wheel.small) {
      k = wheel.k0 * Math.pow(wheel.k1 / wheel.k0, zoom); t = mix(wheel.t0, 8, w); P = wheel.per * k * R;
      var all = centre(outline(k, t, P)); f = P / (P - R * Math.cos(t * RAD) * k);
      for (n = 0; n < 3; n++) oy -= (py(-H, R) + py(0, R + 30)) / 2 / f;
      oy = mix(all, oy, w);
    } else {
      var fit = Math.min(sw / 380, sh / 440); k = K0 * Math.pow(K1 / K0, zoom) * fit; t = mix(sh > sw * (sw < 600 ? 1.3 : 1) ? 50 : 40, 5, w); P = PERSP * Math.max(1, fit); f = P / (P - R * Math.cos(t * RAD) * k);
      for (n = 0; n < 3; n++) oy -= (mix(py(-H, -R), py(-H, R), w) + mix(py(0, R + 200), py(0, R), w)) / 2 / f;   // centre la vue
      title = sh > sw * 1.35; if (title) oy += 26 / f;   // laisse la place au titre
    }
    return { k: k, t: t, P: P, oy: oy, f: f, title: title };
  }
  // À chaque changement de taille ou d'orientation : jusqu'où réduire pour que tout tienne, et à quel agrandissement ouvrir.
  function frame() {
    var o, b, k, t, z, v, old = wheel.start;
    if (wheel.small) {
      wheel.k0 = 0;
      for (t = 48; t >= 22; t -= 2) { o = outline(1, t, wheel.per * R); b = span(o, centre(o)); k = Math.min((sw - 12) / 2 / b.x, (sh - 14) / (b.hi - b.lo)); if (k > wheel.k0 * 1.01) { wheel.k0 = k; wheel.t0 = t; } }
      z = wheel.per / (wheel.per - 1); wheel.k1 = Math.max(wheel.k0 * 1.4, Math.min(sw * 0.8 / W / z, sh * 0.84 / H / z)); wheel.min = wheel.start = 0;
    } else {
      for (z = 0.5; z > -1.5; z -= 0.02) { v = view3(z); b = span(outline(v.k, v.t, v.P), v.oy); if (b.x < sw / 2 - 6 && b.lo > -sh / 2 + (v.title ? 60 : 8) && b.hi < sh / 2 - 8) break; }
      wheel.min = z; wheel.start = sw < 600 ? Z_START : Math.min(Z_START, z);   // tablette : toute la roue dès l'ouverture
    }
    if (old === undefined || Math.abs(zoomTo - old) < 0.001) { zoomTo = wheel.start; if (old !== undefined || wheel.small) zoom = zoomTo; }
    zoomTo = clampZ(zoomTo);
  }
  function draw() {
    if (!ready || !sw) return;
    if (!wheel.painted) { cards.forEach(wheel.small ? paintSmall : paintCard); wheel.painted = true; }
    if (wheel.caption) wheel.caption(front());
    var small = wheel.small, v = view3(zoom), k = v.k, t = v.t, oy = v.oy, f = v.f, PERSP = v.P, w = clamp(zoom, 0, 1), title = v.title;
    mag = f * k * R;
    if (!small) slogan.style.opacity = title ? clamp((0.72 - zoom) * 8, 0, 1).toFixed(2) : 0;
    var NEAR = PERSP * 0.055, FAR = PERSP * 3, A = (FAR + NEAR) / (FAR - NEAR), B = -2 * FAR * NEAR / (FAR - NEAR);
    var cam = [2 * PERSP / sw, 0, 0, 0, 0, -2 * PERSP / sh, 0, 0, 0, 0, -A, A * PERSP + B, 0, 0, -1, PERSP];
    var view = mul(cam, mul(mv(0, oy, 0), mul(sc(k), rx(-t * RAD))));
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(prog); gl.uniform1i(U.t, 0);
    // socle
    var bs = rim() / BOARD, fl = mul(view, mul(ry(rot * RAD), [bs, 0, 0, 0, 0, 1, 0, 0, 0, 0, bs, 0, 0, 0, 0, 1])); setM(fl); gl.uniform1f(U.fog, 0); gl.uniform1f(U.tint, 0); gl.uniform1f(U.foc, 0); gl.uniform1f(U.glo, -9); gl.uniform3f(U.col, 0.06, 0.08, 0.11);
    gl.bindVertexArray(vaoRim); gl.drawArrays(gl.TRIANGLES, 0, nRim);
    gl.bindVertexArray(vaoBox); gl.bindTexture(gl.TEXTURE_2D, boardTex); gl.drawArrays(gl.TRIANGLES, 30, 6);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.depthMask(false);
    cards.forEach(function (c) { var a = (c.i * STEP + rot) * RAD; c.s = Math.sin(a); c.c = Math.cos(a); setM(mul(view, mul(ry(a), mv(0, 0, R)))); gl.drawArrays(gl.TRIANGLES, 36, 6); });
    gl.depthMask(true);
    // panneaux, du plus loin au plus proche
    cards.slice().sort(function (a, b) { return a.c - b.c; }).forEach(function (c) {
      var m = mul(view, mul(mv(R * c.s, 0, R * c.c), mul(ry(38 * c.s * RAD), rx(t * 0.45 * RAD))));
      setM(m); gl.uniform3fv(U.col, c.rgb); gl.uniform1f(U.fog, (1 - c.c) / 2 * mix(0.3, 0.75, w)); gl.uniform1f(U.foc, focused === c.i ? 1 : 0); gl.uniform1f(U.glo, 0.62 - c.s * 1.3);
      gl.bindTexture(gl.TEXTURE_2D, c.tex); gl.drawArrays(gl.TRIANGLES, 0, 24);
      if (c.ico) { gl.uniform1f(U.tint, 1); gl.uniform1f(U.glo, -9); gl.bindTexture(gl.TEXTURE_2D, c.ico); gl.depthMask(false);
      for (var z = 4; z <= 28; z += 4) { if (z === 28) gl.uniform3fv(U.col, c.icoRgb); else gl.uniform3f(U.col, c.rgb[0] * 0.45, c.rgb[1] * 0.45, c.rgb[2] * 0.45); setM(mul(m, mv(0, 0, z))); gl.drawArrays(gl.TRIANGLES, 24, 6); }
      gl.depthMask(true); gl.uniform1f(U.tint, 0); }
      c.quad = [[-W / 2, -H], [W / 2, -H], [W / 2, 0], [-W / 2, 0]].map(function (p) { var q = m[12] * p[0] + m[13] * p[1] + m[15]; return [((m[0] * p[0] + m[1] * p[1] + m[3]) / q + 1) * sw / 2, (1 - (m[4] * p[0] + m[5] * p[1] + m[7]) / q) * sh / 2]; });
    });
    gl.bindVertexArray(null);
  }
  function hit(x, y) {   // panneau visible sous le doigt
    return cards.slice().sort(function (a, b) { return b.c - a.c; }).filter(function (c) {
      return c.quad && c.quad.every(function (p, i) { var q = c.quad[(i + 1) % 4]; return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) >= 0; });
    })[0];
  }
  function tick(now) {
    raf = 0; if (!sw) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016), e = calm.matches ? 1 : 1 - Math.exp(-dt * (drag ? 32 : 9)); last = now;
    rot += (rotTo - rot) * e; zoom += (zoomTo - zoom) * e;
    if (Math.abs(rotTo - rot) < 0.03 && Math.abs(zoomTo - zoom) < 0.0008) { rot = rotTo; zoom = zoomTo; draw(); wheel.user = false; return; }
    draw(); raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function clampZ(z) { return clamp(z, wheel.min || 0, 1); }
  function toFront(i, auto) { var d = -i * STEP - rotTo; rotTo += wheel.arc ? d : d - 360 * Math.round(d / 360); if (!auto) { wheel.user = true; settle(); } wake(); }
  function settle() { if (wheel.settle) wheel.settle(cards[front()]); }   // dès le geste fini, sans attendre l'arrêt : le bouton « Commencer » juste après prend le bon réglage
  function measure() {
    if (!wheel || !stage.offsetWidth) { sw = 0; return; }
    var nav = document.getElementById('bottom-nav'), top = stage.getBoundingClientRect().top + window.scrollY, dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 600 ? 2.5 : 2);
    var h = clamp(Math.floor(window.innerHeight - top - (nav ? nav.offsetHeight : 0) - bar.offsetHeight - 24), 220, 1000);
    if (wheel.small) h = Math.round(clamp(stage.offsetWidth * 0.8, 210, Math.max(210, Math.min(680, window.innerHeight * 0.52))));
    if (stage.offsetHeight !== h) stage.style.height = h + 'px';
    sw = stage.clientWidth; sh = stage.clientHeight;
    var cw = Math.round(sw * dpr), ch = Math.round(sh * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    frame();
    draw(); wake();
  }
  // Android peut reprendre la carte graphique à une application en arrière-plan : on redessine tout au retour.
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); ready = false; });
  cv.addEventListener('webglcontextrestored', function () { boardTex = shadowTex = null; ready = initGL(); draw(); });

  // ---------- Gestes ----------
  var pts = {}, moved = false, speed = 0;
  function list() { return Object.keys(pts).map(function (k) { return pts[k]; }); }
  function begin() {
    var l = list();
    if (!l.length) { drag = null; return; }
    drag = { two: l.length > 1, x: l[0].x, y: l[0].y, rot: rotTo, zoom: zoomTo, axis: '', d: l.length > 1 ? Math.max(20, Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y)) : 0 };
  }
  function listen(stage, small) {
  stage.addEventListener('pointerdown', function (e) {
    if (!wheel || wheel.stage !== stage) pick();
    if (opening || (e.pointerType === 'mouse' && e.button)) return;
    if (!list().length) moved = false;
    pts[e.pointerId] = { x: e.clientX, y: e.clientY, t: e.timeStamp }; speed = 0; begin();
    if (drag.two) moved = true;
  });
  if (!small) stage.addEventListener('wheel', function (e) { e.preventDefault(); zoomTo = clampZ(zoomTo - e.deltaY / 900); wake(); }, { passive: false });
  stage.addEventListener('keydown', onKey);
  new ResizeObserver(pick).observe(stage);
  }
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
    if (drag.axis === 'x') { rotTo = drag.rot + dx / mag / RAD; if (wheel.arc) rotTo = clamp(rotTo, -(N - 1) * STEP - 14, 14); wheel.user = true; speed = speed * 0.6 + step / dt * 0.4; }
    else if (!wheel.small) zoomTo = clampZ(drag.zoom + dy / 260);
    wake();
  });
  function end(e) {
    var p = pts[e.pointerId]; if (!p) return;
    var turning = drag && drag.axis === 'x', turned = turning ? (rotTo - drag.rot) / STEP : 0, fling = e.timeStamp - p.t < 80 ? speed * 170 / mag / RAD : 0;
    delete pts[e.pointerId]; begin();
    if (drag) return;
    if (!moved && e.type === 'pointerup') { var b = stage.getBoundingClientRect(), c = hit(e.clientX - b.left - stage.clientLeft, e.clientY - b.top - stage.clientTop); if (c) choose(c); return; }
    if (moved) { hint.style.opacity = 0; moved = false; }   // l'aide s'efface dès le premier geste réussi
    if (turning) {   // s'arrête toujours avec un panneau bien en face
      var from = Math.round(rot / STEP), to = Math.round((rotTo + fling) / STEP);
      if (to === from && Math.abs(speed) > 0.35) to += speed > 0 ? 1 : -1;
      if (Math.abs(turned) > 0.28 && Math.abs(turned) < 0.5 && to === Math.round(rotTo / STEP - turned)) to += turned > 0 ? 1 : -1;   // un tiers de panneau suffit pour passer au suivant
      if (wheel.arc) to = clamp(to, 1 - N, 0);
      rotTo = to * STEP; drag = null; settle();
    }
    wake();
  }
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  function onKey(e) {
    var f = front(), k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowLeft') { f = wheel.arc ? clamp(f + (k === 'ArrowRight' ? 1 : -1), 0, N - 1) : (f + (k === 'ArrowRight' ? 1 : N - 1)) % N; toFront(f); cards[f].key.focus({ preventScroll: true }); }
    else if (wheel.small) return;
    else if (k === 'ArrowDown' || k === '+') zoomTo = clampZ(zoomTo + 0.2);
    else if (k === 'ArrowUp' || k === '-') zoomTo = clampZ(zoomTo - 0.2);
    else return;
    e.preventDefault(); wake();
  }
  function choose(c) {
    if (opening) return;
    if (front() !== c.i) { toFront(c.i); if (zoomTo < wheel.start) zoomTo = wheel.start; return; }   // de côté : vient d'abord devant
    open(c);
  }
  function open(c) {
    if (wheel.select && !c.opens) return;   // roue de réglage : le panneau de devant est déjà le choix retenu
    if (calm.matches) { c.tile.click(); return; }
    var back = zoomTo; opening = true; zoomTo = wheel.small ? 0.9 : 1.25; wake();
    setTimeout(function () { opening = false; zoomTo = back; wheel.zoomTo = back; c.tile.click(); if (sw) wake(); }, 240);
  }

  // ---------- Petites roues des rubriques ----------
  // Chaque roue est faite d'après les boutons ou la liste déjà présents dans la rubrique, qui restent la seule source : la roue clique dessus.
  // select : tourner la roue change le réglage. Sinon, toucher le panneau de devant (ou « Ouvrir ») ouvre la page.
  var RED = '#b93422', GREEN = '#0e7a53', BLUE = '#1f66a0', GREY = '#4c5f76', GOLD = '#e0a02c', DARK = '#2c323c', INK = '#1b1408';
  var ICO = {
    clock: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13V8.5M12 13l3 2M9.5 2.8h5"/>', target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    cross: '<circle cx="12" cy="12" r="6"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>', feet: '<path d="M3 20h18M8 20v-6l-3-4 4-6M9 14l5 1 2 5"/>', bars: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
    swap: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>', flag: '<path d="M6 21V4h12l-3 4 3 4H6"/>', head: '<path d="M9 21v-3H6v-4l-2-1 2-4a6.5 6.5 0 1 1 11 5.500l-1 6.500"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    duo: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.500 20c0-3.500 2.500-6 5.500-6s4 2 4 2 1-2 4-2 5.500 2.500 5.500 6"/>', grid: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9.300h16M4 14.700h16M9.300 4v16"/>',
    cup: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3M12 13v4M9 20h6"/>', gauge: '<path d="M4 18a9 9 0 1 1 16 0M12 15l4-6"/>', marks: '<path d="M5 5l6 14M11 5L5 19M16 5v14M20 5v14"/>'
  };
  var EX = { seance: [GOLD, 'clock'], 51: [RED, '', '51'], 420: [RED, '', '420'], mental: [RED, 'head'], '100': [GREEN, '', '100'], horloge: [GREEN, 'clock'], prec: [GREEN, 'cross'], oche: [GREEN, 'feet'], dbl: [BLUE, '', 'D20'], score: [BLUE, 'bars'], champ: [BLUE, 'swap'], finish: [BLUE, 'flag'], duel: [GOLD, 'duo'], capital: [RED, 'list'], cricket: [GREEN, 'marks'], x501table: [BLUE, 'grid'] };
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function txt(e) { return e ? e.textContent.trim() : ''; }
  function item(k, e, name, info, col, icon, big, more) { var o = { k: k, tile: e, name: name, info: info || '', col: col, ink: col === GOLD ? INK : '#ffffff', icon: icon ? ICO[icon] || icon : '', big: big || '' }; if (more) Object.keys(more).forEach(function (n) { o[n] = more[n]; }); return o; }
  function gameCard(e, v, info) { return item(v, e, String(v), info, { 501: BLUE, 301: GREEN, 701: RED }[v], '', String(v)); }
  var SITES = [
    { find: function () { var h = $('#view-drill .dr-hub'); return h && { at: h, hide: [h], items: $$('.home-tile', h).map(function (b) { return item(b.dataset.s, b, txt($('b', b)), txt($('span', b)), b.dataset.s === 'solo' ? GREEN : BLUE, $('svg', b).innerHTML); }) }; } },
    { find: function () {
      var rows = $$('#view-drill .dr-row'); if (!rows.length) return null;
      var first = $('#view-drill .dr-seance') || $('#view-drill .dr-rows');
      return { at: first, hide: $$('#view-drill .dr-seance, #view-drill .dr-rows, #view-drill .dr-gh'), items: rows.map(function (b, i) {
        var k = b.dataset.x || b.dataset.m || b.dataset.s, c = EX[k] || [[RED, GREEN, BLUE, GREY][i % 4], 'target']; return item(k, b, txt($('b', b)), txt($('small', b)), c[0], c[1], c[2]); }) };
    } },
    { select: true, find: function () {
      var g = $('#view-play [data-act="game"]'), x = $('#view-play [data-act="x01"]'); if (!g || !x) return null;
      var one = x.parentNode, two = g.parentNode, by = function (v) { return $('[data-v="' + v + '"]', two); }, go = function (n, name, info, col, ic) { return item(n, $('[data-g="' + n + '"]', one), name, info, col, ic, '', { opens: true }); };
      return { at: one, hide: [one, two, two.previousElementSibling], now: txt($('.on b', two)), only: true, items: [gameCard(by(501), 501, 'Référence du club'), gameCard(by(701), 701, 'Longue partie'), go('cricket', 'Cricket', '20 à 15 et Bull. Se joue sur son propre tableau.', GOLD, 'marks'), go('capital', 'Capital', '18 lignes à remplir. Se joue sur son propre tableau.', DARK, 'list'), gameCard(by(301), 301, 'Partie rapide')] };
    } },
    { select: true, find: function () { var g = $('#t-game-grid'); return g && { at: g, hide: [g], now: ($('.selected', g) || { dataset: {} }).dataset.g, items: [[301, 'Partie rapide'], [501, 'Référence du club'], [701, 'Longue partie']].map(function (v) { return gameCard($('[data-g="' + v[0] + '"]', g), v[0], v[1]); }) }; } },
    { select: true, find: function () {
      var s = $('#records-game'); if (!s || !s.options.length) return null;
      return { at: s, hide: [s], now: s.value, items: [].map.call(s.options, function (o, i) {
        var n = o.textContent, num = /\b(\d{2,3})\b/.exec(n), k = o.value, ic = k === 'all' ? 'cup' : /cricket/i.test(n) ? 'marks' : /capital/i.test(n) ? 'list' : 'target';
        return item(k, { click: function () { s.value = k; s.dispatchEvent(new Event('change', { bubbles: true })); } }, n, k === 'all' ? 'Les meilleurs scores de chaque jeu' : 'Meilleurs scores de ce jeu', k === 'all' ? GOLD : [BLUE, GREEN, RED, GREY][i % 4], num && ic === 'target' ? '' : ic, num && ic === 'target' ? num[1] : ''); }) };
    } },
    { select: true, find: function () { var t = $('#pl-tabs'); return t && { at: t, hide: [t], now: ($('.on', t) || { dataset: {} }).dataset.pt, items: $$('button', t).map(function (b) { var d = b.dataset.pt === 'dash'; return item(b.dataset.pt, b, txt(b), d ? 'Moyennes, objectifs et progression' : 'Ajouter, corriger, former les équipes', d ? GOLD : GREY, d ? 'gauge' : 'duo'); }) }; } }
  ];
  function build(site, f) {
    var old = site.wheel; if (old) { if (wheel === old) { use(wheels[0]); sw = 0; } wheels.splice(wheels.indexOf(old), 1); }
    if (!site.stage) {
      site.stage = el('div', 'm3-stage m3-small'); site.stage.setAttribute('role', 'group'); site.stage.setAttribute('aria-label', 'Choix sur une roue');
      site.cap = el('div', 'm3-cap'); site.cap.innerHTML = '<div aria-live="polite"><b></b><small></small></div><button type="button" class="tool-btn primary">Ouvrir</button>';
      $('button', site.cap).addEventListener('click', function () { if (wheel === site.wheel) open(cards[front()]); });
      listen(site.stage, true);
    }
    $$('.m3-key', site.stage).forEach(function (k) { k.remove(); });
    var w = site.wheel = makeWheel(site.stage, f.items.map(function (o, i) { return makeCard(site.stage, i, o); }), true), shown = -1;
    w.select = !!site.select;
    w.caption = function (i) {
      var c = w.cards[i];
      if (site.only && !drag) site.stage.parentNode.classList.toggle('m3-only', !!c.opens);   // pas pendant le geste : la page changerait de hauteur sous le doigt
      if (shown === i) return; shown = i;
      $('b', site.cap).textContent = c.name; $('small', site.cap).textContent = c.info; $('button', site.cap).hidden = w.select && !c.opens;
    };
    w.again = function () { shown = -1; };
    w.settle = function (c) { if (w.select && !c.opens && String(site.now) !== String(c.k)) c.tile.click(); };
    wheels.push(w); site.sig = f.items.map(function (o) { return o.k; }).join();
  }
  function place() {   // après chaque réécriture d'une rubrique : remet la roue à sa place et suit le réglage en cours
    if (!ready || !document.documentElement.classList.contains('m3-look')) return;
    var moved = false;
    SITES.forEach(function (site) {
      var f = site.find(); if (!f) return;
      if (f.items.map(function (o) { return o.k; }).join() !== site.sig) build(site, f); else f.items.forEach(function (o, i) { site.wheel.cards[i].tile = o.tile; });
      site.now = f.now; site.only = f.only;
      f.hide.forEach(function (e) { if (e) e.classList.add('m3-src'); });
      if (site.cap.nextSibling !== f.at || site.stage.nextSibling !== site.cap) {
        var foc = site.stage.contains(document.activeElement) ? document.activeElement : null;
        f.at.parentNode.insertBefore(site.stage, f.at); f.at.parentNode.insertBefore(site.cap, f.at); site.wheel.again(); moved = true; if (foc) foc.focus({ preventScroll: true });
      }
      var w = site.wheel, i = w.cards.map(function (c) { return String(c.k); }).indexOf(String(f.now));
      if (site.select && i >= 0) {
        if (w !== wheel) { if (!w.seen || w.rotTo !== -i * STEP) w.rot = w.rotTo = -i * w.STEP; }
        else if (!w.user && !drag && !opening && front() !== i && !cards[front()].opens) toFront(i, true);
      }
    });
    if (moved || !wheel || !wheel.stage.offsetWidth) pick();
  }

  // ---------- Bandeau du haut et barre du bas : blocs projetés sur une image ----------
  var spin = function () {}, paintTop = spin, navGo = spin;
  function back(host) { var c = el('canvas', 'm3-back'); c.setAttribute('aria-hidden', 'true'); host.insertBefore(c, host.firstChild); return c; }
  function fitTo(c, w, h) { var d = Math.min(window.devicePixelRatio || 1, 3), a = Math.round(w * d), b = Math.round(h * d); if (c.width !== a || c.height !== b) { c.width = a; c.height = b; c.style.width = w + 'px'; c.style.height = h + 'px'; } var x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return x; }
  function poly(x, p, fill) { x.beginPath(); p.forEach(function (q, i) { if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.closePath(); if (fill) { x.fillStyle = fill; x.fill(); } }
  function area(p) { var s = 0; p.forEach(function (a, i) { var b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }); return s; }
  function face(x, p, col, dim, edge, lw) {
    poly(x, p, col); if (dim) poly(x, p, 'rgba(8,20,34,' + dim + ')');
    var g = x.createLinearGradient(p[0][0], p[0][1], p[2][0], p[2][1]); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.2)'); poly(x, p, g);
    x.lineJoin = 'miter'; x.lineWidth = lw; x.strokeStyle = edge; x.stroke();
  }
  (function () {
    var h = document.getElementById('app-header'), nav = document.getElementById('bottom-nav'), P = 620, T = 13, TB = 34;
    if (h) {
      var top = back(h), img = h.querySelector('img');
      paintTop = function () {
        var w = h.clientWidth, hh = h.clientHeight, y0 = hh - 82, x = fitTo(top, w, hh), a = 16 * RAD, X = Math.min(w / 2 - 12, (w / 2 - 4) / 1.031);
        var p = function (px, y, z) { var Y = y * Math.cos(a) - z * Math.sin(a), Z = y * Math.sin(a) + z * Math.cos(a), k = P / (P - Z); return [w / 2 + px * k, y0 + 37 + (Y - 37) * k]; };
        poly(x, [p(-X, 66, 0), p(X, 66, 0), p(X, 66, -T), p(-X, 66, -T)], '#0d2640');
        x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 10; x.shadowOffsetY = 5; poly(x, [p(-X, 0, 0), p(X, 0, 0), p(X, 66, 0), p(-X, 66, 0)], '#1a4b78'); x.shadowColor = 'transparent';
        face(x, [p(-X, 0, 0), p(X, 0, 0), p(X, 66, 0), p(-X, 66, 0)], '#1a4b78', 0, 'rgba(255,255,255,.35)', 1.5);
      };
      if (img) { spin = function () { img.classList.remove('spin'); void img.offsetWidth; img.classList.add('spin'); }; img.addEventListener('click', spin); }
    }
    if (!nav) return;
    var look = { 'bn-home': ['#e0a02c', '#1b1408'], 'bn-train': ['#0e7a53'], 'bn-rec': ['#1f66a0'], 'bn-pl': ['#4c5f76'] }, inn = nav.querySelector('.bn-in'), under = back(nav), id = 0, was = 0, ang = 0, press = -1;
    var bs = [].slice.call(nav.querySelectorAll('button')).map(function (b, i, all) { var c = look[b.id] || ['#4c5f76']; if (c[1]) b.style.setProperty('--t', c[1]); return { b: b, col: c[0], x: i - (all.length - 1) / 2, z: 0, a: 0, hw: 0 }; });
    function paint(now) {
      id = 0; var w = nav.clientWidth, hh = nav.clientHeight, on = -1, more = false, look3 = document.documentElement.classList.contains('m3-look');
      bs.forEach(function (o, i) { if (o.b.classList.contains('on')) on = i; });
      if (!look3 || !w) { bs.forEach(function (o) { o.b.style.transform = ''; }); return; }
      var e = calm.matches || !was ? 1 : 1 - Math.exp(-Math.min(0.05, (now - was) / 1000) * 12); was = now || performance.now();
      function go(v, to) { if (Math.abs(to - v) < 0.2) return to; more = true; return v + (to - v) * e; }
      ang = go(ang, on < 0 ? 0 : -bs[on].x * 18);
      bs.forEach(function (o, i) {   // la tuile ouverte fait face ; les autres sont vues de côté, tournées vers elle, de plus en plus loin
        var far = on < 0 ? Math.abs(o.x) : Math.abs(i - on), side = on < 0 ? (o.x < 0 ? 1 : -1) : i < on ? 1 : -1, bw = o.b.offsetWidth / 2;
        o.z = go(o.z, (i === on ? 44 : -12 * far) - (i === press ? 26 : 0)); o.a = go(o.a, i === on ? 0 : side * (38 + 3 * far)); o.hw = go(o.hw, i === on ? bw + 1 : bw + 7);
      });
      var x = fitTo(under, w, hh), d = Math.min(window.devicePixelRatio || 1, 3), cx = w / 2, cy = 44, c62 = Math.cos(62 * RAD), s62 = Math.sin(62 * RAD), big = Math.max(1, w / 420), Q = P * big;
      function flat(r, a) { var an = (a + ang) * RAD, X = r * 0.36 * big * Math.sin(an), Y = r * 0.36 * big * Math.cos(an), k = Q / (Q - Y * s62); return [cx + X * k, cy + (14 - cy + Y * c62) * k]; }
      function ring(r) { var p = []; for (var a = 0; a < 360; a += 6) p.push(flat(r, a)); return p; }
      x.globalAlpha = 0.5; poly(x, ring(858), '#10151b');
      boardSegs(function (r0, r1, a, col) { poly(x, [flat(r0, a - 9), flat(r1, a - 9), flat(r1, a - 3), flat(r1, a + 3), flat(r1, a + 9), flat(r0, a + 9), flat(r0, a)], col); });
      poly(x, ring(64), '#0f7049'); poly(x, ring(28), '#a82c1e'); x.globalAlpha = 1;
      bs.map(function (o, i) { return i; }).sort(function (a, b) { return bs[a].z - bs[b].z; }).forEach(function (i) {
        var o = bs[i], bw = o.b.offsetWidth, hw = o.hw, bh = o.b.offsetHeight, mx = inn.offsetLeft + o.b.offsetLeft + bw / 2, by = inn.offsetTop + o.b.offsetTop + bh;
        if (o.b.offsetParent === nav) { mx -= inn.offsetLeft; by -= inn.offsetTop; }
        var ya = o.a * RAD, le = 7 * RAD;
        var p = function (X, Y, Z) { var y = Y * Math.cos(le) - Z * Math.sin(le), z = Y * Math.sin(le) + Z * Math.cos(le), xx = X * Math.cos(ya) + z * Math.sin(ya); z = -X * Math.sin(ya) + z * Math.cos(ya) + o.z; var k = P / (P - z); return [cx + (mx + xx - cx) * k, cy + (by + y - cy) * k]; };
        x.save(); x.filter = 'none'; x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 12 * d; x.shadowOffsetY = 5 * d; poly(x, [p(-hw, 0, -TB), p(hw, 0, -TB), p(hw, 0, 0), p(-hw, 0, 0)], '#05090e'); x.restore();
        [[[-hw, -bh, -TB], [hw, -bh, -TB], [hw, -bh, 0], [-hw, -bh, 0], 'rgba(255,255,255,.3)'], [[-hw, -bh, -TB], [-hw, -bh, 0], [-hw, 0, 0], [-hw, 0, -TB], 'rgba(0,0,0,.42)'], [[hw, -bh, 0], [hw, -bh, -TB], [hw, 0, -TB], [hw, 0, 0], 'rgba(0,0,0,.42)']].forEach(function (s) {
          var q = s.slice(0, 4).map(function (v) { return p(v[0], v[1], v[2]); }); if (area(q) > 0) { poly(x, q, o.col); poly(x, q, s[4]); x.lineWidth = 1; x.strokeStyle = 'rgba(255,255,255,.16)'; x.stroke(); }
        });
        face(x, [p(-hw, -bh, 0), p(hw, -bh, 0), p(hw, 0, 0), p(-hw, 0, 0)], o.col, i === on ? 0 : 0.22, i === on ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.35)', i === on ? 2.5 : 1.5);
        // le vrai bouton (texte, pictogramme, zone à toucher) est couché sur la face de son bloc
        var l = p(-hw, -bh / 2, 0), rr = p(hw, -bh / 2, 0), u = p(0, -bh, 0), v = p(0, 0, 0), m = p(0, -bh / 2, 0);
        o.b.style.transform = 'matrix(' + [(rr[0] - l[0]) / bw, (rr[1] - l[1]) / bw, (v[0] - u[0]) / bh, (v[1] - u[1]) / bh, m[0] - mx, m[1] - (by - bh / 2)].map(function (n) { return n.toFixed(4); }).join() + ')';
      });
      if (more) navGo();
    }
    navGo = function () { if (!id) id = requestAnimationFrame(paint); };
    function kick() { if (!id) was = performance.now(); navGo(); }
    new MutationObserver(kick).observe(inn, { attributes: true, attributeFilter: ['class'], subtree: true });
    bs.forEach(function (o, i) { o.b.addEventListener('pointerdown', function () { press = i; kick(); }); });
    ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, function () { if (press >= 0) { press = -1; kick(); } }); });
    nav.addEventListener('click', function (e) { if (e.target.closest('button')) spin(); });
    new ResizeObserver(kick).observe(nav);
  })();
  function chrome() { document.documentElement.style.setProperty('--m3w', document.documentElement.clientWidth + 'px'); paintTop(); navGo(); }
  if (document.getElementById('app-header')) new ResizeObserver(paintTop).observe(document.getElementById('app-header'));   // bandeau masqué pendant un match, redessiné quand il revient

  // ---------- Boutons et choix du menu ----------
  function set(on) {
    home.classList.toggle('m3-on', on); document.documentElement.classList.toggle('m3-look', on); bar.querySelector('.m3-sw').textContent = on ? 'Menu classique' : 'Menu en 3D';
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    window.dispatchEvent(new Event('resize'));   // hauteur du bandeau pour les tableaux à en-tête collant, puis taille du menu
    chrome(); place(); pick();
  }
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.z) { zoomTo = clampZ(zoomTo + 0.225 * b.dataset.z); hint.style.opacity = 0; wake(); } else set(!home.classList.contains('m3-on'));
  });
  // Scores : seul celui dont la valeur vient de changer bascule (les écrans se redessinent à chaque touche).
  var SCORES = '.tm-rem, .dr-score b, .player-total, .ct-points td:not(.label-col)', seen = [];
  new MutationObserver(function () {
    if (!document.documentElement.classList.contains('m3-look')) return;
    var l = document.querySelectorAll(SCORES), same = l.length === seen.length;
    seen = [].map.call(l, function (e, i) {
      var v = e.textContent;
      if (same && seen[i] !== v && e.offsetParent) { e.classList.remove('m3-flip'); void e.offsetWidth; e.classList.add('m3-flip'); }
      return v;
    });
    place();
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
  $$('.view').forEach(function (v) { new MutationObserver(function () { place(); pick(); }).observe(v, { attributes: true, attributeFilter: ['class'] }); });
  wheels.push(makeWheel(stage, homeCards, false)); use(wheels[0]); listen(stage, false);
  window.addEventListener('resize', function () { measure(); chrome(); });
  var saved = null; try { saved = localStorage.getItem(KEY); } catch (e) {}
  set(saved !== '0'); spin();
  // Les textes sont dessinés dans des images : on attend les polices (elles sont sur le téléphone), 1,5 s au plus.
  var fonts = document.fonts ? Promise.all(['800 45px Outfit', '700 98px Outfit', '500 23px "DM Sans"', '700 23px "DM Sans"'].map(function (f) { return document.fonts.load(f, 'Aé1'); })) : Promise.resolve();
  Promise.race([fonts, new Promise(function (ok) { setTimeout(ok, 1500); })]).catch(function () {}).then(function () {
    ready = !gl.isContextLost() && initGL();
    if (!ready && !gl.isContextLost()) { home.classList.remove('m3-on'); bar.style.display = 'none'; return; }
    document.documentElement.classList.toggle('m3-gl', ready); place(); pick(); draw(); wake();
  });
})();
