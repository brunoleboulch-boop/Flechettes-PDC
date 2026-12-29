/* COPIE DE TEST : animation d'ouverture « Le phénix du club ». Le logo est une pièce d'or qui prend feu, un phénix de flammes
   s'ouvre derrière elle, la pièce tourne puis va se poser à sa place dans le bandeau. Environ six secondes, un appui la passe.
   Chargé tout en haut de la page pour la cacher dès le départ. Une seule image WebGL, supprimée à la fin.
   Pas d'animation : lien d'invitation, partie ou exercice repris, page rechargée, animations réduites, téléphone sans WebGL. */
(function () {
  'use strict';
  var root = document.documentElement, now = function () { return performance.now(); };
  function skipIt() {
    if (/[#&](partie|salon|club|camera)=/.test(location.hash) || matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    try {
      if (sessionStorage.getItem('pdc_ouverture')) return true;
      sessionStorage.setItem('pdc_ouverture', '1');
      var v = JSON.parse(localStorage.getItem('pdc_view'));   // même règle que l'application : on reprend là où l'on était pendant 2 heures
      if (v && /^(training|drill|tournament|play)$/.test(v.v) && Date.now() - v.t < 72e5) return true;
    } catch (e) {}
    return false;
  }
  if (skipIt()) return;
  var cv = document.createElement('canvas'), gl = null;
  try { gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); } catch (e) {}
  if (!gl) return;

  var css = document.createElement('style');
  css.textContent = '#ouverture { position: fixed; inset: 0; z-index: 9999; touch-action: none; -webkit-tap-highlight-color: transparent; } #ouverture i { position: absolute; inset: 0; background: radial-gradient(70% 45% at 50% 46%, #16283c 0%, #0a1522 55%, #050a11 100%); } #ouverture canvas { position: absolute; inset: 0; width: 100%; height: 100%; }' +
    ' html.ouv #app-header img { opacity: 0; }';
  document.head.appendChild(css);
  var box = document.createElement('div'), bg = document.createElement('i'); box.id = 'ouverture'; box.setAttribute('aria-hidden', 'true');
  box.appendChild(bg); box.appendChild(cv); document.body.appendChild(box); root.classList.add('ouv');
  // Le menu 3D attend la fin du feu pour tourner à son tour (voir tick dans menu3d.js) : une seule scène animée à la fois.
  var api = window.PDCOuverture = { hold: true };
  function release() { if (!api.hold) return; api.hold = false; window.dispatchEvent(new Event('pdc-ouverture')); }
  function end() { if (!box) return; release(); root.classList.remove('ouv'); box.remove(); box = null; css.remove(); var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }

  // ---------- Dessin ----------
  var HEAD = 'precision mediump float;';
  function program(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, HEAD + fs]].forEach(function (s) { var o = gl.createShader(s[0]); gl.shaderSource(o, s[1]); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); });
    gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('link');
    var u = { p: p }; for (var i = 0, c = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < c; i++) { var a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); } return u;
  }
  function buffer(a) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); return b; }
  function texture(src, w, h, rep) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !rep);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    var m = rep ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, m); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, m);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return t;
  }
  function noise() {   // bruit fondu et raccordable, calculé une fois : le feu ne coûte ensuite que quelques lectures d'image
    var S = 128, o = new Float32Array(S * S), out = new Uint8Array(S * S), f, a, i, x, y;
    for (f = 4, a = 0.5; f <= 64; f *= 2, a /= 2) {
      var g = []; for (i = 0; i < f * f; i++) g.push(Math.random());
      for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
        var u = x * f / S, v = y * f / S, X = u | 0, Y = v | 0, X1 = (X + 1) % f, Y1 = (Y + 1) % f; u -= X; v -= Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        o[y * S + x] += a * ((g[Y * f + X] * (1 - u) + g[Y * f + X1] * u) * (1 - v) + (g[Y1 * f + X] * (1 - u) + g[Y1 * f + X1] * u) * v);
      }
    }
    for (i = 0; i < o.length; i++) out[i] = Math.max(0, Math.min(255, (o[i] - 0.2) / 0.6 * 255));
    return texture(out, S, S, true);
  }
  var QUAD = 'attribute vec2 p; uniform vec4 box; varying vec2 v; void main() { v = p; gl_Position = vec4(box.xy + p * box.zw, 0., 1.); }';
  var RAMP = 'vec3 ramp(float h) { return vec3(smoothstep(0., .45, h), smoothstep(.22, 1.0, h) * .84, smoothstep(.78, 1.45, h) * .62); }';
  // Phénix de flammes : la silhouette du logo, déformée et étirée vers le haut par le bruit
  var FIRE = 'uniform sampler2D nz, mk; uniform float t, on, a; varying vec2 v;' + RAMP +
    'float m(vec2 q) { q = q * .5 + .5; return (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) ? 0. : texture2D(mk, q).r; }' +
    'void main() { vec2 q = v * 1.25; float n1 = texture2D(nz, q * vec2(.42, .30) + vec2(.03 * t, -.55 * t)).r, n2 = texture2D(nz, q * vec2(.95, .62) + vec2(-.05 * t, -1.05 * t)).r, n = n1 * .6 + n2 * .4;' +
    ' vec2 d = q / max(on, .05); d.x += (n2 - .5) * .10; float s = max(m(d), max(m(d - vec2(0., .10 * n1 + .02)) * .86, m(d - vec2((n1 - .5) * .12, .26 * n)) * .62));' +
    ' float e = 1. - smoothstep(.75, 1.2, length(v)); float h = s * (.38 + 1.05 * n) * e; float g = exp(-3.2 * dot(q, q)) * .34; vec3 c = ramp(h * 1.12) * smoothstep(.10, .42, h) + vec3(1., .36, .07) * g; gl_FragColor = vec4(c * a, max(c.r, c.g) * a * .8); }';
  // Flammèches devant la pièce, accrochées au bord
  var LICK = 'uniform sampler2D nz; uniform float t, on, a; varying vec2 v;' + RAMP +
    'void main() { vec2 q = v * 1.7; float r = length(q), n = texture2D(nz, vec2(q.x * .55, q.y * .35 - 1.1 * t)).r * .6 + texture2D(nz, vec2(q.x * 1.2, q.y * .7 - 1.9 * t)).r * .4;' +
    ' float low = smoothstep(.55, -1., q.y), h = (1. - smoothstep(0., .34 + .5 * low * n, abs(r - 1.02))) * (.25 + low) * n * 1.7 * on; vec3 c = ramp(h) * smoothstep(.12, .5, h); gl_FragColor = vec4(c * a, c.r * a * .7); }';
  var COINV = 'attribute vec3 p; attribute vec3 n; uniform vec4 at; uniform vec3 rot; varying vec3 N; varying vec3 P; uniform vec2 px; void main() { float c = cos(rot.x), s = sin(rot.x), c2 = cos(rot.y), s2 = sin(rot.y);' +
    ' vec3 q = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); q = vec3(q.x, q.y * c2 - q.z * s2, q.y * s2 + q.z * c2); vec3 m = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c); N = vec3(m.x, m.y * c2 - m.z * s2, m.y * s2 + m.z * c2); P = p;' +
    ' float w = 1. - q.z * .22 * rot.z; gl_Position = vec4((at.xy + q.xy * at.zw / w) , -q.z * .3, 1.); }';
  var COINF = 'uniform sampler2D lg; uniform float t, hot; varying vec3 N; varying vec3 P; void main() { vec3 n = normalize(N); float r = length(P.xy), face = step(.5, abs(P.z) * 12.); vec3 c;' +
    ' float sp = pow(max(0., dot(n, normalize(vec3(-.35, .55, .75)))), 14.), rim = pow(1. - abs(n.z), 2.); vec3 gold = mix(vec3(.45, .27, .06), vec3(1., .80, .38), clamp(.35 + .75 * n.y * .5 + sp + .35 * abs(n.z), 0., 1.));' +
    ' if (face > .5 && r < .925) { vec2 u = vec2(P.x * sign(P.z), P.y) * .5 / .925 + .5; c = texture2D(lg, u).rgb; c = c * (.62 + .5 * abs(n.z)) + vec3(1., .85, .6) * sp * .38; c *= .55 + .45 * smoothstep(.925, .88, r); }' +
    ' else { float g = face > .5 ? .8 + .35 * smoothstep(.925, .96, r) - .3 * smoothstep(.97, 1., r) : .7 + .3 * step(.5, fract(atan(P.y, P.x) * 19.1)); c = gold * g + vec3(1., .9, .6) * sp * .7; }' +
    ' c += vec3(1., .38, .08) * hot * (.10 + .55 * smoothstep(.35, 1., r)); gl_FragColor = vec4(c, 1.); }';
  var SPARKV = 'attribute vec4 p; uniform vec4 at; uniform float t, on, size, burst; varying float f; void main() { float l = fract(p.w + t * (.35 + .35 * p.z)); vec2 q = mix(vec2(p.x * (1.5 + .5 * l) + .16 * sin(t * 4. + p.w * 40.), p.y * .9 - .7 + l * 3.1), normalize(p.xy + .001) * (.9 + burst * 2.2 * (.4 + p.z)), step(.001, burst));' +
    ' f = burst > 0. ? (1. - burst) : on * (1. - l) * smoothstep(0., .12, l); gl_Position = vec4(at.xy + q * at.zw, 0., 1.); gl_PointSize = size * (.5 + p.z); }';
  var SPARKF = 'varying float f; void main() { float d = 1. - smoothstep(.1, .5, length(gl_PointCoord - .5)); gl_FragColor = vec4(vec3(1., .62, .2) * d * f, d * f * .6); }';

  var P = {}, B = {}, X = {}, nCoin = 0, W, H;
  function build(logo, mask) {
    P.fire = program(QUAD, FIRE); P.lick = program(QUAD, LICK); P.coin = program(COINV, COINF); P.spark = program(SPARKV, SPARKF);
    B.quad = buffer([-1, -1, 1, -1, -1, 1, 1, 1]);
    var v = [], S = 72, T = 0.085, i;
    function pt(x, y, z, a, b, c) { v.push(x, y, z, a, b, c); }
    for (i = 0; i < S; i++) {
      var a = i / S * 6.28319, b = (i + 1) / S * 6.28319, x = Math.cos(a), y = Math.sin(a), X1 = Math.cos(b), Y1 = Math.sin(b);
      [1, -1].forEach(function (z) { pt(0, 0, z * T, 0, 0, z); pt(x, y, z * T, 0, 0, z); pt(X1, Y1, z * T, 0, 0, z); });
      // tranche : z un peu en retrait pour que le dessin la distingue des faces (voir « face »)
      var e = T * 0.48; pt(x, y, e, x, y, 0); pt(x, y, -e, x, y, 0); pt(X1, Y1, e, X1, Y1, 0); pt(X1, Y1, e, X1, Y1, 0); pt(x, y, -e, x, y, 0); pt(X1, Y1, -e, X1, Y1, 0);
    }
    nCoin = v.length / 6; B.coin = buffer(v);
    v = []; for (i = 0; i < 70; i++) v.push(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random(), Math.random()); B.spark = buffer(v);
    X.nz = noise(); X.mk = texture(mask); X.lg = texture(logo);
    gl.disable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0); size();
  }
  function size() {
    W = window.innerWidth; H = window.innerHeight;
    var d = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1.5e6 / (W * H))), w = Math.round(W * d), h = Math.round(H * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } gl.viewport(0, 0, w, h);
  }
  function use(p, buf, n, stride) { gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, n, gl.FLOAT, false, stride || 0, 0); if (stride) { gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12); } else gl.disableVertexAttribArray(1); }
  function tex(u, t, i) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, i); }
  function ramp(a, b, t) { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); }

  // ---------- Déroulé (secondes) ----------
  var OUT = 4.3, FLY = 5.05, LAND = 5.85, END = 6.2;   // ailes ouvertes de 1,3 à OUT, le feu s'éteint, courte pause, puis la pièce s'envole
  function frame(t) {
    var w2 = W / 2, h2 = H / 2, big = Math.min(W * 0.21, H * 0.17, 170), fire = ramp(0.25, 1.0, t) * (1 - ramp(OUT, OUT + 0.6, t)), k = ramp(FLY, LAND, t);
    var img = document.querySelector('#app-header img'), r = img && img.getBoundingClientRect(), tx = w2, ty = H * 0.46, tr = big;
    if (r && r.width) { tx = r.left + r.width / 2; ty = r.top + r.height / 2; tr = r.width / 2; }
    var cx = w2 + (tx - w2) * k, cy = H * 0.46 + (ty - H * 0.46) * k - Math.sin(k * 3.14159) * H * 0.04, R = big * (0.86 + 0.14 * ramp(0, 0.7, t)); R += (tr - R) * k;
    var spin = 6.28319 * (ramp(0.8, 2.1, t) + ramp(3.0, 4.4, t) + ramp(FLY, LAND, t)), x = cx / w2 - 1, y = 1 - cy / h2, rx = R / w2, ry = R / h2;
    bg.style.opacity = 1 - ramp(FLY + 0.05, FLY + 0.6, t); cv.style.opacity = 1 - ramp(LAND + 0.12, END, t);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var open = 0.35 + 0.65 * ramp(0.3, 1.25, t) + 0.05 * Math.sin(t * 4.2) * ramp(0.8, 1.6, t);
    if (fire > 0.01) {
      use(P.fire, B.quad, 2); gl.uniform4f(P.fire.box, x, y + 0.06 * ry * 2, rx * 2.95, ry * 2.95); gl.uniform1f(P.fire.t, t); gl.uniform1f(P.fire.on, open); gl.uniform1f(P.fire.a, fire); tex(P.fire.nz, X.nz, 0); tex(P.fire.mk, X.mk, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    use(P.coin, B.coin, 3, 24); gl.uniform4f(P.coin.at, x, y, rx, ry); gl.uniform3f(P.coin.rot, spin, 0.10 * Math.sin(t * 2.4) * (1 - k), 1 - k * 0.7); gl.uniform1f(P.coin.hot, fire * (0.75 + 0.25 * Math.sin(t * 17))); tex(P.coin.lg, X.lg, 0); gl.drawArrays(gl.TRIANGLES, 0, nCoin);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
    if (fire > 0.01) { use(P.lick, B.quad, 2); gl.uniform4f(P.lick.box, x, y, rx * 1.7, ry * 1.7); gl.uniform1f(P.lick.t, t); gl.uniform1f(P.lick.on, fire); gl.uniform1f(P.lick.a, 1); tex(P.lick.nz, X.nz, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    var burst = ramp(LAND - 0.05, END, t);   // étincelles à l'arrivée dans le bandeau
    use(P.spark, B.spark, 4); gl.uniform4f(P.spark.at, x, y, rx, ry); gl.uniform1f(P.spark.t, t); gl.uniform1f(P.spark.on, burst > 0 ? 0 : Math.max(fire, 0.25 * (1 - k) * ramp(0, 0.3, t))); gl.uniform1f(P.spark.burst, burst); gl.uniform1f(P.spark.size, (burst > 0 ? 7 : 9) * cv.width / W); gl.drawArrays(gl.POINTS, 0, 70);
  }

  // ---------- Départ, saut et fin ----------
  var t = 0, last = 0, ready = false, raf = 0, dead = now() + 15000;
  function step(n) {
    if (!box) return;
    if (now() > dead) { end(); return; }
    t += Math.min(0.05, Math.max(0, (n - last) / 1000)); last = n;   // un à-coup au démarrage ralentit l'animation au lieu de la couper
    if (t >= FLY) release();
    if (t >= LAND + 0.1) root.classList.remove('ouv');
    if (t >= END) { end(); return; }
    try { frame(t); } catch (e) { end(); return; }
    raf = requestAnimationFrame(step);
  }
  function start() { if (ready || !box) return; ready = true; last = now(); raf = requestAnimationFrame(step); }
  function skip(e) { e.preventDefault(); e.stopPropagation(); if (!box || box.style.opacity === '0') return; release(); root.classList.remove('ouv'); box.style.transition = 'opacity .2s'; box.style.opacity = '0'; setTimeout(end, 210); }
  box.addEventListener('click', skip); document.addEventListener('keydown', function (e) { if (box) skip(e); }, true);
  window.addEventListener('resize', function () { if (box && ready) size(); });
  cv.addEventListener('webglcontextlost', function () { end(); });
  setTimeout(function () { if (!ready) end(); }, 4000);   // jamais bloquant
  function load(src) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = src; }); }
  var page = new Promise(function (ok) {   // le menu 3D prépare ses images au démarrage : on part juste après, pour ne pas saccader
    function go() { var n = 0, k = setInterval(function () { if (root.classList.contains('m3-gl') || ++n > 24) { clearInterval(k); ok(); } }, 50); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  });
  Promise.all([load('icons/phenix-512.jpg'), load('icons/phenix-feu.webp')]).then(function (i) {
    if (!box) return;
    build(i[0], i[1]); frame(0); page.then(start);
  }).catch(function () { end(); });
})();
