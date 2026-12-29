/* NOTIFICATIONS DES SALONS — script Google Apps Script, à installer une fois (voir INSTALLATION.txt).
   Il réveille les téléphones abonnés quand un message arrive ou quand un joueur veut jouer, même si l'application est fermée.
   - Il n'envoie aucun texte : le téléphone réveillé va lire lui-même le salon. Il vérifie dans la base que la nouveauté existe avant d'envoyer.
   - Sa clé secrète est créée par lui-même au premier appel et reste dans ce script. Aucune carte bancaire, aucun service payant. */
var BASE = 'https://pornic-darts-competition-default-rtdb.europe-west1.firebasedatabase.app';
var COMMUN = 'pornic-r47p-85d5-v3kh';
var CONTACT = 'https://github.com/brunoleboulch-boop/Flechettes-PDC';
var MAX_ABONNES = 500, OUBLI = 60 * 24 * 3600000;

function doGet() { return rep_({ ok: true, cle: b64_(clePublique_()) }); }
function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents), r;
    if (!d || !/^[A-Z0-9]{16}$/.test(d.id)) r = { ok: false };
    else if (d.a === 'abonner') r = abonner_(d);
    else if (d.a === 'couper') r = couper_(d);
    else if (d.a === 'signal') r = signal_(d);
    else r = { ok: false };
    return rep_(r);
  } catch (err) { return rep_({ ok: false, erreur: String(err && err.message || err).slice(0, 200) }); }
}
function rep_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function salonOk_(k) { return k === COMMUN || /^prive-[a-z0-9]{20}$/.test(k); }
// Uniquement les vrais services de notification des navigateurs : le script ne peut pas servir à appeler une autre adresse.
function adresseOk_(u) { return typeof u === 'string' && u.length < 700 && /^https:\/\/(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\/[\x21-\x7e]+$/.test(u); }

// ---------- Abonnés ----------
function abonner_(d) {
  var P = PropertiesService.getScriptProperties(), k = 'a_' + d.id, r = (Array.isArray(d.salons) ? d.salons : []).filter(salonOk_).slice(0, 13);
  if (!adresseOk_(d.adresse) || !r.length) return { ok: false };
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (!P.getProperty(k)) {
      var all = P.getProperties(), ks = Object.keys(all).filter(function (q) { return q.indexOf('a_') === 0; }), t = Date.now();
      ks.forEach(function (q) { var a = JSON.parse(all[q]); if (t - a.t > OUBLI || a.u === d.adresse) { P.deleteProperty(q); } });
      if (ks.length >= MAX_ABONNES) return { ok: false, erreur: 'complet' };
    }
    P.setProperty(k, JSON.stringify({ u: d.adresse, s: r, t: Date.now() }));
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function couper_(d) {
  var P = PropertiesService.getScriptProperties(), v = P.getProperty('a_' + d.id);
  if (v && JSON.parse(v).u === d.adresse) P.deleteProperty('a_' + d.id);
  return { ok: true };
}

// ---------- Envoi ----------
function lire_(chemin, suite) {
  var r = UrlFetchApp.fetch(BASE + '/salon/' + chemin + '.json' + (suite || ''), { muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : null;
}
function signal_(d) {
  if (!salonOk_(d.salon) || ['message', 'jouer'].indexOf(d.type) < 0) return { ok: false };
  // Pas de rafale : au plus un réveil toutes les 5 minutes au salon commun, un par minute dans un salon privé, un par type.
  var C = CacheService.getScriptCache(), frein = 'f_' + d.type + '_' + d.salon;
  if (C.get(frein)) return { ok: true, envoyes: 0 };
  var t = Date.now(), vrai = false;
  if (d.type === 'message') {
    var m = lire_(d.salon + '/messages', '?orderBy=%22%24key%22&limitToLast=5') || {};
    vrai = Object.keys(m).some(function (k) { return m[k] && m[k].i === d.id && Math.abs(t - m[k].t) < 120000; });
  } else {
    var j = lire_(d.salon + '/membres/' + d.id);
    vrai = !!j && j.w === true && Math.abs(t - j.t) < 120000;
  }
  if (!vrai) return { ok: false };
  C.put(frein, '1', d.salon === COMMUN ? 300 : 60);
  var P = PropertiesService.getScriptProperties(), all = P.getProperties(), qui = [], req = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('a_') !== 0 || k === 'a_' + d.id) return;
    var a = JSON.parse(all[k]); if (a.s.indexOf(d.salon) < 0 || !adresseOk_(a.u)) return;
    qui.push(k);
    req.push({ url: a.u, method: 'post', payload: '', contentType: 'application/octet-stream', muteHttpExceptions: true, headers: { TTL: '3600', Urgency: 'high', Authorization: jeton_(a.u.match(/^https:\/\/[^\/]+/)[0]) } });
  });
  var n = 0, codes = {};
  for (var i = 0; i < req.length; i += 50) {
    UrlFetchApp.fetchAll(req.slice(i, i + 50)).forEach(function (r, q) {
      var c = r.getResponseCode(); codes[c] = (codes[c] || 0) + 1;
      if (c >= 200 && c < 300) n++;
      else if (c === 404 || c === 410) P.deleteProperty(qui[i + q]);   // téléphone désabonné
    });
  }
  return { ok: true, envoyes: n, codes: codes };
}

// ---------- Signature VAPID (ES256). Apps Script ne la propose pas : calcul sur la courbe P-256 avec BigInt. ----------
function h_(s) { return BigInt('0x' + s); }
var O = BigInt(0), I = BigInt(1), II = BigInt(2), III = BigInt(3);
var FP = h_('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'), FN = h_('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var GX = h_('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), GY = h_('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');
function mod_(a, m) { var r = a % m; return r < O ? r + m : r; }
function inv_(a, m) { var r0 = m, r1 = mod_(a, m), t0 = O, t1 = I; while (r1 > O) { var q = r0 / r1, x = r0 - q * r1; r0 = r1; r1 = x; x = t0 - q * t1; t0 = t1; t1 = x; } return mod_(t0, m); }
function dbl_(p) {
  if (!p) return p;
  var d = mod_(p[2] * p[2], FP), g = mod_(p[1] * p[1], FP), b = mod_(p[0] * g, FP), a = mod_(III * (p[0] - d) * (p[0] + d), FP), F = BigInt(4), E = BigInt(8);
  var x = mod_(a * a - E * b, FP), z = mod_((p[1] + p[2]) * (p[1] + p[2]) - g - d, FP);
  return [x, mod_(a * (F * b - x) - E * g * g, FP), z];
}
function add_(p, q) {
  if (!p) return q; if (!q) return p;
  var a = mod_(p[2] * p[2], FP), b = mod_(q[2] * q[2], FP), u = mod_(p[0] * b, FP), v = mod_(q[0] * a, FP), s = mod_(p[1] * q[2] * b, FP), t = mod_(q[1] * p[2] * a, FP);
  if (u === v) return s === t ? dbl_(p) : null;
  var h = mod_(v - u, FP), r = mod_(t - s, FP), hh = mod_(h * h, FP), hc = mod_(h * hh, FP), w = mod_(u * hh, FP), x = mod_(r * r - hc - II * w, FP);
  return [x, mod_(r * (w - x) - s * hc, FP), mod_(h * p[2] * q[2], FP)];
}
function mul_(k) {
  var r = null, g = [GX, GY, I], s = k.toString(2);
  for (var i = 0; i < s.length; i++) { r = dbl_(r); if (s.charAt(i) === '1') r = add_(r, g); }
  var z = inv_(r[2], FP), zz = mod_(z * z, FP);
  return [mod_(r[0] * zz, FP), mod_(r[1] * zz * z, FP)];
}
function hex_(n) { return ('0'.repeat(64) + n.toString(16)).slice(-64); }
function oct_(h) { var a = []; for (var i = 0; i < h.length; i += 2) { var v = parseInt(h.substr(i, 2), 16); a.push(v > 127 ? v - 256 : v); } return a; }
function nb_(a) { return h_(a.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('')); }
function sha_(a) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, a); }
function b64_(a) { return Utilities.base64EncodeWebSafe(a).replace(/=+$/, ''); }
function txt_(s) { return Utilities.newBlob(s).getBytes(); }
function cle_() {
  var P = PropertiesService.getScriptProperties(), k = P.getProperty('cle_secrete');
  if (k) return h_(k);
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    k = P.getProperty('cle_secrete');
    if (!k) { var s = ''; for (var i = 0; i < 8; i++) s += Utilities.getUuid(); k = hex_(mod_(nb_(sha_(txt_(s))), FN - I) + I); P.setProperty('cle_secrete', k); }
  } finally { lock.releaseLock(); }
  return h_(k);
}
function clePublique_() {
  var P = PropertiesService.getScriptProperties(), v = P.getProperty('cle_publique');
  if (!v) { var q = mul_(cle_()); v = '04' + hex_(q[0]) + hex_(q[1]); P.setProperty('cle_publique', v); }
  return oct_(v);
}
function signer_(texte) {
  var d = cle_(), e = sha_(txt_(texte)), z = mod_(nb_(e), FN), n = 0;
  for (;;) {
    var k = mod_(nb_(Utilities.computeHmacSha256Signature(e.concat([n++]), oct_(hex_(d)))), FN); if (k === O) continue;   // nombre différent pour chaque texte, calculé avec la clé secrète
    var r = mod_(mul_(k)[0], FN); if (r === O) continue;
    var s = mod_(inv_(k, FN) * (z + r * d), FN); if (s === O) continue;
    return oct_(hex_(r) + hex_(s));
  }
}
function jeton_(origine) {
  var C = CacheService.getScriptCache(), k = 'j_' + origine, v = C.get(k); if (v) return v;
  var a = b64_(txt_(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64_(txt_(JSON.stringify({ aud: origine, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT })));
  v = 'vapid t=' + a + '.' + b64_(signer_(a)) + ', k=' + b64_(clePublique_());
  C.put(k, v, 21600); return v;
}
