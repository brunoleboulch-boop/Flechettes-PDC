/* COPIE DE TEST : listes de choix au style de l'application, à la place de la liste blanche d'Android.
   Vaut pour tous les <select> de la page, même créés plus tard : ils gardent leur valeur et leur événement « change ».
   Le bouton Retour d'Android ferme la fenêtre (voir OVER dans retour.js). */
(function () {
  'use strict';
  var ov = null, sel = null, list = null;
  function pick(e) { var s = e.target && e.target.closest && e.target.closest('select'); return s && !s.multiple && !(s.size > 1) && !s.disabled ? s : null; }
  function clean(t) { return (t || '').replace(/\s+/g, ' ').trim(); }
  // Titre : l'étiquette du champ, sinon le texte placé juste au-dessus
  function title(s) {
    var l = s.labels && s.labels[0], t = '';
    if (s.getAttribute('aria-label')) return s.getAttribute('aria-label');
    if (l) [].forEach.call(l.childNodes, function (n) { if (n !== s && !(n.contains && n.contains(s))) t += ' ' + n.textContent; });
    if (!clean(t)) { var p = s.previousElementSibling; if (p && /label|snd-l/.test(p.className)) t = p.textContent; }
    return clean(t) || 'Votre choix';
  }
  function build() {
    ov = document.createElement('div'); ov.className = 'cx-ov'; ov.id = 'cx-ov';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'cx-t');
    ov.innerHTML = '<section class="cx-card" tabindex="-1"><div class="cx-h"><b id="cx-t"></b><button type="button" class="tool-btn" id="cx-close">✕ Fermer</button></div><div class="cx-list" id="cx-list" role="listbox" aria-labelledby="cx-t"></div></section>';
    document.body.appendChild(ov); list = ov.querySelector('.cx-list');
    ov.addEventListener('click', function (e) {
      var b = e.target.closest('[data-i]');
      if (b) choose(+b.dataset.i); else if (e.target === ov || e.target.closest('#cx-close')) close();
    });
    ov.addEventListener('keydown', function (e) {
      var f = [].slice.call(ov.querySelectorAll('button:not(:disabled)')), i = f.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (d) { e.preventDefault(); f[(i + d + f.length) % f.length].focus(); }
    });
  }
  function open(s, key) {
    if (!ov) build();
    sel = s; ov.querySelector('#cx-t').textContent = title(s); list.textContent = '';
    [].forEach.call(s.options, function (o, i) {
      if (o.hidden) return;
      var b = document.createElement('button'), on = i === s.selectedIndex;
      b.type = 'button'; b.className = 'cx-o' + (on ? ' on' : ''); b.dataset.i = i; b.disabled = o.disabled;
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', on); b.textContent = clean(o.textContent);
      list.appendChild(b);
    });
    ov.classList.add('show'); document.body.classList.add('cx-open');
    var c = list.querySelector('.on') || list.firstChild;
    (key && c || ov.firstChild).focus({ preventScroll: true });   // au toucher, pas de cadre de sélection
    if (c) { list.scrollTop = c.offsetTop - (list.clientHeight - c.offsetHeight) / 2; }
  }
  function close() {
    if (!sel) return;
    var s = sel; sel = null;
    ov.classList.remove('show'); document.body.classList.remove('cx-open');
    if (s.isConnected) s.focus({ preventScroll: true });
  }
  function choose(i) {
    var s = sel, o = [].filter.call(list.children, function (b) { return +b.dataset.i === i; })[0], txt = o && o.textContent;
    if (s && !s.isConnected && s.id) s = document.getElementById(s.id);   // la page a été redessinée entre-temps
    close();
    if (!s || !s.options[i] || clean(s.options[i].textContent) !== txt || i === s.selectedIndex) return;
    s.selectedIndex = i;
    s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // La liste d'Android s'ouvre à l'appui : on l'empêche, puis le clic ouvre la nôtre
  document.addEventListener('mousedown', function (e) { if (pick(e)) e.preventDefault(); }, true);
  document.addEventListener('click', function (e) { var s = pick(e); if (s) { e.preventDefault(); open(s); } }, true);
  document.addEventListener('keydown', function (e) {
    var s = pick(e);
    if (s && [' ', 'Enter', 'ArrowDown', 'ArrowUp', 'F4'].indexOf(e.key) >= 0) { e.preventDefault(); open(s, true); }
  }, true);
})();
