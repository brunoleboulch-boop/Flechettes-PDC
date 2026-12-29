/* LECTURE DE LA CIBLE (copie de test) — calculs seulement, aucun affichage.
   Repère de la cible : millimètres, origine au centre de la bulle, x vers la droite, y vers le bas (le 20 est en y négatif).
   1. findBoard  : trouve la cible dans une image grâce à ses anneaux rouges et verts, puis affine le calibrage sur les fils.
   2. Tracker    : compare l'image avant et après chaque lancer, trouve la pointe et en déduit la case.
   Aucun modèle entraîné et aucune image envoyée : tout est calculé sur le téléphone. */
(function (root) {
  'use strict';
  var ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  var R = { bull: 6.35, outer: 15.9, t1: 99, t2: 107, d1: 162, d2: 170 };
  var SEG = Math.PI / 10;

  // ---------- Score d'un point de la cible ----------
  function scoreAt(x, y) {
    var r = Math.sqrt(x * x + y * y);
    if (r <= R.bull) return { n: 25, m: 2, v: 50, l: 'Bull' };
    if (r <= R.outer) return { n: 25, m: 1, v: 25, l: '25' };
    if (r > R.d2) return { n: 0, m: 0, v: 0, l: '0' };
    var k = Math.round(Math.atan2(x, -y) / SEG); k = ((k % 20) + 20) % 20;
    // Triple : 1 mm de marge vers le centre. La bande peinte y dépasse un peu, et toutes les lectures vérifiées entre 98 et 99 mm étaient des triples.
    var n = ORDER[k], m = (r >= R.t1 - 1 && r <= R.t2) ? 3 : (r >= R.d1 ? 2 : 1);
    return { n: n, m: m, v: n * m, l: (m === 3 ? 'T' : (m === 2 ? 'D' : '')) + n };
  }
  // Distance (mm) au fil le plus proche : sert à signaler les fléchettes douteuses.
  function wireDistance(x, y) {
    var r = Math.sqrt(x * x + y * y), d = 1e9;
    [R.bull, R.outer, R.t1, R.t2, R.d1, R.d2].forEach(function (q) { d = Math.min(d, Math.abs(r - q)); });
    if (r > R.outer && r < R.d2) {
      var a = Math.atan2(x, -y) / SEG - 0.5, f = Math.abs(a - Math.round(a)) * SEG;
      d = Math.min(d, r * Math.sin(f));
    }
    return d;
  }

  // Cases autour d'un point, de la plus proche à la plus éloignée (la première est la case lue) : sert à corriger une fléchette près d'un fil.
  function neighbours(x, y, max) {
    var out = [scoreAt(x, y)], seen = {}; seen[out[0].l] = 1;
    for (var r = 0.5; r <= 25 && out.length < max; r += 0.5) for (var i = 0; i < 48 && out.length < max; i++) {
      var s = scoreAt(x + r * Math.cos(i * Math.PI / 24), y + r * Math.sin(i * Math.PI / 24));
      if (!seen[s.l]) { seen[s.l] = 1; out.push(s); }
    }
    return out;
  }

  // ---------- Homographies (tableaux de 9 nombres, ligne par ligne) ----------
  function apply(H, x, y) {
    var w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }
  function mul(A, B) {
    var C = [], i, j;
    for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) C.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]);
    return C;
  }
  function inv(m) {
    var a = m[4] * m[8] - m[5] * m[7], b = m[5] * m[6] - m[3] * m[8], c = m[3] * m[7] - m[4] * m[6];
    var d = m[0] * a + m[1] * b + m[2] * c;
    return [a, m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4], b, m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
      c, m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]].map(function (v) { return v / d; });
  }
  function norm(H) { return H.map(function (v) { return v / H[8]; }); }
  // Résolution de A x = b (pivot de Gauss) ; null si le système est dégénéré
  function solve(A, b) {
    var n = b.length, i, j, k, M = A.map(function (r, q) { return r.concat([b[q]]); });
    for (i = 0; i < n; i++) {
      var p = i;
      for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      if (Math.abs(M[p][i]) < 1e-12) return null;
      var t = M[i]; M[i] = M[p]; M[p] = t;
      for (j = i + 1; j < n; j++) { var f = M[j][i] / M[i][i]; if (f) for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    }
    var x = [];
    for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }
  function fromPoints(src, dst) {   // 4 couples de points -> homographie
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = src[i][0] / 170, y = src[i][1] / 170, u = dst[i][0], v = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    var h = solve(A, b); if (!h) return null;
    return mul(h.concat([1]), [1 / 170, 0, 0, 0, 1 / 170, 0, 0, 0, 1]);
  }

  // ---------- Repérage automatique de la cible ----------
  function colorClass(r, g, b) {   // 1 = rouge, 2 = vert, 0 = autre
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (mx < 32 || d < 14 || d < 0.28 * mx) return 0;
    if (mx === r) { return (g - b < 0.42 * d && b - g < 0.45 * d && d > 0.38 * mx) ? 1 : 0; }
    if (mx === g) return (r - b < 0.55 * d) ? 2 : 0;
    return (g - r > 0.72 * d) ? 2 : 0;   // vert tirant sur le bleu (balance des blancs)
  }
  function dilate(src, w, h, d) {
    var t = new Uint8Array(w * h), o = new Uint8Array(w * h), x, y, c, i;
    for (y = 0; y < h; y++) { c = 0; for (x = 0; x < w + d; x++) { if (x < w && src[y * w + x]) c = 2 * d + 1; if (c > 0) { c--; i = x - d; if (i >= 0 && i < w) t[y * w + i] = 1; } } }
    for (x = 0; x < w; x++) { c = 0; for (y = 0; y < h + d; y++) { if (y < h && t[y * w + x]) c = 2 * d + 1; if (c > 0) { c--; i = y - d; if (i >= 0 && i < h) o[i * w + x] = 1; } } }
    return o;
  }
  function components(mask, w, h) {
    var seen = new Uint8Array(w * h), st = [], out = [], i, x, y;
    for (i = 0; i < w * h; i++) {
      if (!mask[i] || seen[i]) continue;
      var n = 0, sx = 0, sy = 0; seen[i] = 1; st.push(i);
      while (st.length) {
        var p = st.pop(); x = p % w; y = (p / w) | 0; n++; sx += x; sy += y;
        if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st.push(p - 1); }
        if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st.push(p + 1); }
        if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; st.push(p - w); }
        if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; st.push(p + w); }
      }
      out.push({ x: sx / n, y: sy / n, n: n });
    }
    return out;
  }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
  // Conique passant par 5 points -> ellipse { cx, cy, L } avec L (2x2) : cercle unité -> ellipse (sans le centre)
  function ellipse5(p) {
    var ox = 0, oy = 0, i, A = [], b = [];
    for (i = 0; i < 5; i++) { ox += p[i].x / 5; oy += p[i].y / 5; }
    var s = 0; for (i = 0; i < 5; i++) s += (Math.abs(p[i].x - ox) + Math.abs(p[i].y - oy)) / 5;
    if (s < 5) return null;
    for (i = 0; i < 5; i++) { var x = (p[i].x - ox) / s, y = (p[i].y - oy) / s; A.push([x * x, x * y, y * y, x, y]); b.push(1); }
    var c = solve(A, b); if (!c) return null;
    var det = 4 * c[0] * c[2] - c[1] * c[1]; if (det <= 1e-9) return null;
    var cx = (c[1] * c[4] - 2 * c[2] * c[3]) / det, cy = (c[1] * c[3] - 2 * c[0] * c[4]) / det;
    var F = 1 + c[0] * cx * cx + c[1] * cx * cy + c[2] * cy * cy; if (F <= 0) return null;
    var q0 = c[0] / F, q1 = c[1] / 2 / F, q2 = c[2] / F; if (q0 <= 0) return null;   // u' Q u = 1
    var tr = q0 + q2, df = Math.sqrt((q0 - q2) * (q0 - q2) + 4 * q1 * q1), l1 = (tr + df) / 2, l2 = (tr - df) / 2;
    if (l2 <= 0) return null;
    var a = 1 / Math.sqrt(l2), bb = 1 / Math.sqrt(l1), th = 0.5 * Math.atan2(2 * q1, q0 - q2) + Math.PI / 2;   // grand axe
    var co = Math.cos(th), si = Math.sin(th);
    // racine symétrique : garde l'orientation (pas de miroir, rotation minimale)
    return { cx: cx * s + ox, cy: cy * s + oy, a: a * s, b: bb * s,
      L: [s * (a * co * co + bb * si * si), s * (a - bb) * co * si, s * (a - bb) * co * si, s * (a * si * si + bb * co * co)] };
  }
  function invL(L) { var d = L[0] * L[3] - L[1] * L[2]; return [L[3] / d, -L[1] / d, -L[2] / d, L[0] / d]; }

  function findBoard(img) {
    var w = img.width, h = img.height, D = img.data, i, j;
    var red = new Uint8Array(w * h), grn = new Uint8Array(w * h);
    for (i = 0, j = 0; i < w * h; i++, j += 4) { var c = colorClass(D[j], D[j + 1], D[j + 2]); if (c === 1) red[i] = 1; else if (c === 2) grn[i] = 1; }
    var best = null;
    // Les cases rouges et vertes se touchent à chaque fil des anneaux « triple » et « double » : 20 points sur chaque anneau.
    [Math.max(1, Math.round(Math.max(w, h) / 320)), Math.max(2, Math.round(Math.max(w, h) / 200))].forEach(function (d) {
      if (best && best.quality > 0.8) return;
      var dr = dilate(red, w, h, d), dg = dilate(grn, w, h, d), both = new Uint8Array(w * h);
      for (i = 0; i < w * h; i++) both[i] = dr[i] & dg[i];
      var pts = components(both, w, h).filter(function (p) { return p.n >= 3; });
      if (pts.length > 260) { pts.sort(function (a, b) { return b.n - a.n; }); pts.length = 260; }
      if (pts.length < 12) return;
      var cands = ransac(pts, w, h);
      for (var q = 0; q < cands.length; q++) {
        var H = initial(img, cands[q], pts); if (!H) continue;
        var f = refine(img, H, [9, 7, 5, 4, 3, 3]);
        if (f && (!best || f.quality > best.quality)) best = f;
        if (best && best.quality > 0.85) break;
      }
    });
    return best;
  }
  function ransac(pts, w, h) {
    var rnd = rng(7), n = pts.length, out = [], it, i;
    for (it = 0; it < 6000; it++) {
      var s = [], used = {};
      while (s.length < 5) { var k = (rnd() * n) | 0; if (!used[k]) { used[k] = 1; s.push(pts[k]); } }
      var e = ellipse5(s);
      if (!e || e.b < 0.3 * e.a || e.a > 0.9 * Math.max(w, h) || e.b < 0.06 * Math.min(w, h)) continue;
      var V = invL(e.L), n1 = 0, n2 = 0;
      for (i = 0; i < n; i++) {
        var x = pts[i].x - e.cx, y = pts[i].y - e.cy, r = Math.sqrt(Math.pow(V[0] * x + V[1] * y, 2) + Math.pow(V[2] * x + V[3] * y, 2));
        if (Math.abs(r - 1) < 0.022) n1++; else if (r > 0.5 && r < 0.74) n2++;
      }
      e.score = Math.min(n1, 24) + 0.7 * Math.min(n2, 22) - 0.4 * Math.max(0, n2 - 30);
      if (n1 >= 8) out.push(e);
    }
    out.sort(function (a, b) { return b.score - a.score; });
    var keep = [];
    for (i = 0; i < out.length && keep.length < 5; i++) {
      var o = out[i];
      if (!keep.some(function (q) { return Math.abs(q.cx - o.cx) + Math.abs(q.cy - o.cy) < 0.12 * q.a && Math.abs(q.a - o.a) < 0.1 * q.a; })) keep.push(o);
    }
    return keep;
  }
  function sampler(img) {
    var w = img.width, h = img.height, D = img.data;
    return function (x, y, o) {
      if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1)) return false;
      var x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, p = 4 * (y0 * w + x0), q = p + 4 * w;
      for (var c = 0; c < 3; c++) o[c] = (D[p + c] * (1 - fx) + D[p + 4 + c] * fx) * (1 - fy) + (D[q + c] * (1 - fx) + D[q + 4 + c] * fx) * fy;
      return true;
    };
  }
  function initial(img, e, pts) {
    var V = invL(e.L), N = [], i, bull = null;
    pts.forEach(function (p) {
      var x = p.x - e.cx, y = p.y - e.cy, q = { x: V[0] * x + V[1] * y, y: V[2] * x + V[3] * y, n: p.n }; q.r = Math.sqrt(q.x * q.x + q.y * q.y);
      if (q.r < 1.05) N.push(q);
      if (q.r < 0.3 && (!bull || q.n > bull.n)) bull = q;
    });
    var tries = [[0, 0]]; if (bull) tries.unshift([bull.x, bull.y]);
    var best = null, get = sampler(img), px = [0, 0, 0];
    tries.forEach(function (p) {
      // Image du centre connue : transformation projective du disque dans lui-même qui envoie le centre sur ce point
      var a = Math.sqrt(p[0] * p[0] + p[1] * p[1]), co = a ? p[0] / a : 1, si = a ? p[1] / a : 0, g = Math.sqrt(1 - a * a);
      var K = mul(mul([co, -si, 0, si, co, 0, 0, 0, 1], [1, 0, a, 0, g, 0, a, 0, 1]), [co, si, 0, -si, co, 0, 0, 0, 1]);
      var Kinv = inv(K), cs = 0, sn = 0;
      N.forEach(function (q) { if (q.r < 0.45) return; var u = apply(Kinv, q.x, q.y), t = Math.atan2(u[0], -u[1]) * 20; cs += Math.cos(t); sn += Math.sin(t); });
      var ph = Math.atan2(sn, cs) / 20;   // position des fils, modulo 18°
      var E = [e.L[0], e.L[1], e.cx, e.L[2], e.L[3], e.cy, 0, 0, 1], S = [1 / 166, 0, 0, 0, 1 / 166, 0, 0, 0, 1];
      for (i = -10; i < 10; i++) {
        var th = ph + (i + 0.5) * SEG, c = Math.cos(th), s = Math.sin(th);
        var H = norm(mul(mul(E, K), mul([c, -s, 0, s, c, 0, 0, 0, 1], S))), sc = 0;
        for (var k = 0; k < 20; k++) [103, 166].forEach(function (r) {
          var t = k * SEG, u = apply(H, r * Math.sin(t), -r * Math.cos(t));
          if (get(u[0], u[1], px)) { var cl = colorClass(px[0], px[1], px[2]); if (cl) sc += (cl === (k % 2 ? 2 : 1)) ? 1 : -1; }
        });
        var o = apply(H, 0, 0), up = apply(H, 0, -100), tilt = Math.abs(Math.atan2(up[0] - o[0], o[1] - up[1]));   // le 20 est supposé en haut
        var tot = sc - 6 * tilt;
        if (!best || tot > best.s) best = { s: tot, H: H, c: sc };
      }
    });
    return best && best.c > 8 ? best.H : null;
  }

  // Bords connus de la cible : { x, y, nx, ny, t } ; t = type de contraste attendu dans le sens de la normale
  var EDGES = (function () {
    var out = [], k, i;
    for (k = 0; k < 20; k++) for (i = -1; i <= 1; i++) {
      var t = (k + i * 0.28) * SEG, sx = Math.sin(t), sy = -Math.cos(t);
      [[R.t1, 1], [R.t2, -1], [R.d1, 1], [R.d2, -1]].forEach(function (q) { out.push({ x: q[0] * sx, y: q[0] * sy, nx: sx, ny: sy, t: 'c', s: q[1], k: k }); });
    }
    for (k = 0; k < 20; k++) {
      var a = (k + 0.5) * SEG, x = Math.sin(a), y = -Math.cos(a), sg = k % 2 ? -1 : 1;   // case k (paire : noire) -> k + 1
      [45, 60, 75, 90, 118, 132, 146, 156].forEach(function (r) { out.push({ x: r * x, y: r * y, nx: -y, ny: x, t: 'l', s: sg, k: k }); });
      [103, 166].forEach(function (r) { out.push({ x: r * x, y: r * y, nx: -y, ny: x, t: 'g', s: sg, k: k }); });
    }
    return out;
  })();
  function feature(px, t) {
    var r = px[0], g = px[1], b = px[2], m = Math.max(r, g, b) + 20;
    if (t === 'l') return (r + g + b) / 3;
    if (t === 'g') return 140 * (g - r) / m;
    return 140 * Math.abs(r - g) / m;   // couleur vive (anneau) contre noir ou blanc
  }
  // Affine l'homographie en alignant les bords de la cible sur ceux de l'image (moindres carrés robustes).
  function refine(img, H0, spans) {
    var get = sampler(img), H = norm(H0), px = [0, 0, 0], quality = 0, resid = 99, it, i, j;
    for (it = 0; it < spans.length; it++) {
      var span = spans[it], step = 0.5, half = 3, n = Math.round((span + half) / step), rows = [], tot = 0;
      var hw = Math.round(half / step);
      for (i = 0; i < EDGES.length; i++) {
        var e = EDGES[i], prof = [], ok = true;
        for (j = -n; j <= n; j++) {
          var u = apply(H, e.x + e.nx * j * step, e.y + e.ny * j * step);
          if (!get(u[0], u[1], px)) { ok = false; break; }
          prof.push(feature(px, e.t));
        }
        tot++;
        if (!ok) continue;
        var cum = [0]; for (j = 0; j < prof.length; j++) cum.push(cum[j] + prof[j]);
        var bs = -1e9, bj = 0;
        for (j = hw; j < prof.length - hw; j++) {
          var v = e.s * ((cum[j + hw + 1] - cum[j + 1]) - (cum[j] - cum[j - hw])) / hw - 0.8 * Math.abs(j - n) * step;
          if (v > bs) { bs = v; bj = j; }
        }
        if (bs < 14) continue;
        var off = (bj - n) * step;
        var p = apply(H, e.x, e.y), q = apply(H, e.x + e.nx * off, e.y + e.ny * off), p2 = apply(H, e.x + e.nx, e.y + e.ny);
        var nx = p2[0] - p[0], ny = p2[1] - p[1], L = Math.sqrt(nx * nx + ny * ny);
        rows.push({ x: e.x / 170, y: e.y / 170, px: p[0], py: p[1], nx: nx / L, ny: ny / L, d: (q[0] - p[0]) * nx / L + (q[1] - p[1]) * ny / L, mm: off });
      }
      quality = rows.length / tot;
      if (rows.length < 60) return null;
      var abs = rows.map(function (r) { return Math.abs(r.mm); }).sort(function (a, b) { return a - b; });
      resid = abs[abs.length >> 1];
      var G = mul(H, [170, 0, 0, 0, 170, 0, 0, 0, 1]), sc = 1 / G[8]; G = G.map(function (v) { return v * sc; });
      var A = [], B = [], a, b;
      for (a = 0; a < 8; a++) { A.push([0, 0, 0, 0, 0, 0, 0, 0]); B.push(0); }
      var cut = Math.max(1, 2.5 * resid);
      rows.forEach(function (r) {
        var wd = 1 / (1 + (r.mm / cut) * (r.mm / cut)), w = G[6] * r.x + G[7] * r.y + 1, z = -(r.nx * r.px + r.ny * r.py) / w;
        var J = [r.nx * r.x / w, r.nx * r.y / w, r.nx / w, r.ny * r.x / w, r.ny * r.y / w, r.ny / w, z * r.x, z * r.y];
        for (a = 0; a < 8; a++) { B[a] += wd * J[a] * r.d; for (b = 0; b < 8; b++) A[a][b] += wd * J[a] * J[b]; }
      });
      for (a = 0; a < 8; a++) A[a][a] *= 1 + 1e-6;
      var dx = solve(A, B); if (!dx) return null;
      for (a = 0; a < 8; a++) G[a] += dx[a];
      H = norm(mul(G, [1 / 170, 0, 0, 0, 1 / 170, 0, 0, 0, 1]));
      if (!H.every(isFinite)) return null;
    }
    return { H: H, quality: quality, resid: resid };
  }

  // ---------- Vue de face : la cible redressée, 1,5 pixel par millimètre ----------
  var S = 600, PX = 1.5, HALF = 200, NP = S * S;
  function warp(img, H, out, ox, oy) {   // ox, oy : position du recadrage dans l'image complète
    var w = img.width, h = img.height, D = img.data, i = 0, x, y;
    ox = ox || 0; oy = oy || 0;
    for (y = 0; y < S; y++) {
      var Y = (y + 0.5) / PX - HALF;
      for (x = 0; x < S; x++, i += 3) {
        var X = (x + 0.5) / PX - HALF, z = H[6] * X + H[7] * Y + H[8];
        var u = (H[0] * X + H[1] * Y + H[2]) / z - ox, v = (H[3] * X + H[4] * Y + H[5]) / z - oy;
        if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) { out[i] = out[i + 1] = out[i + 2] = 0; continue; }
        var x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, p = 4 * (y0 * w + x0), q = p + 4 * w;
        var a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
        out[i] = D[p] * a + D[p + 4] * b + D[q] * c + D[q + 4] * d;
        out[i + 1] = D[p + 1] * a + D[p + 5] * b + D[q + 1] * c + D[q + 5] * d;
        out[i + 2] = D[p + 2] * a + D[p + 6] * b + D[q + 2] * c + D[q + 6] * d;
      }
    }
    return out;
  }

  // Position de la caméra par rapport à la cible (mm) : foot = point de la cible juste en face de l'objectif, dist = éloignement.
  function cameraPose(H, w, h, zoom) {
    var L = Math.max(w, h), T = [1, 0, -w / 2, 0, 1, -h / 2, 0, 0, 1], B = mul(T, H), f = 0.78 * L * (zoom || 1), f0 = f;
    // focale déduite de la perspective quand la vue est assez oblique, sinon valeur habituelle d'un téléphone
    var d1 = B[6] * B[7], n1 = -(B[0] * B[1] + B[3] * B[4]);
    var d2 = B[6] * B[6] - B[7] * B[7], n2 = -(B[0] * B[0] + B[3] * B[3] - B[1] * B[1] - B[4] * B[4]);
    var den = d1 * d1 + d2 * d2, f2 = (n1 * d1 + n2 * d2) / den;
    var sc = (B[0] * B[0] + B[3] * B[3] + B[1] * B[1] + B[4] * B[4]) / 2;
    if (Math.sqrt(den) * f * f > 0.12 * sc && f2 > 0) f = Math.min(1.5 * f0, Math.max(0.5 * f0, Math.sqrt(f2)));
    var r1 = [B[0] / f, B[3] / f, B[6]], r2 = [B[1] / f, B[4] / f, B[7]], t = [B[2] / f, B[5] / f, B[8]];
    var len = function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }, k = 2 / (len(r1) + len(r2));
    if (t[2] < 0) k = -k;
    var s = function (a) { return a.map(function (v) { return v * k; }); };
    r1 = s(r1); r2 = s(r2); t = s(t);
    var r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
    var dot = function (a) { return -(a[0] * t[0] + a[1] * t[1] + a[2] * t[2]); };
    return { x: dot(r1), y: dot(r2), dist: Math.abs(dot(r3)), f: f / L };
  }
  // Décalage apparent (mm sur la cible) de l'ailette par rapport à la pointe, pour une fléchette plantée en (x, y).
  function tailShift(cam, x, y) {
    var h = 120, k = cam.dist / Math.max(100, cam.dist - h);
    return [(x - cam.x) * (k - 1), (y - cam.y) * (k - 1) - 14 * k];   // les fléchettes penchent un peu, ailettes vers le haut
  }

  // ---------- Différence entre deux vues redressées ----------
  function gains(cur, ref) {
    var g = [];
    for (var c = 0; c < 3; c++) {
      var q = [];
      for (var i = 3 * (S * 20 + 20) + c; i < 3 * NP; i += 3 * 97) if (ref[i] > 45 && cur[i] > 12 && ref[i] < 245 && cur[i] < 245) q.push(cur[i] / ref[i]);
      q.sort(function (a, b) { return a - b; });
      g.push(q.length > 80 ? q[q.length >> 1] : 1);
    }
    return g;
  }
  // Petit déplacement de la caméra entre deux images (en pixels redressés), estimé sur les pixels inchangés
  function drift(cur, ref, g) {
    var dx = 0, dy = 0;
    for (var it = 0; it < 3; it++) {
      var a = 0, b = 0, c = 0, u = 0, v = 0, ix = Math.round(dx), iy = Math.round(dy);
      for (var y = 12; y < S - 12; y += 3) for (var x = 12 + y % 3; x < S - 12; x += 3) {
        var i = 3 * (y * S + x) + 1, j = i - 3 * (iy * S + ix);
        var gx = (ref[j + 3] - ref[j - 3]) * g / 2, gy = (ref[j + 3 * S] - ref[j - 3 * S]) * g / 2;
        if (gx * gx + gy * gy < 60) continue;
        var e = ref[j] * g - cur[i] - gx * (dx - ix) - gy * (dy - iy), w = 1 / (1 + e * e / 225);
        a += w * gx * gx; b += w * gx * gy; c += w * gy * gy; u += w * gx * e; v += w * gy * e;
      }
      var d = a * c - b * b; if (d < 1) break;
      dx += (c * u - b * v) / d; dy += (a * v - b * u) / d;
      if (Math.abs(dx) > 9 || Math.abs(dy) > 9) return { x: 0, y: 0, lost: true };
    }
    return { x: dx, y: dy };
  }
  // La caméra a bougé, ou refait sa mise au point : déformation (affine) entre deux vues redressées, estimée sur la cible seule,
  // sans les chiffres (ils sont en avant, et leur anneau peut tourner). Renvoie { M : passage de ref à cur en mm, move : déplacement maximal en mm } ou null.
  function fit(cur, ref) {
    var small = function (v, k) {   // image grise réduite k fois
      var n = S / k, o = new Float32Array(n * n);
      for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) { var i = 3 * (y * S + x); o[((y / k) | 0) * n + ((x / k) | 0)] += (v[i] + 2 * v[i + 1] + v[i + 2]) / (4 * k * k); }
      return o;
    };
    var q = [0, 0, 0, 0, 0, 0], i, j;   // déplacement en mm : q0 + q1 X + q2 Y, q3 + q4 X + q5 Y (X, Y de -1 à 1)
    for (var lev = 0; lev < 3; lev++) {
      var k = [6, 3, 1.5][lev] | 0 || 1, n = S / k, A = small(cur, k), B = small(ref, k), px = PX / k, st = lev < 2 ? 1 : 3, g = 1, L = [];
      for (i = 7; i < n * n; i += 13) if (B[i] > 45 && A[i] > 12 && B[i] < 245) L.push(A[i] / B[i]);
      if (L.length < 60) return null;
      L.sort(function (a, b) { return a - b; }); g = L[L.length >> 1];
      for (var it = 0; it < 7; it++) {
        var N = [], R = [0, 0, 0, 0, 0, 0]; for (i = 0; i < 36; i++) N.push(0);
        for (var y = 2; y < n - 2; y += st) for (var x = 2 + y % st; x < n - 2; x += st) {
          var p = y * n + x, X = ((x + 0.5) / px - HALF) / HALF, Y = ((y + 0.5) / px - HALF) / HALF; if (X * X + Y * Y > 0.72 || !B[p]) continue;
          var gx = (B[p + 1] - B[p - 1]) * g / 2 * px, gy = (B[p + n] - B[p - n]) * g / 2 * px; if (gx * gx + gy * gy < 60 * px * px) continue;
          var u = x + (q[0] + q[1] * X + q[2] * Y) * px, v = y + (q[3] + q[4] * X + q[5] * Y) * px, a = Math.floor(u), b = Math.floor(v); if (a < 0 || b < 0 || a > n - 2 || b > n - 2) continue;
          var f = u - a, h = v - b, c = b * n + a, z = A[c] * (1 - f) * (1 - h) + A[c + 1] * f * (1 - h) + A[c + n] * (1 - f) * h + A[c + n + 1] * f * h; if (z < 2) continue;
          var e = B[p] * g - z, w = 1 / (1 + e * e / 400), J = [gx, gx * X, gx * Y, gy, gy * X, gy * Y];
          for (i = 0; i < 6; i++) { R[i] += w * J[i] * e; for (j = 0; j < 6; j++) N[6 * i + j] += w * J[i] * J[j]; }
        }
        for (i = 0; i < 6; i++) {   // résolution directe
          var d = N[7 * i]; if (!(d > 1e-3)) return null;
          for (j = 0; j < 6; j++) if (j !== i) { var m = N[6 * j + i] / d; for (var t = i; t < 6; t++) N[6 * j + t] -= m * N[6 * i + t]; R[j] -= m * R[i]; }
        }
        for (i = 0; i < 6; i++) q[i] += R[i] / N[7 * i];
        if (!(Math.abs(q[0]) + Math.abs(q[1]) + Math.abs(q[2]) + Math.abs(q[3]) + Math.abs(q[4]) + Math.abs(q[5]) < 60)) return null;
      }
    }
    var mx = 0;
    for (i = 0; i < 12; i++) { var cx = 0.85 * Math.cos(i * Math.PI / 6), sy = 0.85 * Math.sin(i * Math.PI / 6); mx = Math.max(mx, Math.sqrt(Math.pow(q[0] + q[1] * cx + q[2] * sy, 2) + Math.pow(q[3] + q[4] * cx + q[5] * sy, 2))); }
    return { M: [1 + q[1] / HALF, q[2] / HALF, q[0], q[4] / HALF, 1 + q[5] / HALF, q[3], 0, 0, 1], move: mx };
  }
  function shift(ref, d) {   // image de référence décalée pour se superposer à l'image actuelle
    if (Math.abs(d.x) < 0.05 && Math.abs(d.y) < 0.05) return ref;
    var out = new Uint8Array(3 * NP), ix = Math.floor(-d.x), iy = Math.floor(-d.y), fx = -d.x - ix, fy = -d.y - iy;
    var A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, E = fx * fy;
    for (var y = 10; y < S - 11; y++) for (var x = 10; x < S - 11; x++) {
      var i = 3 * (y * S + x), j = i + 3 * (iy * S + ix), k = j + 3 * S;
      for (var c = 0; c < 3; c++) out[i + c] = ref[j + c] * A + ref[j + 3 + c] * B + ref[k + c] * C + ref[k + 3 + c] * E + 0.5;
    }
    return out;
  }
  // Carte des changements : un pixel ne compte que s'il diffère aussi de ses voisins dans l'image de référence
  // (un léger tremblement de la caméra ne fait donc pas ressortir les fils).
  function diffMap(cur, ref) {
    var g = gains(cur, ref), out = new Uint8Array(NP), x, y, k, NB = [0, 3, -3, 3 * S, -3 * S, 3 * S + 3, 3 * S - 3, -3 * S + 3, -3 * S - 3];
    ref = shift(ref, drift(cur, ref, g[1]));
    var hole = function (v, i) { return !(v[i] || v[i + 1] || v[i + 2]); }, near = [0, 12, -12, 12 * S, -12 * S];   // hors de l'image filmée : noir pur, dont le bord se déplace avec la caméra
    for (y = 12; y < S - 12; y++) for (x = 12; x < S - 12; x++) {
      var p = y * S + x, i = 3 * p, best = 1e9;
      for (k = 0; k < 5; k++) if (hole(cur, i + near[k]) || hole(ref, i + near[k])) break;
      if (k < 5) continue;
      var a = cur[i], b = cur[i + 1], c = cur[i + 2];
      for (k = 0; k < NB.length; k++) {
        var j = i + NB[k], u = Math.abs(a - ref[j] * g[0]), v = Math.abs(b - ref[j + 1] * g[1]), w = Math.abs(c - ref[j + 2] * g[2]);
        var m = u > v ? (u > w ? u : w) : (v > w ? v : w);
        if (m < best) { best = m; if (m < 10) break; }
      }
      out[p] = best > 255 ? 255 : best;
    }
    out.gain = g; out.ref = ref;
    return out;
  }
  var HI = 26, LO = 13;
  // Groupes de pixels changés (pixels forts réunis à moins de ~3 mm les uns des autres)
  function blobs(D) {
    var m = new Uint8Array(NP), i, x, y;
    for (i = 0; i < NP; i++) m[i] = D[i] > HI ? 1 : 0;
    var big = dilate(m, S, S, 2), lab = new Int16Array(NP), out = [], st = [];
    for (i = 0; i < NP; i++) {
      if (!big[i] || lab[i] || !m[i]) continue;
      var b = { id: out.length + 1, n: 0, px: [] }; lab[i] = b.id; st.push(i);
      while (st.length) {
        var p = st.pop(); x = p % S; y = (p / S) | 0;
        if (m[p]) { b.n++; b.px.push(p); }
        if (x > 0 && big[p - 1] && !lab[p - 1]) { lab[p - 1] = b.id; st.push(p - 1); }
        if (x < S - 1 && big[p + 1] && !lab[p + 1]) { lab[p + 1] = b.id; st.push(p + 1); }
        if (y > 0 && big[p - S] && !lab[p - S]) { lab[p - S] = b.id; st.push(p - S); }
        if (y < S - 1 && big[p + S] && !lab[p + S]) { lab[p + S] = b.id; st.push(p + S); }
      }
      out.push(b);
    }
    return out.filter(function (q) { return q.n >= 25; }).sort(function (a, c) { return c.n - a.n; });
  }

  // Rapport de luminosité si le pixel a gardé sa teinte en s'assombrissant (ombre possible), sinon 0
  function shade(cur, ref, g, i) {
    i *= 3;
    var a = cur[i] / (ref[i] * g[0] + 1), b = cur[i + 1] / (ref[i + 1] * g[1] + 1), c = cur[i + 2] / (ref[i + 2] * g[2] + 1);
    var mx = Math.max(a, b, c), mn = Math.min(a, b, c);
    return (mx < 1.04 && mn > 0.38 && mx - mn < 0.11) ? (a + b + c) / 3 : 0;
  }
  // La pointe en acier est fine et peu contrastée : on prolonge l'axe tant que son centre se distingue de ses deux côtés.
  function extend(cur, ref, g, ax, ay, off, tip) {
    var val = function (t, o) {
      var x = Math.round((t * ax - (off + o) * ay + HALF) * PX - 0.5), y = Math.round((t * ay + (off + o) * ax + HALF) * PX - 0.5);
      if (x < 12 || y < 12 || x >= S - 12 || y >= S - 12) return null;
      var i = 3 * (y * S + x); return [cur[i] - ref[i] * g[0], cur[i + 1] - ref[i + 1] * g[1], cur[i + 2] - ref[i + 2] * g[2]];
    };
    var end = tip, bad = 0;
    for (var t = tip - 1; t > tip - 32; t -= 1.5) {
      var best = 0;
      [-0.7, 0, 0.7].forEach(function (o0) {
        var c = [0, 0, 0], s = [0, 0, 0], nc = 0, ns = 0, k, q;
        for (k = -2; k <= 2; k++) {
          q = val(t + k * 0.7, o0); if (q) { c[0] += q[0]; c[1] += q[1]; c[2] += q[2]; nc++; }
          [-3, -2.4, 2.4, 3].forEach(function (o) { q = val(t + k * 0.7, o0 + o); if (q) { s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; ns++; } });
        }
        if (nc && ns) best = Math.max(best, (Math.abs(c[0] / nc - s[0] / ns) + Math.abs(c[1] / nc - s[1] / ns) + Math.abs(c[2] / nc - s[2] / ns)) / 3);
      });
      if (best > 8) { end = t; bad = 0; } else if (++bad > 2) break;
    }
    return end + 1.2;   // le flou agrandit un peu la fléchette
  }
  // L'ombre d'une fléchette part de sa pointe : vue de dessous ou de côté, elle prolonge souvent le fût en ligne droite.
  // On cherche donc l'endroit où l'axe cesse d'être « la cible en plus sombre » (ombre) pour devenir un objet : après la pointe,
  // une partie fine (l'acier), puis le fût plus large, et une longueur totale plausible pour cette caméra.
  // Renvoie { at : longueur d'ombre à retirer, alt : autre réponse presque aussi plausible, ou null }. Coefficients réglés sur des images simulées.
  function unshade(cur, D, ax, ay, off, tip, tail, cam) {
    var g = D.gain, ref = D.ref, n = Math.min(90, Math.floor(tail - tip - 25)), C = [], Q = [], W = [], t, k, c, o, x, y, none = { at: 0, alt: null };
    if (n < 12) return none;
    var far = tailShift(cam, tip * ax - off * ay, tip * ay + off * ax);
    if (Math.sqrt(far[0] * far[0] + far[1] * far[1]) < 45) return none;   // vue trop de face : la longueur ne renseigne plus
    var px = function (T, O) {
      x = Math.round((T * ax - O * ay + HALF) * PX - 0.5); y = Math.round((T * ay + O * ax + HALF) * PX - 0.5);
      return x < 12 || y < 12 || x >= S - 12 || y >= S - 12 ? -1 : y * S + x;
    };
    for (t = 0; t < n; t++) {
      var u = [0, 0, 0], v = [0, 0, 0], m = 0, wide = 0, i;
      for (k = -2; k <= 2; k++) {
        for (o = -1; o <= 1; o++) {
          i = 3 * px(tip + t + 0.3 * k, off + 0.6 * o); if (i < 0) continue;
          for (c = 0; c < 3; c++) { u[c] += cur[i + c]; v[c] += ref[i + c] * g[c]; } m++;
        }
        for (o = -9; o <= 9; o++) { i = px(tip + t + 0.35 * k, off + o * 2 / 3); if (i >= 0 && D[i] > LO) wide += 2 / 15; }
      }
      if (!m) return none;
      C.push(u.map(function (q) { return q / m; })); Q.push(v.map(function (q) { return q / m; })); W.push(wide);   // couleur vue, couleur de la cible vide, largeur changée (mm)
    }
    var A = [[0, 0, 0, 0, 0, 0]];   // sommes cumulées
    for (t = 0; t < n; t++) {
      var w = A[t].slice();
      for (c = 0; c < 3; c++) { w[0] += C[t][c] * C[t][c]; w[1] += C[t][c] * Q[t][c]; w[2] += Q[t][c] * Q[t][c]; w[3 + c] += C[t][c]; }
      A.push(w);
    }
    var mean = function (a, b) { a = Math.floor(Math.min(a, n - 3)); b = Math.floor(Math.min(Math.max(b, a + 1), n)); var q = 0; for (var e = a; e < b; e++) q += W[e]; return q / (b - a); };
    var res = [], top = null;
    for (var N = 0; N < n - 5; N = N ? N + 1 : 5) {
      var P = tip + N, sh = tailShift(cam, P * ax - off * ay, P * ay + off * ax), L = Math.sqrt(sh[0] * sh[0] + sh[1] * sh[1]), st = Math.max(5, 0.25 * L);
      var d = (tail - P - 1.4 * L) / (18.5 + 0.07 * L), sc = -0.5 * d * d;   // longueur attendue
      sc += 2.6 * Math.min(1, mean(N + 1.1 * st, N + 1.7 * st + 2) / 6) - 4.5 * Math.max(0, mean(N + 0.3 * st, N + 0.8 * st) - 0.86);
      if (N) {
        var b = A[N], r = b[1] / (b[2] + 1); if (r > 0.95 || r < 0.25) continue;
        // écart à « couleur de la cible x r » (ombre), comparé à l'écart à « couleur fixe » (objet)
        var es = Math.max(0, b[0] - 2 * r * b[1] + r * r * b[2]) / 2400, eo = (b[0] - (b[3] * b[3] + b[4] * b[4] + b[5] * b[5]) / N) / 2400, jump = 0;
        for (t = N; t < N + 5; t++) for (c = 0; c < 3; c++) { var z = C[t][c] - r * Q[t][c]; jump += z * z / 15; }
        sc += -5.2 + 0.68 * (Math.max(-18, Math.min(18, eo - es)) - Math.min(18, es)) + 4.1 * Math.min(1, Math.sqrt(jump) / 31);
      }
      res.push([N, sc]); if (!top || sc > top[1]) top = [N, sc];
    }
    var alt = null;
    res.forEach(function (q) { if (Math.abs(q[0] - top[0]) > 6 && q[1] > top[1] - 2 && (!alt || q[1] > alt[1])) alt = q; });
    return { at: top[0], alt: alt ? alt[0] : null };
  }
  // Cherche l'axe d'une fléchette dans la carte D et renvoie la pointe (mm). busy : pixels occupés par les fléchettes précédentes.
  // Lumière rasante : l'ombre d'une fléchette est une droite qui part de sa pointe, souvent dans une autre direction que le fût.
  // La carte des changements dessine alors un coude, et la pointe est au coude. Réglé sur les photos du club (28/12/2026, soleil de côté).
  function elbow(cur, D, ax, ay, off, tip, tail, light) {   // light : direction des ombres déjà mesurée, ou null
    var g = D.gain, ref = D.ref, best = null, T, a, r, k;
    var idx = function (x, y) {   // -1 : hors cadre, ou case trop sombre pour qu'une ombre s'y voie
      var X = Math.round((x + HALF) * PX - 0.5), Y = Math.round((y + HALF) * PX - 0.5); if (X < 13 || Y < 13 || X >= S - 13 || Y >= S - 13) return -1;
      var j = 3 * (Y * S + X); return Math.max(ref[j], ref[j + 1], ref[j + 2]) < 90 ? -1 : j / 3;
    };
    var val = function (x, y) { var i = idx(x, y); return i < 0 ? -1 : Math.min(60, D[i]); };
    var along = function (t0, t1) {
      var c = 0, n = 0; for (var t = t0; t < t1; t += 0.7) { var q = val(t * ax - off * ay, t * ay + off * ax); if (q >= 0) { n++; if (q > 20) c++; } }
      return n > 5 ? c / n : null;
    };
    for (T = tip - 12; T < Math.min(tip + 45, tail - 30); T += 0.75) {
      var before = along(T - 13, T - 2.5), after = along(T + 1.5, T + 14); if (before > 0.65 || (after !== null && after < 0.6)) continue;
      var px = T * ax - off * ay, py = T * ay + off * ax;
      for (a = 0; a < 180; a++) {
        var ux = Math.cos(a * Math.PI / 90), uy = Math.sin(a * Math.PI / 90); if (Math.abs(ux * ay - uy * ax) < 0.34) continue;   // presque dans l'axe : voir unshade
        var sum = 0, n = 0, hit = 0, sh = 0;
        for (r = 3; r < 50; r += 0.75) {
          var x = px + r * ux, y = py + r * uy, i = idx(x, y); if (i < 0) continue;
          var w = 3 + 0.06 * r, l = val(x - w * uy, y + w * ux), m = val(x + w * uy, y - w * ux), c = Math.min(60, D[i]), e = Math.max(l, m, 0);
          n++; sum += c - e; if (c > LO && c > e + 4) hit++; if (c > LO && shade(cur, ref, g, i) > 0) sh++;
        }
        var hint = light && light[0] * ux + light[1] * uy > 0.975;   // même lumière que pour la fléchette précédente : on demande moins de preuves
        if (n < (hint ? 10 : 16) || hit < (hint ? 0.4 : 0.8) * n || (!hint && sh < 0.4 * n)) continue;
        var sc = (hint ? 1.6 : 1) * sum / (n + 12) - 14 * (before || 0) ;
        if (!best || sc > best.sc) best = { sc: sc, t: T, x: ux, y: uy, hit: hit / n, n: n, sh: sh / n, bef: before, aft: after };
      }
    }
    if (!best || best.sc <= 24) return null;
    // Droite ajustée au milieu de l'ombre, puis croisée avec l'axe du fût.
    var bx = best.t * ax - off * ay, by = best.t * ay + off * ax, m0 = 0, m1 = 0;
    for (k = 0; k < 4; k++) {
      var s0 = 0, s1 = 0, s2 = 0, q0 = 0, q1 = 0;
      for (r = 3; r < 50; r += 0.75) for (var o = -3; o <= 3; o += 0.5) {
        var O = o + m0 + m1 * r, j = idx(bx + r * best.x - O * best.y, by + r * best.y + O * best.x); if (j < 0 || D[j] <= LO) continue;
        var u = Math.min(40, D[j]) / (1 + o * o / 2); s0 += u; s1 += u * r; s2 += u * r * r; q0 += u * O; q1 += u * O * r;
      }
      var de = s0 * s2 - s1 * s1; if (de < 1) return null;
      m1 = (s0 * q1 - s1 * q0) / de; m0 = (q0 - m1 * s1) / s0;
    }
    var dx = best.x - m1 * best.y, dy = best.y + m1 * best.x, cr = ax * dy - ay * dx, move = (-m0 * best.y * dy - m0 * best.x * dx) / (cr || 1);
    if (Math.abs(cr) > 0.3 && Math.abs(move) < 9) best.t += move;
    return best;
  }
  function findDart(cur, D, cam, busy, light) {
    var g = D.gain, ref = D.ref, i, k, P = [], cx = 0, cy = 0, sw = 0;
    for (i = 0; i < NP; i++) {
      if (D[i] <= LO ) continue;
      var x = (i % S + 0.5) / PX - HALF, y = (((i / S) | 0) + 0.5) / PX - HALF;
      // ombre : même teinte que la cible, simplement plus sombre, et sans relief (un fût en métal a des reflets)
      var w = D[i] > HI ? 1 : 0.3, sh = shade(cur, ref, g, i);
      if (sh > 0) {
        var a = shade(cur, ref, g, i - 1), b = shade(cur, ref, g, i + 1), c = shade(cur, ref, g, i - S), d = shade(cur, ref, g, i + S);
        var flat = Math.max(Math.abs(a - b), Math.abs(c - d));
        w *= (Math.min(a, b, c, d) > 0 && flat < 0.13) ? 0.05 : 0.45;
      }
      P.push(x, y, w); if (D[i] > HI) { cx += w * x; cy += w * y; sw += w; }
    }
    if (sw < 20) return null;
    cx /= sw; cy /= sw;
    var hidden = function (tt, oo) {
      if (!busy) return false;
      var t = (tt - NA / 2) * BIN, o = (oo - NO / 2) * BIN, x = Math.round((t * ux - o * uy + HALF) * PX), y = Math.round((t * uy + o * ux + HALF) * PX);
      return x >= 0 && y >= 0 && x < S && y < S && !!busy[y * S + x];
    };
    var ux, uy, n = P.length / 3, best = null, BIN = 2, NO = 220, NA = 240, half = 2.6;
    for (var pass = 0; pass < 2; pass++) {
      var a0 = pass ? best.a - 0.06 : 0, a1 = pass ? best.a + 0.0601 : Math.PI, st = pass ? 0.012 : 0.06;
      for (var a = a0; a < a1; a += st) {
        ux = Math.cos(a); uy = Math.sin(a);
        // projection : le long de l'axe (t) et en travers (o)
        var acc = new Float32Array(NO * NA);
        for (k = 0; k < n; k++) {
          var t = P[3 * k] * ux + P[3 * k + 1] * uy, o = -P[3 * k] * uy + P[3 * k + 1] * ux;
          var oi = Math.round(o / BIN) + NO / 2, ti = Math.round(t / BIN) + NA / 2;
          if (oi > 0 && oi < NO - 1 && ti >= 0 && ti < NA) acc[oi * NA + ti] += P[3 * k + 2];
        }
        for (var oo = 1; oo < NO - 1; oo++) {
          // longueur continue couverte dans une bande de ~6 mm
          var run = 0, gap = 0, start = 0, sum = 0, full = 5;
          for (var tt = 0; tt <= NA; tt++) {
            var c = tt < NA ? Math.min(1, (acc[oo * NA + tt] + 0.5 * (acc[(oo - 1) * NA + tt] + acc[(oo + 1) * NA + tt])) / full) : 0;
            if (c > 0.16) { if (!run) { start = tt; sum = 0; } run = tt - start + 1; gap = 0; sum += c; }
            else if (run && tt < NA && gap < 25 && hidden(tt, oo)) gap += 0.2;   // caché par une fléchette déjà plantée
            else if (run && (++gap > 9 || tt >= NA)) {
              var tm = (start + run / 2 - NA / 2) * BIN, om = (oo - NO / 2) * BIN, mxx = tm * ux - om * uy, myy = tm * uy + om * ux;
              var sh = tailShift(cam, mxx, myy), sl = Math.sqrt(sh[0] * sh[0] + sh[1] * sh[1]);
              var cs = (sh[0] * ux + sh[1] * uy) / (sl || 1), prior = sl < 12 ? 0.8 : (sl > 35 && Math.abs(cs) < 0.75) ? 0.1 : 0.35 + 0.65 * Math.pow(Math.abs(cs), 3);
              var full150 = Math.max(45, 1.35 * sl), sc = sum * BIN * prior * Math.min(1, 1.15 * full150 / (run * BIN));
              if (!best || sc > best.s) best = { full: full150,  s: sc, a: a, o: om, t0: (start - NA / 2) * BIN, t1: (start + run - NA / 2) * BIN, dir: cs >= 0 ? 1 : -1, sl: sl, cs: cs };
              run = 0; gap = 0;
            }
          }
        }
      }
      if (!best) return null;
    }
    // Axe : dir = +1 si l'ailette est du côté des t croissants. On affine sur la moitié côté pointe (le fût est fin et droit).
    var ax = Math.cos(best.a) * best.dir, ay = Math.sin(best.a) * best.dir, len = best.t1 - best.t0;
    var off = best.o * best.dir, tip = best.dir > 0 ? best.t0 : -best.t1;   // repère : t croît vers l'ailette
    var tx = ax * (tip + len) - ay * off, ty = ay * (tip + len) + ax * off;
    if (len > 1.2 * best.full && Math.max(Math.abs(tx), Math.abs(ty)) < HALF - 14) { tip += len - 1.1 * best.full; len = 1.1 * best.full; }   // trop long : le bout est une ombre
    for (var it = 0; it < 3; it++) {
      var s0 = 0, st1 = 0, so = 0, stt = 0, sto = 0, lim = Math.min(len * 0.6, 75);
      for (k = 0; k < n; k++) {
        var T = P[3 * k] * ax + P[3 * k + 1] * ay, O = -P[3 * k] * ay + P[3 * k + 1] * ax - off;
        if (T < tip - 2 || T > tip + lim || Math.abs(O) > 5 - it) continue;
        var W = P[3 * k + 2]; T -= tip; s0 += W; st1 += W * T; so += W * O; stt += W * T * T; sto += W * T * O;
      }
      var de = s0 * stt - st1 * st1; if (s0 < 8 || de < 1e-6) break;
      var m = Math.max(-0.12, Math.min(0.12, (s0 * sto - st1 * so) / de)), c0 = (so - m * st1) / s0;
      // point de l'axe à t = tip, puis rotation
      var bx = ax * tip - ay * (off + c0), by = ay * tip + ax * (off + c0), q = Math.sqrt(1 + m * m);
      var nx = (ax - ay * m) / q, ny = (ay + ax * m) / q; ax = nx; ay = ny;
      tip = bx * ax + by * ay; off = -bx * ay + by * ax;
      // extrémité côté pointe : dernier pixel changé en continu le long de l'axe
      var occ = new Float32Array(400), base = tip - 60;
      for (k = 0; k < n; k++) {
        T = P[3 * k] * ax + P[3 * k + 1] * ay - base; O = -P[3 * k] * ay + P[3 * k + 1] * ax - off;
        if (T >= 0 && T < 400 && Math.abs(O) < 1.6) occ[T | 0] += P[3 * k + 2];
      }
      var e = 60 + Math.min(25, len * 0.35) | 0, miss = 0, last = e;
      for (; e >= 0; e--) { if (occ[e] > 0.55) { last = e; miss = 0; } else if (++miss > 6) break; }
      tip = base + last;
    }
    var tail = Math.max(tip + 30, best.dir > 0 ? best.t1 : -best.t0);
    tip = extend(cur, ref, g, ax, ay, off, tip);
    var el = elbow(cur, D, ax, ay, off, tip, tail, light);
    var un = el ? { at: el.t - tip, alt: null } : unshade(cur, D, ax, ay, off, tip, tail, cam), alt = null, raw = !el && un.at > 5 ? [ax * tip - ay * off, ay * tip + ax * off] : null;
    if (un.alt !== null) alt = [ax * (tip + un.alt) - ay * off, ay * (tip + un.alt) + ax * off];
    tip += un.at;
    var X = ax * tip - ay * off, Y = ay * tip + ax * off;
    return { x: X, y: Y, alt: alt, raw: raw, ax: ax, ay: ay, len: tail - tip, elbow: el ? [el.x, el.y] : null, score: best.s, cs: best.cs, sl: best.sl };
  }
  // L'anneau des chiffres a tourné ou vibré : les chiffres changent tout autour, ce n'est pas une fléchette. On oublie alors cette couronne.
  function quiet(D) {
    var c = new Uint16Array(20), i, n = 0, r, x, y;
    for (i = 0; i < NP; i++) if (D[i] > HI) { x = (i % S + 0.5) / PX - HALF; y = (((i / S) | 0) + 0.5) / PX - HALF; r = x * x + y * y; if (r > 173 * 173) c[Math.floor((Math.atan2(y, x) / Math.PI + 1) * 9.999)]++; }
    for (i = 0; i < 20; i++) if (c[i] > 24) n++;
    if (n < 8) return D;
    for (i = 0; i < NP; i++) { x = (i % S + 0.5) / PX - HALF; y = (((i / S) | 0) + 0.5) / PX - HALF; if (x * x + y * y > 171 * 171) D[i] = 0; }
    D.ring = true; return D;
  }
  // ---------- Suivi d'une partie ----------
  // o : { H (cible -> image vidéo), w, h (taille de la vidéo), zoom, onEvent(type, données) }
  // tick(now, small, full) : small() renvoie une petite image du cadre, full() la même zone en détail,
  //   sous la forme { img, k, ox, oy } avec : position dans img = k * position dans la vidéo - (ox, oy).
  // Événements : 'dart' (fléchette lue), 'retrait' (on enlève les fléchettes), 'vide' (cible libre), 'gene' (cible cachée), 'perdu' (caméra déplacée).
  function Tracker(o) {
    this.o = o; this.H = o.H; this.reset();
  }
  Tracker.prototype.reset = function () {
    this.prev = null; this.mask = null; this.vide = null; this.ref = null; this.busy = null; this.sum = null; this.nsum = 0; this.wait = null;
    this.count = 0; this.known = []; this.light = null; this.phase = 'init'; this.still = 0; this.done = false; this.odd = 0; this.hold = null; this.want = false; this.stuck = 0; this.log = []; this.asking = null; this.full = this.fullMap = null;
  };
  Tracker.prototype.emit = function (t, d) { if (this.o.onEvent) this.o.onEvent(t, d || {}); };
  Tracker.prototype.moving = function (g) {   // part de la cible qui a bougé depuis l'image précédente
    var w = g.img.width, h = g.img.height, D = g.img.data, n = w * h, i, c = 0, tot = 0, cur = new Uint8Array(n);
    if (!this.mask || this.mask.length !== n) {
      this.mask = new Uint8Array(n); this.prev = null;
      var I = inv(this.H);
      for (i = 0; i < n; i++) { var p = apply(I, (i % w + g.ox) / g.k, (((i / w) | 0) + g.oy) / g.k); this.mask[i] = p[0] * p[0] + p[1] * p[1] < 190 * 190 ? 1 : 0; }
    }
    var P = this.prev, md = 0, s = 0;
    for (i = 0; i < n; i++) cur[i] = (D[4 * i] + 2 * D[4 * i + 1] + D[4 * i + 2]) >> 2;
    this.prev = cur;
    if (!P) return 1;
    for (i = 0; i < n; i += 7) if (this.mask[i]) { md += cur[i] - P[i]; s++; }
    md = s ? md / s : 0;   // variation générale de luminosité : ce n'est pas un mouvement
    for (i = 0; i < n; i++) if (this.mask[i]) { tot++; if (Math.abs(cur[i] - P[i] - md) > 16) c++; }
    return tot ? c / tot : 1;
  };
  Tracker.prototype.view = function (g) {
    return warp(g.img, mul([g.k, 0, 0, 0, g.k, 0, 0, 0, 1], this.H), new Uint8Array(3 * NP), g.ox, g.oy);
  };
  // Bouton « Relancer » : la prochaine image nette devient la nouvelle cible vide, comme si le retrait venait d'être vu.
  Tracker.prototype.restart = function () { this.want = true; this.hold = null; this.still = 0; this.sum = null; this.nsum = 0; this.done = false; this.wait = null; };
  // Reste-t-il une fléchette, par rapport à une ancienne image de la cible vide ?
  Tracker.prototype.left = function (v, g, old) {
    var f = fit(v, old); if (!f || f.move > 40) return false;
    var H = this.H, w = v; if (f.move > 0.4) { this.H = norm(mul(H, f.M)); w = this.view(g); }
    var cam = cameraPose(this.H, this.o.w, this.o.h, this.o.zoom); this.H = H;
    var E = quiet(diffMap(w, old)), e = strong(E), d = e.big >= 400 && e.n < 0.16 * NP ? findDart(w, E, cam, null) : null;   // de minces restes de fils peuvent dessiner une droite : on veut une tache nette
    return !!d && d.score > 40 && d.len > 50;
  };
  Tracker.prototype.note = function (t, a, b) { this.log.push([Math.round(this.at || 0), t, a || 0, b || 0]); if (this.log.length > 60) this.log.shift(); };   // journal joint aux essais
  // Recale la vue si la caméra a bougé ou refait sa mise au point depuis l'image de la cible vide.
  Tracker.prototype.realign = function (v, g) {
    var f = fit(v, this.vide); if (!f || f.move < 0.4 || f.move > 40) return v;
    var H = this.H, a = strong(diffMap(v, this.vide)).n, w, b;
    this.H = norm(mul(H, f.M)); w = this.view(g); b = strong(diffMap(w, this.vide)).n;
    if (b > 0.9 * a) { this.H = H; return v; }   // pas mieux : ce n'était pas la caméra
    this.mask = null; this.cam = cameraPose(this.H, this.o.w, this.o.h, this.o.zoom); this.note('recale', +f.move.toFixed(1));
    return w;
  };
  Tracker.prototype.tick = function (now, small, full) {
    if (this.hold) return 'lecture';   // le modèle donne son avis sur la dernière fléchette
    var m = this.moving(small());
    // Ombre qui tremble, feuillage au soleil : si rien n'est immobile depuis 6 s, on se contente d'une image presque nette.
    if (m <= 0.0012 || !this.calm) this.calm = now;
    if (now - this.calm > 6000 && !this.shaky) this.note('agite', +m.toFixed(4)); this.shaky = now - this.calm > 6000;
    if (m > (this.shaky ? 0.004 : 0.0012)) { this.still = now; this.sum = null; this.nsum = 0; this.done = false; this.wait = null; return 'bouge'; }
    if (now - this.still < 280) return 'attente';
    // Rien n'a bougé pendant la prise de vue non plus : on peut lire. Une fléchette arrivée pile à ce moment-là serait à moitié effacée,
    // mal lue, puis lue une deuxième fois une seconde et demie plus tard.
    if (this.wait) {
      var W = this.wait; this.wait = null; this.done = now;
      this.last = this.shot; this.shot = W.g;   // image analysée, pour qui voudrait la garder
      this.analyse(W.v, W.g, now);
      return 'pret';
    }
    if (this.done && now - this.done < 1500) return 'pret';
    // moyenne de 3 images nettes : moins de bruit
    var g = full(), v = this.view(g), i;
    if (!this.sum) this.sum = new Uint16Array(3 * NP);
    for (i = 0; i < v.length; i++) this.sum[i] += v[i];
    if (++this.nsum < 3) return 'lecture';
    for (i = 0; i < v.length; i++) v[i] = this.sum[i] / 3;
    this.sum = null; this.nsum = 0; this.wait = { v: v, g: g };
    return 'lecture';
  };
  function strong(D) { var b = blobs(D), n = 0; b.forEach(function (q) { n += q.n; }); return { list: b, n: n, big: b.length ? b[0].n : 0 }; }
  Tracker.prototype.empty = function (v, g) {   // la cible est libre : nouvelle image de référence
    var H2 = mul([1, 0, -g.ox, 0, 1, -g.oy, 0, 0, 1], mul([g.k, 0, 0, 0, g.k, 0, 0, 0, 1], this.H)), f = refine(g.img, H2, [4, 3, 3]);
    if (!(f && f.quality > 0.5 && f.resid <= 2)) this.astray(g);
    if (f && f.quality > 0.8 && f.resid <= 1.5) {   // recale les fils si le téléphone a un peu bougé
      this.H = norm(mul(inv([g.k, 0, 0, 0, g.k, 0, 0, 0, 1]), mul([1, 0, g.ox, 0, 1, g.oy, 0, 0, 1], f.H)));
      v = this.view(g);
    }
    this.cam = cameraPose(this.H, this.o.w, this.o.h, this.o.zoom);
    this.vide = this.ref = v; this.full = this.fullMap = null; this.busy = null; this.count = 0; this.known = []; this.phase = 'jeu'; this.odd = 0; this.light = null;
  };
  // Les fils ne tombent plus sur le calage : le téléphone a été déplacé après le calibrage. On ne le signale que si la cible est bien retrouvée ailleurs
  // (calage fait à la main dans une mauvaise lumière : rien à redire).
  Tracker.prototype.astray = function (g) {
    if (this.o.whole) g = this.o.whole();   // image entière : la cible a pu sortir de la zone lue
    var b = findBoard(g.img); if (!sure(b)) return false;
    var H = mul([1 / g.k, 0, 0, 0, 1 / g.k, 0, 0, 0, 1], mul([1, 0, g.ox, 0, 1, g.oy, 0, 0, 1], b.H)), p = apply(mul(inv(this.H), H), 0, 0), gap = Math.sqrt(p[0] * p[0] + p[1] * p[1]);
    this.note('decale', Math.round(gap)); this.emit('decale', { gap: gap }); return true;
  };
  // Retrait commencé, mais la cible ne ressemble plus tout à fait à l'image de départ (lumière, chiffre déplacé) :
  // si plus rien n'a la forme d'une fléchette pendant 3 s, elle est vide.
  Tracker.prototype.over = function (v, g, now) {
    var E = quiet(diffMap(v, this.vide)), e = strong(E), d = e.big >= 250 && e.n <= 0.16 * NP ? findDart(v, E, this.cam, null) : null;
    if (e.n > 0.16 * NP || (d && d.score > 30 && d.len > 40 && !this.gone(d))) {
      this.stuck = 0;
      // Toutes les fléchettes lues sont parties (ou la volée était complète) et il ne reste qu'une trace qui ne change plus : elle était déjà là au départ.
      var all = !!this.fullMap && back(this.fullMap, E) >= 0.8;
      if (e.n > 0.16 * NP || !(all || this.count >= 3)) { this.trace = 0; return false; }
      if (!this.trace || Math.abs(e.n - this.traceN) > 0.15 * this.traceN) { this.trace = now; this.traceN = e.n; }
      if (now - this.trace < (all ? 5900 : 7900)) return false;
      this.trace = 0; this.note('repris', e.n, e.big, 1); this.empty(v, g); this.emit('vide'); return true;
    }
    this.trace = 0;
    if (e.big < 45) return false;   // vraiment vide : traité juste après
    if (!this.stuck) this.stuck = now;
    if (now - this.stuck < 2900) return false;
    this.stuck = 0; this.note('repris', e.n, e.big); this.empty(v, g); this.emit('vide'); return true;
  };
  // Trace qui n'apparaît que pendant le retrait, à un endroit où rien n'avait changé quand les fléchettes étaient plantées :
  // une fléchette était déjà là quand l'image « cible vide » a été prise, et on vient de l'enlever. Ce n'est pas une fléchette qui reste.
  Tracker.prototype.gone = function (d) {
    if (!this.full) return false;
    var F = this.fullMap || (this.fullMap = quiet(diffMap(this.full, this.vide))), n = 0, k = 0, t, o, i;
    for (t = 4; t < d.len; t += 2) for (o = -3; o <= 3; o += 1.5) {
      var x = Math.floor((d.x + d.ax * t - d.ay * o + HALF) * PX), y = Math.floor((d.y + d.ay * t + d.ax * o + HALF) * PX);
      if (x < 0 || y < 0 || x >= S || y >= S) continue;
      i = y * S + x; n++; if (F[i] > HI) k++;
    }
    return n > 0 && k < 0.2 * n;
  };
  // Part des fléchettes déjà lues (F : avant, E : maintenant, par rapport à la cible vide) qui ont disparu. Une fléchette de plus n'en efface presque rien.
  function back(F, E) {
    var i, n = 0, k = 0; for (i = 0; i < NP; i++) if (F[i] > HI) { n++; if (E[i] <= HI) k++; }
    return n > 200 ? k / n : 0;
  }
  // Lumière moyenne de la cible, de 0 à 255.
  function glow(v) {
    var x, y, r = 165, n = 0, t = 0;
    for (y = -r; y <= r; y += 5) for (x = -r; x <= r; x += 5) if (x * x + y * y < r * r) { var i = 3 * (Math.floor((y + HALF) * PX) * S + Math.floor((x + HALF) * PX)), q = v[i] + v[i + 1] + v[i + 2]; if (q) { t += q; n += 3; } }
    return n ? t / n : 0;
  }
  Tracker.prototype.analyse = function (v, g, now) {
    this.at = now;
    // Éclairage éteint : les fléchettes ne se voient plus et la cible passerait pour vide. On attend la lumière, sauf si le joueur touche « Relancer ».
    var lum = glow(v);
    if (!this.want && lum < (this.vide ? 0.4 * this.lum : 40)) { if (!this.dark) this.note('noir', Math.round(lum)); this.dark = true; this.odd = 0; if (this.last) this.shot = this.last; this.emit('noir'); return; }   // l'image sombre n'est pas gardée pour les essais
    if (this.dark) { this.dark = false; this.emit('clair'); }
    if (this.want || !this.vide) this.lum = lum;
    if (!this.vide) {
      if (this.o.old && !this.want && this.left(v, g, this.o.old)) { this.emit('reste'); return; }
      this.want = false; this.empty(v, g); this.emit('vide', { first: true }); return;
    }
    if (this.want) {
      this.want = false;
      if (!(now - this.asked < 15000) && this.left(v, g, this.vide)) { this.asked = now; this.note('reste'); this.emit('reste'); return; }   // deuxième appui : on fait confiance au joueur
      this.asked = 0; this.note('relance'); this.empty(v, g); this.emit('vide', { forced: true }); return;
    }
    v = this.realign(v, g);
    var D = quiet(diffMap(v, this.ref)), s = strong(D);
    if (D.ring) this.note('anneau');
    if (this.phase === 'retrait' && this.over(v, g, now)) return;
    if (s.big < 45) { if (!s.n) this.odd = 0; if (this.phase === 'jeu' && !this.count && !s.n) this.vide = this.ref = v; return; }
    var E = this.ref === this.vide ? D : quiet(diffMap(v, this.vide)), e = this.ref === this.vide ? s : strong(E);
    if (e.big < 45 && this.ref !== this.vide) { this.empty(v, g); this.emit('vide'); return; }   // plus aucune fléchette
    if (s.n > 0.16 * NP) {   // trop de changements : une personne, ou la caméra a été déplacée
      if (!this.odd) this.odd = now;
      if (now - this.odd > 6000) { this.odd = 0; if (this.count || !this.astray(g)) this.emit('perdu'); } else this.emit('gene');
      return;
    }
    this.odd = 0;
    // Fléchette enlevée ou ajoutée ? On compare la zone changée à la cible vide, avant et après.
    var swap = 0;   // part de la zone changée qui était déjà occupée par une fléchette
    if (this.count) {
      var F = quiet(diffMap(this.ref, this.vide)), a = 0, b = 0;
      s.list.forEach(function (q) { q.px.forEach(function (p) { if (E[p] > HI) a++; if (F[p] > HI) b++; }); });
      swap = b / Math.max(1, a);
      if (b > 1.5 * a || back(F, E) > 0.6) { if (this.phase !== 'retrait') { this.full = this.ref; this.fullMap = F; this.trace = 0; } this.ref = v; if (this.phase !== 'retrait') { this.phase = 'retrait'; this.emit('retrait'); } this.late(v, E); return; }
    }
    if (this.phase === 'retrait') { this.ref = v; this.late(v, E); return; }
    if (this.busy === null && this.count) { var f = diffMap(this.ref, this.vide); this.busy = f.map(function (q) { return q > HI ? 1 : 0; }); }
    var d = findDart(v, D, this.cam, this.busy, this.light);
    if (!d || d.score < 18) {
      var old = this.ref;
      if (s.big < 400) this.ref = v;   // petite tache : reflet ou ombre, on l'intègre
      if (d && s.big >= 100 && this.asking !== old) { this.asking = this.ref; this.doubt(d, v, old); }
      return;
    }
    // La dernière fléchette vibrait encore quand elle a été lue : elle a quitté sa première place pour une autre toute proche, ce n'est pas un nouveau lancer.
    var last = this.known[this.known.length - 1];
    if (last && swap > 0.65 && away(last, d) < 10 && Math.abs((d.x - last.x) * d.ay - (d.y - last.y) * d.ax) < 4) { this.ref = v; this.busy = null; this.note('vibre'); return; }
    if (d.elbow) this.light = d.elbow;
    var before = this.ref;
    this.ref = v;
    var found = [d];
    // Deux fléchettes lancées coup sur coup : on efface la première de la carte et on cherche la seconde.
    erase(D, d);
    if (strong(D).big > 220) {
      var d2 = findDart(v, D, this.cam, this.busy, this.light);
      // Vues d'une même caméra, deux fléchettes sont presque parallèles : un second trait de travers est une ombre ou une ailette.
      if (d2 && d2.score > 50 && d2.score > 0.45 * d.score && d2.len > 45 && Math.abs(d2.cs) > 0.85 && Math.abs(d2.ax * d.ay - d2.ay * d.ax) < 0.3) found.push(d2);
    }
    this.busy = null;
    var me = this, job = {}, end = function (L) {
      if (me.hold !== job) return;   // suivi relancé entre-temps
      me.hold = null;
      var alone = found.length === 1;
      if (L) found = judge(found, L, me.known);
      found.forEach(function (q) { me.add(q, alone); });
    };
    this.hold = job;
    if (!this.o.ask || !this.o.ask(v, before, end)) end(null);   // sans modèle : lecture habituelle, aussitôt
  };
  // Trace trop faible pour la règle, par exemple une fléchette plantée dans l'anneau, au ras de l'image : on ne l'annonce que si le modèle en est sûr.
  Tracker.prototype.doubt = function (d, v, before) {
    var me = this, job = {};
    if (!this.o.ask) return;
    this.hold = job;
    if (!this.o.ask(v, before, function (L) {
      if (me.hold !== job) return;
      me.hold = null;
      var b = L && L[0];
      if (!b || b.p < MODEL_DOUBT || away(b, d) > MODEL_FAR || me.known.some(function (q) { return away(q, b) < 6; })) return;
      d.rule = { x: d.x, y: d.y }; merge(d, b); d.x = b.x; d.y = b.y; me.ref = v; me.busy = null; me.add(d, false);
    })) this.hold = null;
  };
  // Avis du modèle (voir modele.js) : L = endroits probables de la pointe { x, y, p }, du plus sûr au moins sûr.
  function away(a, b) { return Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2)); }
  function merge(d, b) {
    var gap = away(b, d), same = scoreAt(b.x, b.y).l === scoreAt(d.x, d.y).l;
    d.both = { regle: [+d.x.toFixed(1), +d.y.toFixed(1)], modele: [+b.x.toFixed(1), +b.y.toFixed(1), +b.p.toFixed(2)] };   // gardé avec les essais, pour comparer les deux lectures
    if (b.p >= MODEL_SURE || gap > MODEL_FAR) {
      if (!same) d.alt = [d.x, d.y];
      d.x = b.x; d.y = b.y; d.raw = null;
    } else if (!same && gap > 3) d.alt = [b.x, b.y];
  }
  // Fléchettes à garder. Une lecture que le modèle ne retrouve nulle part est une ombre, une main ou un reflet : on ne l'annonce pas.
  function judge(found, L, known) {
    var keep = [];
    found.forEach(function (d) {
      var near = L.filter(function (b) { return away(b, d) <= MODEL_FAR && b.p >= MODEL_HINT; })[0], b = near;
      if (found.length === 1 && L[0] && L[0].p >= (near ? MODEL_SURE : MODEL_SEEN)) b = L[0];
      if (!b || keep.some(function (q) { return q.seen === b; })) return;
      var at = { x: d.x, y: d.y };
      if (known.some(function (q) { return q.rule && away(q.rule, at) < 1 && d.ax * q.ax + d.ay * q.ay > 0.995; })) return;   // la même fléchette, qui a seulement bougé
      merge(d, b); d.rule = at; d.seen = b; keep.push(d);
    });
    if (!keep.length && found.length > 1 && L[0] && L[0].p >= MODEL_SURE) { merge(found[0], L[0]); keep.push(found[0]); }
    return keep;
  }
  var MODEL_SURE = 0.6, MODEL_SEEN = 0.45, MODEL_HINT = 0.2, MODEL_FAR = 25, MODEL_DOUBT = 0.5;   // confiances de 0 à 1 ; distance en mm
  Tracker.prototype.add = function (q, clear) {
    var sc = scoreAt(q.x, q.y);
    this.count++; this.known.push(q); this.note('lu', Math.round(q.x), Math.round(q.y));
    q.n = sc.n; q.m = sc.m; q.v = sc.v; q.l = sc.l;
    if (q.alt && scoreAt(q.alt[0], q.alt[1]).l === q.l) q.alt = null;
    q.sure = clear && !q.alt && wireDistance(q.x, q.y) > 1.8 && q.len > 38 && Math.abs(q.cs) > 0.8;
    this.emit('dart', q);
  };
  function erase(D, d) {   // efface de la carte la bande occupée par une fléchette
    for (var i = 0; i < NP; i++) {
      var x = (i % S + 0.5) / PX - HALF - d.x, y = (((i / S) | 0) + 0.5) / PX - HALF - d.y, t = x * d.ax + y * d.ay, o = Math.abs(y * d.ax - x * d.ay);
      if (t > -12 && t < d.len + 30 && o < (t > 0.5 * d.len ? 26 : 6)) D[i] = 0;
    }
  }
  // Pendant le retrait : une fléchette restée plantée et jamais lue était cachée par une autre. E : différence avec la cible vide.
  Tracker.prototype.late = function (v, E) {
    if (this.count >= 3) return;
    var d = findDart(v, E, this.cam, null);
    if (!d || d.score < 30 || d.len < 45 || Math.abs(d.cs) < 0.85 || this.gone(d)) return;
    var same = this.known.some(function (q) {   // déjà lue : même pointe, ou même axe
      var x = d.x - q.x, y = d.y - q.y;
      return Math.sqrt(x * x + y * y) < 5 || (Math.abs(y * q.ax - x * q.ay) < 4 && d.ax * q.ax + d.ay * q.ay > 0.97);
    });
    if (same) return;
    d.late = true; this.add(d, true);
  };
  // ---------- Plusieurs caméras autour de la même cible ----------
  // Couronne des chiffres, déroulée : 13 cercles de 720 points
  function ring(v) {
    var o = [], a, q;
    for (q = 173; q <= 197; q += 2) {
      var L = new Float32Array(720), m = 0, d = 0;
      for (a = 0; a < 720; a++) {
        var t = a * Math.PI / 360, i = 3 * (Math.round((HALF - q * Math.cos(t)) * PX - 0.5) * S + Math.round((HALF + q * Math.sin(t)) * PX - 0.5));
        L[a] = v[i] + 2 * v[i + 1] + v[i + 2]; m += L[a] / 720;
      }
      for (a = 0; a < 720; a++) { L[a] -= m; d += L[a] * L[a]; }
      d = Math.sqrt(d) || 1; for (a = 0; a < 720; a++) L[a] /= d;
      o.push(L);
    }
    return o;
  }
  // Résumé de cette couronne (7 cercles, un octet par point), pour caler la caméra d'un autre téléphone sans lui envoyer d'image
  function digest(v) {
    var o = '';
    ring(v).forEach(function (L, n) { if (n % 2) return; for (var a = 0; a < 720; a++) o += String.fromCharCode(Math.max(0, Math.min(255, Math.round(128 + 800 * L[a])))); });
    return btoa(o);
  }
  function undigest(t) {
    var b = atob(t), R = [], n, a, L; if (b.length !== 5040) return null;
    for (n = 0; n < 7; n++) { L = new Float32Array(720); for (a = 0; a < 720; a++) L[a] = (b.charCodeAt(n * 720 + a) - 128) / 800; R.push(L); }
    return { rings: R };
  }
  // De combien tourner le calibrage B pour que ses chiffres se superposent à ceux de A ? va, vb : vues redressées.
  // Renvoie { turn : nombre de cases, sure } ; les anneaux rouges et verts n'autorisent que les nombres pairs.
  function align(va, vb) {   // va peut aussi être un résumé reçu d'un autre téléphone (voir digest)
    var A = va.rings || ring(va), B = ring(vb), res = [];
    if (va.rings) B = B.filter(function (L, n) { return n % 2 === 0; });
    for (var k = 0; k < 20; k += 2) {
      var best = -1;
      for (var e = -4; e <= 4; e++) {   // petit jeu : les chiffres en fil de fer sont un peu en avant de la cible
        var c = 0;
        A.forEach(function (L, n) { for (var a = 0; a < 720; a++) c += L[a] * B[n][(a + 36 * k + e + 720) % 720]; });
        best = Math.max(best, c / A.length);
      }
      res.push([k, best]);
    }
    res.sort(function (x, y) { return y[1] - x[1]; });
    return { turn: res[0][0], score: res[0][1], sure: res[0][1] > 0.15 && res[0][1] > 1.4 * res[1][1] };
  }
  function turned(H, k) { var a = k * SEG, c = Math.cos(a), s = Math.sin(a); return norm(mul(H, [c, -s, 0, s, c, 0, 0, 0, 1])); }

  // Réunit les lectures d'une même fléchette. Chaque caméra voit la fléchette comme une droite tracée sur la cible, qui passe par la pointe :
  // l'endroit où ces droites se croisent est donc la pointe, même si une ombre allonge la fléchette dans une des images.
  function meet(L) {
    var solve = function (Q) {
      var a = 0, b = 0, c = 0, u = 0, v = 0;
      Q.forEach(function (d) {
        var w = d.wa, z = d.wp, xx = w * d.ax * d.ax + z * d.ay * d.ay, xy = (w - z) * d.ax * d.ay, yy = w * d.ay * d.ay + z * d.ax * d.ax;
        a += xx; b += xy; c += yy; u += xx * d.x + xy * d.y; v += xy * d.x + yy * d.y;
      });
      var e = a * c - b * b; return { x: (c * u - b * v) / e, y: (a * v - b * u) / e };
    };
    var cost = function (p, d) { var x = p.x - d.x, y = p.y - d.y, l = x * d.ax + y * d.ay, o = y * d.ax - x * d.ay; return Math.min(9, l * l * d.wa) + Math.min(9, o * o * d.wp); };
    var Q = L.map(function (d) { return { x: d.x, y: d.y, ax: d.ax, ay: d.ay, wp: 1 / 1.7, wa: d.sure ? 1 / 12 : 1 / 60 }; }), best = null;
    var test = function (set) { var p = solve(set), k = 0; Q.forEach(function (d) { k += cost(p, d); }); if (!best || k < best.cost) best = { x: p.x, y: p.y, cost: k }; };
    test(Q);
    if (Q.length > 2) for (var i = 0; i < Q.length; i++) for (var j = 0; j < i; j++) test([Q[i], Q[j]]);
    else if (Q.length === 2) Q.forEach(function (d) { test([d]); });
    best.off = Q.map(function (d) { var x = best.x - d.x, y = best.y - d.y; return Math.abs(y * d.ax - x * d.ay); });   // écart de chaque droite
    best.far = Q.filter(function (d) { var l = (best.x - d.x) * d.ax + (best.y - d.y) * d.ay; return l * l * d.wa > 6; }).length;   // caméras dont la pointe était ailleurs sur la droite
    return best;
  }
  // n : nombre de caméras ; onEvent : mêmes événements qu'un Tracker. add(caméra, type, données, heure) puis tick(heure) régulièrement.
  function Fusion(n, onEvent) { this.n = n; this.emit = onEvent; this.eye = []; for (var i = 0; i < n; i++) this.eye.push({ ok: true, fresh: false, empty: false, count: 0 }); this.groups = []; this.phase = 'init'; this.count = 0; this.clearAt = 0; this.wait = Fusion.WAIT; }
  Fusion.WAIT = 1300;
  Fusion.prototype.live = function () { return this.eye.filter(function (e) { return e.ok; }).length; };
  // Une caméra annonce qu'elle a vu une fléchette et que le modèle la relit : on l'attend, sinon son avis tardif compterait une deuxième fléchette.
  Fusion.HOLD = 3200;
  Fusion.prototype.reading = function (i, on, now) { if (this.eye[i]) this.eye[i].hold = on ? now : 0; };
  function held(e, now) { return e.ok && !!e.hold && now - e.hold < Fusion.HOLD; }
  Fusion.prototype.add = function (i, t, d, now) {
    var e = this.eye[i], me = this;
    if (t !== 'gene' && t !== 'reste' && t !== 'noir' && t !== 'clair') e.hold = 0;
    if (t === 'perdu') { e.ok = false; this.emit('perdu', { eye: i, left: this.live() }); return; }
    if (t === 'gene' || t === 'reste' || t === 'noir' || t === 'clair') { this.emit(t, { eye: i }); return; }
    e.ok = true;
    if (t === 'vide') {
      e.fresh = e.empty = true; e.count = 0;
      if (d.forced && !this.groups.length && this.phase !== 'init') { this.emit('vide', { forced: true }); return; }
      if (d.first && this.phase !== 'init') return;
      if (this.phase === 'init') { if (this.eye.every(function (q) { return q.empty || !q.ok; })) { this.phase = 'jeu'; this.emit('vide', { first: true }); } }
      else if (this.groups.length && !this.clearAt) this.clearAt = now;
      this.tick(now); return;
    }
    e.empty = false;
    if (t === 'retrait') { if (this.phase === 'jeu' && this.groups.length) { this.phase = 'retrait'; this.emit('retrait', {}); } return; }
    if (t !== 'dart' || !e.fresh) return;   // cette caméra en est encore à la volée précédente
    e.count++;
    var best = null;
    this.groups.forEach(function (g) {
      if (g.done || g.L.some(function (q) { return q.eye === i; })) return;   // done : déjà rangée comme autre lecture d'une fléchette comptée
      var m = meet(g.L.concat([d])), k = m.cost / (g.L.length + 1);
      if (m.off.every(function (o) { return o < 5; }) && Math.sqrt(Math.pow(m.x - d.x, 2) + Math.pow(m.y - d.y, 2)) < 45 && (!best || k < best.k)) best = { g: g, k: k };
    });
    d.eye = i;
    if (best) best.g.L.push(d); else { if (this.clearAt || (d.late && this.groups.length >= 3)) return; best = { g: { L: [d], t: now, late: d.late } }; this.groups.push(best.g); }
    this.show(best.g, now); this.tick(now);
  };
  Fusion.prototype.show = function (g, now) {
    var need = Math.min(2, this.live()), n = g.L.length;
    if (!g.out && n < this.live() && now - g.t < (n >= need ? 350 : this.wait)) return;
    if (!g.out && n < need && this.eye.some(function (e, i) { return held(e, now) && !g.L.some(function (q) { return q.eye === i; }); })) return;
    if (!g.out && n === 1 && this.live() === 2) {   // deux caméras, une seule fléchette, deux endroits différents : on garde la lecture la plus nette, à vérifier
      var o = this.groups.filter(function (q) { return q !== g && !q.out && !q.dead && q.L.length === 1 && q.L[0].eye !== g.L[0].eye && !q.late && !g.late; })[0];
      if (o) {
        // Une lecture posée sur une fléchette déjà comptée est sans doute cette fléchette relue : l'autre passe devant.
        var L = this.groups, again = function (q) { return L.some(function (k) { return k.out && Math.pow(k.out.x - q.L[0].x, 2) + Math.pow(k.out.y - q.L[0].y, 2) < 64; }); }, ag = again(g), ao = again(o);
        g.clash = o.clash = true; if (ag !== ao ? ag : o.L[0].sure && !g.L[0].sure) { var z = g; g = o; o = z; } o.dead = o.done = true; g.other = [o.L[0].x, o.L[0].y]; }
    }
    if (!g.out && n < 2 && this.live() > 2) { g.dead = true; return; }   // vue par une seule caméra sur trois : une ombre ou un reflet
    var m = n > 1 ? meet(g.L) : g.L[0];
    g.weak = n < this.live() && (n < 2 || m.far > 0);
    if (!g.out && this.count >= 3) {   // déjà trois : une lecture bien partagée remplace la plus fragile
      var w = g.weak ? null : this.groups.filter(function (q) { return q.out && q.weak && !q.out.fixed; })[0];
      if (!w) return;
      g.out = w.out; w.out = null; w.dead = true;
    }
    // Deux caméras qui lisent la même case ont raison ensemble : le point moyen ne doit pas passer de l'autre côté d'un fil.
    var same = n > 1 ? g.L.map(function (q) { return scoreAt(q.x, q.y).l; }) : [], gap = function (q) { return Math.pow(q.x - m.x, 2) + Math.pow(q.y - m.y, 2); };
    var nb = g.L.map(function (q) { return scoreAt(q.x, q.y).n; });   // même numéro, l'une dans le triple et l'autre à côté : le point moyen reste au moins dans ce numéro
    if (n === 2 && (same[0] === same[1] ? scoreAt(m.x, m.y).l !== same[0] : nb[0] && nb[0] === nb[1] && scoreAt(m.x, m.y).n !== nb[0])) { var c = gap(g.L[0]) < gap(g.L[1]) ? g.L[0] : g.L[1]; if (gap(c) < 100) m = { x: c.x, y: c.y, off: m.off, far: m.far, moved: true }; }
    var s = scoreAt(m.x, m.y), agree = n > 1 && m.off.filter(function (o) { return o < 2.5; }).length > 1 && m.far < n - 1;
    var d = g.out || {}, was = d.l;
    d.x = m.x; d.y = m.y; d.n = s.n; d.m = s.m; d.v = s.v; d.l = s.l; d.cams = n; d.late = !!g.late;
    d.sure = agree && !m.moved && wireDistance(m.x, m.y) > 1.2 && (n !== 2 || same[0] === s.l || same[1] === s.l); d.alt = null; d.raw = null; d.alts = null;
    if (n === 1) { d.alt = g.other || g.L[0].alt || null; d.raw = g.L[0].raw || null; if (this.live() === 1) d.sure = !!g.L[0].sure; }   // seule caméra encore en service : son propre avis compte
    d.yeux = g.L.map(function (q) { return [q.eye, +q.x.toFixed(1), +q.y.toFixed(1)].concat(q.both ? [q.both] : []); });   // lecture de chaque caméra, gardée avec les essais
    if (n > 1) this.clash = 0;
    else if (g.clash && !g.told) { g.told = true; this.clash = (this.clash || 0) + 1; if (this.clash === 2) this.emit('desaccord', {}); }
    if (!g.out) { g.out = d; this.count++; this.emit('dart', d); } else if (!d.fixed && was !== d.l) this.emit('precise', d);
  };
  Fusion.prototype.tick = function (now) {
    var me = this;
    this.groups.forEach(function (g) { if (!g.out && !g.dead) me.show(g, now); });
    if (!this.clearAt) return;
    var busy = this.eye.filter(function (e) { return held(e, now) || (e.ok && e.count && !e.empty); }).length;
    if (busy && now - this.clearAt < 2500) return;
    if (busy > this.live() / 2) { this.clearAt = 0; return; }   // la plupart voient encore des fléchettes : une caméra s'est trompée
    this.clearAt = 0; this.groups = []; this.count = 0; this.phase = 'jeu';
    this.eye.forEach(function (e) { e.fresh = !e.count || e.empty; });
    this.emit('vide', {});
  };

  // Cible trouvée pour de bon. Une cible coupée par le bord de l'image a moins de points, mais ils tombent juste.
  function sure(b) { return !!b && ((b.quality > 0.75 && b.resid <= 1.6) || (b.quality > 0.6 && b.resid <= 0.8)); }
  // Nouveau calage : le 20 est remis du côté où il était dans l'image avec l'ancien, même si la cible s'y trouve ailleurs.
  function keepTop(H, old) {
    var dir = function (M) { var o = apply(M, 0, 0), t = apply(M, 0, -100); return Math.atan2(t[1] - o[1], t[0] - o[0]); }, a = dir(old), best = H, gap = 9, k;
    for (k = 0; k < 10; k++) { var T = turned(H, 2 * k), d = dir(T) - a; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); if (d < gap) { gap = d; best = T; } }
    return best;
  }

  // Conseils de placement tirés du calibrage. angle : 0° = pile en face de la cible.
  function placement(H, w, h, zoom) {
    var c = cameraPose(H, w, h, zoom), a = apply(H, -170, 0), b = apply(H, 170, 0), t = apply(H, 0, -170), u = apply(H, 0, 170);
    return { angle: Math.atan2(Math.sqrt(c.x * c.x + c.y * c.y), c.dist) * 180 / Math.PI, dist: Math.sqrt(c.x * c.x + c.y * c.y + c.dist * c.dist),
      size: Math.min(Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2)), Math.sqrt(Math.pow(t[0] - u[0], 2) + Math.pow(t[1] - u[1], 2))) };
  }

  var V = { ORDER: ORDER, R: R, SEG: SEG, scoreAt: scoreAt, wireDistance: wireDistance, neighbours: neighbours, apply: apply, inv: inv, mul: mul, norm: norm, fromPoints: fromPoints, findBoard: findBoard, refine: refine,
    S: S, PX: PX, HALF: HALF, warp: warp, fit: fit, quiet: quiet, cameraPose: cameraPose, tailShift: tailShift, diffMap: diffMap, blobs: blobs, findDart: findDart, Tracker: Tracker, Fusion: Fusion, meet: meet, align: align, digest: digest, undigest: undigest, glow: glow, turned: turned, sure: sure, keepTop: keepTop, placement: placement };
  root.PDCVision = V;
  if (typeof module !== 'undefined' && module.exports) module.exports = V;
})(typeof window !== 'undefined' ? window : globalThis);
