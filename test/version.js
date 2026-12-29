/* COPIE DE TEST — numéro de version affiché en haut de l'application.
   À CHAQUE MISE EN LIGNE d'un changement dans test/ : ajouter 1 au numéro ci-dessous, et rien d'autre.
   sw.js le lit aussi (nom du cache), et la page le compare à celui publié pour se mettre à jour.
   Ce fichier est gardé sur le téléphone comme vision.js ou camera.js : le numéro affiché est donc celui du code chargé. */
self.PDC_VERSION = '55';

if (self.document) (function () {
  var meta = document.querySelector('meta[name="pdc-build"]');
  if (meta) meta.setAttribute('content', 'test-' + self.PDC_VERSION);   // noté aussi avec chaque photo envoyée
  document.addEventListener('DOMContentLoaded', function () {
    var h = document.querySelector('#app-header h1'), old = document.querySelector('#app-header .club-sub span');
    if (!h) return;
    if (old) old.remove();   // « V20.6 » : numéro de l'application officielle, qui ne change pas ici
    var b = document.createElement('span');
    b.id = 'app-version'; b.textContent = 'V' + self.PDC_VERSION; b.setAttribute('aria-label', 'Version ' + self.PDC_VERSION);
    h.appendChild(b);
  });
  // Appelé quand GitHub publie un autre numéro que celui chargé.
  self.pdcVersionPublished = function (v) {
    var s = document.querySelector('#app-header .club-sub');
    if (s) { s.textContent = 'V' + v + ' disponible : fermez et rouvrez'; s.classList.add('maj'); }
  };
})();
