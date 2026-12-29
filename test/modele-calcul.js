/* LECTURE ASSISTÉE (copie de test) — calcul du modèle entraîné, dans un fil séparé pour ne pas figer l'écran.
   Reçoit la cible redressée après et avant le lancer (600 x 600, RVB), rend les endroits les plus probables de la pointe. */
'use strict';
importScripts('modele/ort.wasm.min.js');
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('modele/', self.location.href).href;
var N = 512, S = 600, ready = null;
// Réduction 600 -> 512 entre pixels voisins : garde les pointes fines plus nettes qu'une moyenne
var AX = (function () {
  var k = S / N, L = [];
  for (var i = 0; i < N; i++) { var u = Math.max(0, (i + 0.5) * k - 0.5), p = Math.min(S - 2, Math.floor(u)); L.push([[p, 1 - (u - p)], [p + 1, u - p]]); }
  return L;
})();
function shrink(src, out, at) {
  var T = new Float32Array(N * S * 3), x, y, c, j, w;
  for (y = 0; y < S; y++) for (x = 0; x < N; x++) { w = AX[x]; for (c = 0; c < 3; c++) { var s = 0; for (j = 0; j < w.length; j++) s += src[3 * (y * S + w[j][0]) + c] * w[j][1]; T[3 * (y * N + x) + c] = s; } }
  for (y = 0; y < N; y++) { w = AX[y]; for (x = 0; x < N; x++) for (c = 0; c < 3; c++) { var q = 0; for (j = 0; j < w.length; j++) q += T[3 * (w[j][0] * N + x) + c] * w[j][1]; out[6 * (y * N + x) + at + c] = Math.round(q); } }
}
// Sommets de la carte : { x, y } en mm depuis le centre de la cible, p = confiance de 0 à 1
function peaks(D, n) {
  var L = [], q = n * n, i, a, b, mm = 400 / N;
  for (i = 0; i < q; i++) {
    var v = D[i]; if (v < 0.05) continue;
    var x = i % n, y = (i / n) | 0, top = true;
    for (b = Math.max(0, y - 2); top && b <= Math.min(n - 1, y + 2); b++) for (a = Math.max(0, x - 2); a <= Math.min(n - 1, x + 2); a++) if (D[b * n + a] > v) { top = false; break; }
    if (top) L.push({ x: (x + 0.5 + D[q + i]) * 4 * mm - 200, y: (y + 0.5 + D[2 * q + i]) * 4 * mm - 200, p: v });
  }
  return L.sort(function (u, w) { return w.p - u.p; }).slice(0, 6);
}
onmessage = function (e) {
  var m = e.data;
  if (m.model) { ready = ort.InferenceSession.create(m.model); ready.then(function () { postMessage({ ok: true }); }, function (er) { postMessage({ ko: String(er && er.message || er) }); }); return; }
  var X = new Uint8Array(N * N * 6);
  ready.then(function (s) {
    shrink(m.after, X, 0); shrink(m.before, X, 3);
    return s.run({ x: new ort.Tensor('uint8', X, [1, N, N, 6]) });
  }).then(function (r) { postMessage({ id: m.id, L: peaks(r.y.data, r.y.dims[3]) }); }, function () { postMessage({ id: m.id, L: null }); });
};
