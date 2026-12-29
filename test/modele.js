/* LECTURE ASSISTÉE (copie de test) : un modèle entraîné donne son avis sur la pointe de chaque nouvelle fléchette.
   Tout est calculé sur l'appareil. Si le modèle est coupé, absent ou trop lent, la lecture habituelle (vision.js) continue seule.
   Modèle : fléchettes simulées et photos de DeepDarts, W. McNally et al., 2021, licence CC BY 4.0 (détails : modele/LISEZ-MOI.txt). */
(function () {
  'use strict';
  var KEY = 'pdc_cam_modele', FILE = 'modele/pointes-1.onnx', WAIT = 2500;
  var worker = null, state = 'off', jobs = {}, id = 0, slow = 0, why = '', ms = 0;
  function on() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
  function stop(s, w) { why = w || ''; if (worker) worker.terminate(); worker = null; state = s; Object.keys(jobs).forEach(function (k) { jobs[k](null); }); jobs = {}; }
  function load() {
    if (!on() || state !== 'off' || !window.Worker || !window.WebAssembly) return;
    state = 'load';
    fetch(FILE).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(function (b) {
      if (state !== 'load') return;
      worker = new Worker('modele-calcul.js');
      worker.onerror = function () { stop('ko', 'fil'); };
      worker.onmessage = function (e) {
        var m = e.data;
        if (m.ok) state = 'ok'; else if (m.ko) stop('ko', String(m.ko).slice(0, 120)); else if (jobs[m.id]) jobs[m.id](m.L);
      };
      worker.postMessage({ model: b }, [b]);
    }).catch(function (e) { stop('off', String(e && e.message || e).slice(0, 120)); });   // hors connexion au premier essai : on retentera à la prochaine ouverture
  }
  function set(v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} if (v) { if (state === 'ko') state = 'off'; load(); } else stop('off'); }
  // after, before : vues redressées de vision.js ; done(liste) est appelé une seule fois, avec null si le modèle ne répond pas à temps
  function ask(after, before, done) {
    if (state !== 'ok' || !on()) return false;
    var k = ++id, t0 = Date.now(), t = setTimeout(function () { if (++slow >= 3) stop('ko', 'trop lent'); else finish(null); }, WAIT);
    function finish(L) { if (!jobs[k]) return; delete jobs[k]; clearTimeout(t); ms = Date.now() - t0; if (L) slow = 0; done(L); }
    jobs[k] = finish;
    worker.postMessage({ id: k, after: after, before: before });
    return true;
  }
  window.PDCModele = { on: on, set: set, load: load, ask: ask, state: function () { return state; },
    info: function () { return { coche: on(), etat: state, raison: why, ms: ms }; } };   // joint aux essais : dit si le modèle a servi, sinon pourquoi
})();
