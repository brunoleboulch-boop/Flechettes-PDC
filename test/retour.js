/* COPIE DE TEST : retour en arrière. Le bouton ou le geste Retour d'Android remonte d'un écran dans l'application
   et ne la quitte que depuis l'accueil. Une partie en cours n'est jamais perdue : elle reste à reprendre.

   Principe : l'historique du navigateur contient autant d'étapes (n) que d'écrans ouverts au-dessus de l'accueil.
   Chaque retour en consomme une et déclenche back() ; sync() rétablit ensuite le bon nombre. Les étapes sont ajoutées
   pendant un toucher : Chrome ignore, au retour, celles qu'une page ajoute sans action de l'utilisateur. */
(function () {
  'use strict';
  if (!window.PDCNav || !window.history || !history.pushState) return;
  var nav = window.PDCNav, n = 0, skip = false;
  function $(s) { return document.querySelector(s); }
  function seen(s) { return [].filter.call(document.querySelectorAll(s), function (e) { return e.offsetWidth > 0; })[0]; }
  function click(s) { var b = seen(s); if (b) b.click(); return !!b; }
  function live() { return document.body.classList.contains('live-match'); }
  function cam() { return window.PDCCamera && window.PDCCamera.isOpen(); }
  var OVER = ['#cq-ov.show', '#cx-ov.show', '#pt-ov.show', '#pt-panel.show', '.ol-ov.show', '#snd-modal.open', '#qr-modal.open'];   // fenêtres posées par-dessus la page
  var STEP = {   // boutons « Retour » propres à chaque page, du plus profond au moins profond
    drill: '#view-drill [data-act="opts-back"], #view-drill [data-act="leave"], #view-drill [data-act="screen-solo"], #view-drill [data-act="screen-hub"]',
    records: '#view-records .rec-back',
    tournament: '#view-tournament [data-act="back-setup"], #view-tournament [data-act="cancel"]'
  };

  // Nombre d'écrans au-dessus de l'accueil
  function depth() {
    var v = nav.current(), d = v === 'home' ? 0 : 1;
    if (v === 'training') d = nav.from() === 'play' ? 2 : 3;
    else if (v === 'drill' && seen(STEP.drill)) d = seen('#view-drill [data-act="screen-hub"]') ? 2 : 3;
    else if (STEP[v] && !live() && seen(STEP[v])) d = 2;
    OVER.forEach(function (s) { if ($(s)) d++; });
    return d + (cam() ? 1 : 0);
  }
  function toast(t) { if (window.PDCToast) window.PDCToast(t); }

  function back() {
    if ($('#cq-ov.show')) { $('#cq-no').click(); return; }   // question : Retour vaut toujours « non »
    if ($('#cx-ov.show')) { $('#cx-close').click(); return; }   // liste de choix, toujours au premier plan
    if (click('#dx-ov.show [data-a="close"]')) return;
    if (click('.ol-view.show [data-a="close"]')) return;   // les deux images en grand, par-dessus la partie
    if (cam()) { window.PDCCamera.back(); return; }
    var pt = $('#pt-ov.show'), v = nav.current();
    if (pt) { $('#pt-skip').click(); return; }   // passe la photo : la partie continue
    if ($('#pt-panel.show')) { $('#pt-close').click(); return; }
    if (click('.ol-ov.show [data-a="close"]')) return;
    if ($('#snd-modal.open')) { $('#snd-close').click(); return; }
    if ($('#qr-modal.open')) { $('#qr-close').click(); return; }
    if (v === 'home') return;
    if (live()) { nav.show('home'); toast('Partie gardée : tu peux la reprendre depuis l\'accueil'); return; }
    if (v === 'training') { leaveTraining(); return; }
    if (v === 'drill') {
      var q = seen('#view-drill [data-act="quit"]');
      if (q) { nav.show('home'); toast('Exercice gardé : tu le retrouves dans Entraînement'); return; }
    }
    if (STEP[v] && click(STEP[v])) return;
    nav.show('home');
  }
  function leaveTraining() {   // tableaux Capital, X01 et Cricket : retour à l'écran d'où l'on vient
    if (nav.from() === 'play') { nav.show('play'); return; }
    nav.show('drill'); click('#view-drill .dr-hub [data-s="club"]') || (function () { var b = $('#view-drill .dr-hub [data-s="club"]'); if (b) b.click(); })();
  }

  function sync() {
    if (skip) return;
    var d = depth();
    if (n > d) { skip = true; history.go(d - n); return; }   // un bouton de l'application a déjà ramené en arrière
    while (n < d) { n++; try { history.pushState({ pdc: n }, ''); } catch (e) { return; } }
  }
  window.addEventListener('popstate', function (e) {
    var s = e.state, to = s && typeof s.pdc === 'number' ? s.pdc : -1;
    if (to < 0) { n++; try { history.replaceState({ pdc: n }, ''); } catch (err) {} skip = false; setTimeout(sync, 0); return; }   // lien reçu (#partie=…)
    var was = n; n = to;
    if (skip) { skip = false; sync(); return; }
    if (to < was) back();
    sync();
  });
  n = history.state && typeof history.state.pdc === 'number' ? history.state.pdc : 0;   // page rechargée
  try { history.replaceState({ pdc: n }, ''); } catch (e) {}
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#tr-back')) leaveTraining();
    setTimeout(sync, 0);
  });
  var mo = new MutationObserver(function () { sync(); }), opt = { attributes: true, attributeFilter: ['class'] };   // écrans ouverts sans toucher : défi accepté, partie qui commence
  mo.observe(document.body, opt); [].forEach.call(document.querySelectorAll('.view'), function (v) { mo.observe(v, opt); });
  sync();
})();
