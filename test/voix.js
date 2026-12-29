/* COPIE DE TEST — annonces dites par « Julie », une voix créée par ordinateur (Supertonic 3, voix F2, licence OpenRAIL-M).
   Toutes les annonces sont dans un seul fichier, voix/julie-1.bin : 4 octets (longueur de l'index), index JSON { nom: [début, longueur] }, puis les MP3 à la suite.
   sw.js le garde sur le téléphone d'une version à l'autre : un fichier modifié doit porter un nouveau nom, ci-dessous.
   Ce que le fichier ne contient pas (prénoms, autre phrase) est dit par la voix du téléphone, comme avant. */
(function () {
  var FILE = 'voix/julie-1.bin', KEY = 'pdc_annonceur', ctx = null, pack = null, index = null, loading = false, seq = 0, playing = [];

  function on() { try { return localStorage.getItem(KEY) !== 'tel'; } catch (e) { return true; } }
  function setOn(v) { try { if (v) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'tel'); } catch (e) {} if (v) load(); else stop(); }

  function load() {
    if (index || loading || !window.fetch) return;
    loading = true;
    fetch(FILE).then(function (r) { 
      if (!r.ok) throw new Error(r.status);
      // première visite : sw.js ne voit pas encore passer les fichiers, on range donc celui-ci nous-mêmes
      if (window.caches && !(navigator.serviceWorker && navigator.serviceWorker.controller)) { var k = r.clone(); caches.open('pdc-modele-test-1').then(function (c) { return c.put(FILE, k); }).catch(function () {}); }
      return r.arrayBuffer();
    }).then(function (b) {
      var n = new DataView(b).getUint32(0, true);
      index = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
      pack = b.slice(4 + n); loading = false;
    }).catch(function () { loading = false; });
  }
  function audio() {
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = ctx || new AC();
    if (ctx.state !== 'running') { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
    return ctx;
  }

  // Texte d'une annonce : { c: extraits à enchaîner, rest: ce que le téléphone doit dire ensuite }, ou null si Julie ne sait pas le dire.
  function parse(t) {
    var m;
    if (/^cent quatre-vingts !$/i.test(t)) return { c: ['n180'], rest: '' };
    if (/^bust$/i.test(t)) return { c: ['bust'], rest: '' };
    if (/^son activé$/i.test(t)) return { c: ['son'], rest: '' };
    if ((m = /^(\d+)(?:\. Il reste (\d+))?$/.exec(t))) return { c: ['n' + m[1]].concat(m[2] ? ['r' + m[2]] : []), rest: '' };
    if ((m = /^Jeu(, set et match)?\.\s*([\s\S]*)$/.exec(t))) return { c: [m[1] ? 'match' : 'jeu'], rest: m[2] };
    return null;
  }
  function clip(k) {
    var i = index[k];
    return new Promise(function (ok, no) { var p = ctx.decodeAudioData(pack.slice(i[0], i[0] + i[1]), ok, no); if (p && p.catch) p.catch(no); });
  }
  function stop() { seq++; playing.forEach(function (s) { s.onended = null; try { s.stop(); } catch (e) {} }); playing = []; }

  // Renvoie false si le téléphone doit tout dire. Sinon, phone(texte) est appelé pour la fin (un prénom), ou pour tout si le son ne part pas.
  function say(text, phone) {
    stop();
    if (!on()) return false;
    var a = parse(String(text));
    if (!index) { load(); return false; }
    if (!a || !a.c.every(function (k) { return index[k]; })) return false;
    try { if (!audio()) return false; } catch (e) { return false; }
    var me = seq, begun = false;
    function giveUp() { if (me !== seq || begun) return; stop(); phone(text); }
    var late = setTimeout(giveUp, 1200);   // son bloqué par le téléphone : ne pas laisser l'annonce muette
    Promise.all([ctx.state === 'running' ? 0 : ctx.resume()].concat(a.c.map(clip))).then(function (r) {
      if (me !== seq) return;
      begun = true; clearTimeout(late);
      var at = ctx.currentTime + 0.02;
      r.slice(1).forEach(function (b, i, all) {
        var s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(at); at += b.duration + 0.12; playing.push(s);
        if (i === all.length - 1) s.onended = function () { if (me !== seq) return; playing = []; if (a.rest) phone(a.rest); };
      });
    }).catch(giveUp);
    return true;
  }

  // Le téléphone n'autorise le son qu'après un premier toucher : on l'ouvre à ce moment-là, pour les annonces de la caméra.
  function first() { document.removeEventListener('pointerup', first, true); if (on()) { try { audio(); } catch (e) {} } }
  document.addEventListener('pointerup', first, true);
  window.addEventListener('load', function () { if (on()) setTimeout(load, 1500); });

  window.PDCVoix = { say: say, stop: stop, on: on, setOn: setOn, busy: function () { return playing.length > 0; }, parse: parse, ready: function () { return !!index; } };
})();
