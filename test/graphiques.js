/* COPIE DE TEST : graphiques des points par volée, à la fin d'une partie, d'un match ou d'un tournoi.
   - Chaque partie terminée est gardée volée par volée sur cet appareil (clé pdc_volees_v1, 250 parties au plus). Rien n'est envoyé.
     Partie : { id, t: date, k: 'jeu' | 'comp' | 'net' | 'tab', g: 501, w: rang du gagnant, tid, mid, label, s: [côté] }
     Côté   : { n: nom, v: [[volées de la manche 1], …], m: [joueurs de l'équipe], q: ['0101', …] qui a lancé }. Une volée « bust » vaut -1.
   - host() donne l'emplacement à écrire dans la page, mount() y dessine le graphique une fois la page écrite.
   - Une courbe garde sa couleur tant qu'elle est affichée. Six courbes au plus : au-delà, elles ne se distinguent plus. */
(function () {
  'use strict';
  var KEY = 'pdc_volees_v1', CAP = 250, MAX = 6;
  var COL = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'];   // ordre vérifié pour le daltonisme sur le fond du graphique
  var ST = {}, tour = null;   // choix faits sur chaque graphique : gardés quand la page est redessinée

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function norm(s) { return String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' '); }
  function generic(n) { return !n || /^(joueur\s*\d*|j\d+)$/i.test(String(n).trim()); }
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function day(t) { var d = new Date(t); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); }
  function hour(t) { var d = new Date(t); return p2(d.getHours()) + 'h' + p2(d.getMinutes()); }
  function cut(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function sum(a) { return a.reduce(function (x, y) { return x + Math.max(0, y); }, 0); }

  // ---------- Parties gardées ----------
  function load() { try { var a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a.filter(function (g) { return g && Array.isArray(g.s) && g.s.length; }) : []; } catch (e) { return []; } }
  function store(a) {
    a = a.slice(-CAP);
    for (;;) {   // mémoire pleine : on retire les plus anciennes
      try { localStorage.setItem(KEY, JSON.stringify(a)); return; } catch (e) { if (a.length < 2) return; a = a.slice(Math.ceil(a.length / 2)); }
    }
  }
  function same(a, b) { return a.id === b.id || (b.tid != null && a.tid === b.tid && a.mid === b.mid); }   // match de tournoi rejoué : il remplace l'ancien
  function save(g) {
    if (!g || !g.s || !g.s.some(function (s) { return s.v.some(function (l) { return l.length; }); })) return null;
    var old = g.id && byId(g.id);
    g.t = g.t || (old && old.t) || Date.now(); g.id = g.id || g.t.toString(36) + Math.random().toString(36).slice(2, 6);
    var a = load().filter(function (x) { return !same(x, g); });
    a.push(g); store(a); return g.id;
  }
  function drop(id) { var a = load(), b = a.filter(function (g) { return g.id !== id; }); if (b.length !== a.length) store(b); }
  function byId(id) { return load().filter(function (g) { return g.id === id; })[0]; }
  function ofTour(tid, mid) { return load().filter(function (g) { return g.tid === tid && (mid === undefined || g.mid === mid); }); }

  // Volées d'un côté, ou d'un seul joueur de l'équipe (mb), manche par manche
  function legs(s, mb) {
    if (mb == null || !s.m) return s.v;
    return s.v.map(function (l, i) { return l.filter(function (v, r) { return (s.q && s.q[i] || '').charAt(r) === String(mb); }); });
  }
  function flat(ls) { return ls.reduce(function (a, l) { return a.concat(l); }, []); }
  function find(g, key) {   // place d'un joueur dans une partie : { i: côté, mb: rang dans l'équipe }
    for (var i = 0; i < g.s.length; i++) {
      var s = g.s[i], j = s.m ? s.m.map(norm).indexOf(key) : -1;
      if (j >= 0) return { i: i, mb: j };
      if (norm(s.n) === key) return { i: i, mb: null };
    }
    return null;
  }
  function gamesOf(key) { return load().filter(function (g) { return find(g, key); }); }

  // ---------- Courbes à proposer ----------
  function line(k, name, vals) { return { k: k, name: name, tag: name, pts: vals.map(function (v, i) { return { x: i + 1, v: v }; }) }; }
  // Plusieurs manches ou matchs bout à bout : les courbes repartent ensemble à chaque début
  function aligned(rows, names) {
    var x0 = 0, seps = [], out = names.map(function (n) { return { k: norm(n), name: n, tag: n, pts: [] }; });
    rows.forEach(function (row, r) {
      if (r) seps.push(x0);
      row.forEach(function (vals, i) { vals.forEach(function (v, j) { out[i].pts.push({ x: x0 + j + 1, v: v }); }); });
      x0 += Math.max.apply(null, row.map(function (v) { return v.length; }));
    });
    return { lines: out, seps: seps };
  }
  function matchData(g, st) {
    var duo = g.s.some(function (s) { return s.m; }), nl = Math.max.apply(null, g.s.map(function (s) { return s.v.length; })), names = [], cols = [], lg = [], i;
    g.s.forEach(function (s) {
      if (st.mem && s.m) s.m.forEach(function (n, j) { names.push(n); cols.push(legs(s, j)); }); else { names.push(s.n); cols.push(s.v); }
    });
    if (st.leg >= nl) st.leg = -1;
    for (i = 0; i < nl; i++) if (st.leg < 0 || st.leg === i) lg.push(cols.map(function (c) { return c[i] || []; }));
    var d = aligned(lg, names);
    d.legs = nl; d.duo = duo; d.pick = 4;
    return d;
  }
  function playerData(key, st, first) {
    var gs = gamesOf(key), opp = {}, ord = [];
    gs.forEach(function (g) { var me = find(g, key); g.s.forEach(function (s, i) { var k = norm(s.n); if (i === me.i || generic(s.n)) return; if (!opp[k]) { opp[k] = { k: k, n: s.n, c: 0 }; ord.push(k); } opp[k].c++; opp[k].n = s.n; }); });
    if (st.opp && !opp[st.opp]) st.opp = '';
    var d;
    if (st.opp) {   // face à face : les deux joueurs, match après match
      var vs = gs.filter(function (g) { var o = find(g, st.opp); return o && o.i !== find(g, key).i; }).slice(-8), won = 0, lost = 0, nm = key;
      d = aligned(vs.map(function (g) { var a = find(g, key), b = find(g, st.opp), s = g.s[a.i]; nm = a.mb == null ? s.n : s.m[a.mb]; if (g.w === a.i) won++; else if (g.w === b.i) lost++; return [flat(legs(s, a.mb)), flat(g.s[b.i].v)]; }), [key, opp[st.opp].n]);
      d.lines[0].name = d.lines[0].tag = nm;
      d.note = (vs.length > 1 ? vs.length + ' matchs' : 'Un match') + ' contre ' + opp[st.opp].n + ' : ' + won + (won > 1 ? ' gagnés, ' : ' gagné, ') + lost + (lost > 1 ? ' perdus.' : ' perdu.');
      d.pick = 2;
    } else {
      var l = gs.slice().reverse().slice(0, 8);
      if (first) l.sort(function (a, b) { return (b.id === first) - (a.id === first); });
      d = { seps: [], pick: 3, lines: l.map(function (g) {
        var a = find(g, key), o = g.s.filter(function (s, i) { return i !== a.i; }).map(function (s) { return s.n; });
        var twin = l.some(function (x) { return x !== g && day(x.t) === day(g.t); }), c = line(g.id, day(g.t) + (twin ? ' à ' + hour(g.t) : '') + ' · ' + g.g + (o.length ? ' · ' + (o.length > 2 ? o.length + ' adversaires' : 'contre ' + o.join(', ')) : ''), flat(legs(g.s[a.i], a.mb)));
        c.tag = twin ? hour(g.t) : day(g.t); return c;
      }) };
    }
    d.opps = ord.map(function (k) { return opp[k]; }).sort(function (a, b) { return b.c - a.c; });
    return d;
  }
  function tourData(t, st) {
    var gs = ofTour(t.id).filter(function (g) { return t.live[g.mid]; }), by = {}, ord = [];
    gs.forEach(function (g) {
      g.s.forEach(function (s) {
        (st.mem && s.m ? s.m.map(function (n, j) { return [n, legs(s, j)]; }) : [[s.n, s.v]]).forEach(function (x) {
          var k = norm(x[0]), e = by[k]; if (!e) { e = by[k] = { n: x[0], top: t.top.indexOf(s.n), v: [] }; ord.push(k); }
          e.v = e.v.concat(flat(x[1]));
        });
      });
    });
    function rank(e) { return e.top < 0 ? 99 : e.top; }
    ord.sort(function (a, b) { return rank(by[a]) - rank(by[b]) || sum(by[b].v) / by[b].v.length - sum(by[a].v) / by[a].v.length; });
    return { seps: [], pick: 4, duo: t.duo, lines: ord.map(function (k) { return line(k, by[k].n, by[k].v); }),
      note: gs.length < t.played ? gs.length + ' matchs sur ' + t.played + ' ont été saisis volée par volée sur cet appareil : le graphique ne montre que ceux-là.' : '' };
  }

  // ---------- Dessin ----------
  function values(l, mode) {
    var s = 0;
    return l.pts.map(function (p, i) { s += Math.max(0, p.v); return { x: p.x, y: mode === 'avg' ? s / (i + 1) : Math.max(0, p.v), bust: p.v < 0 }; });
  }
  function scale(vals, mode) {
    var hi = Math.max.apply(null, vals), lo = Math.min.apply(null, vals), t = [], v;
    if (mode !== 'avg') { t = hi <= 60 ? [0, 20, 40, 60] : [0, 60, 100, 140, 180].filter(function (x, i, a) { return !i || a[i - 1] < hi; }); return { lo: 0, hi: t[t.length - 1], t: t }; }
    var step = [5, 10, 20, 30, 60].filter(function (s) { return (hi - lo) / s <= 4; })[0] || 60;
    lo = Math.floor(lo / step) * step; hi = Math.max(lo + 2 * step, Math.ceil(hi / step) * step);
    for (v = lo; v <= hi; v += step) t.push(v);
    return { lo: lo, hi: hi, t: t };
  }
  function svg(d, sel, mode, W) {
    var H = W > 620 ? 300 : 230, nc = W > 620 ? 18 : 10, tags = sel.length > 1 && sel.length <= 4;
    var rows = sel.map(function (s) { return { c: s.c, l: s.l, v: values(s.l, mode) }; });
    var xs = [], ys = []; rows.forEach(function (r) { r.v.forEach(function (p) { xs.push(p.x); ys.push(p.y); }); });
    var n = Math.max.apply(null, xs), sc = scale(ys, mode);
    var L = 34, R = tags ? 22 + 7.2 * Math.max.apply(null, sel.map(function (s) { return cut(s.l.tag, nc).length; })) : 14, T = 14, B = 26, pw = W - L - R, ph = H - T - B;
    function X(x) { return n < 2 ? L + pw / 2 : L + 8 + (x - 1) * (pw - 8) / (n - 1); }
    function Y(y) { return T + ph - (y - sc.lo) * ph / (sc.hi - sc.lo); }
    function r1(v) { return Math.round(v * 10) / 10; }
    var h = '<svg class="gr-svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" tabindex="0" role="img" aria-label="' + (mode === 'avg' ? 'Moyenne' : 'Points') + ' par volée : ' + esc(sel.map(function (s) { return s.l.name; }).join(', ')) + '. Flèches gauche et droite pour lire chaque volée.">';
    sc.t.forEach(function (t) { h += '<line class="gr-g' + (t === sc.lo ? ' b' : '') + '" x1="' + L + '" x2="' + (L + pw) + '" y1="' + r1(Y(t)) + '" y2="' + r1(Y(t)) + '"/><text class="gr-t" x="' + (L - 7) + '" y="' + r1(Y(t) + 4) + '" text-anchor="end">' + t + '</text>'; });
    d.seps.forEach(function (x) { var q = r1((X(x) + X(x + 1)) / 2); h += '<line class="gr-sep" x1="' + q + '" x2="' + q + '" y1="' + T + '" y2="' + (T + ph) + '"/>'; });
    var st = [1, 2, 5, 10, 20, 50, 100].filter(function (s) { return n / s <= pw / 34; })[0] || 200, x;
    for (x = 1; x <= n; x = x === 1 && st > 1 ? st : x + st) h += '<text class="gr-t" x="' + r1(X(x)) + '" y="' + (H - 7) + '" text-anchor="middle">' + x + '</text>';
    h += '<line class="gr-x" y1="' + T + '" y2="' + (T + ph) + '" x1="-9" x2="-9"/>';
    var dots = n < 2 || (pw - 8) / (n - 1) >= (rows.length > 2 ? 18 : 13), ends = [];
    rows.forEach(function (r) {
      h += '<polyline class="gr-l" stroke="' + r.c + '" points="' + r.v.map(function (p) { return r1(X(p.x)) + ',' + r1(Y(p.y)); }).join(' ') + '"/>';
      r.v.forEach(function (p, i) {
        if (mode !== 'avg' && p.bust) h += '<circle class="gr-b" stroke="' + r.c + '" cx="' + r1(X(p.x)) + '" cy="' + r1(Y(p.y)) + '" r="4"/>';
        else if ((dots && mode !== 'avg') || i === r.v.length - 1) h += '<circle class="gr-d" fill="' + r.c + '" cx="' + r1(X(p.x)) + '" cy="' + r1(Y(p.y)) + '" r="4.5"/>';
      });
      var e = r.v[r.v.length - 1]; if (e) ends.push({ x: X(e.x) + 9, y: Y(e.y) + 4, t: cut(r.l.tag, nc), w: 7.2 * cut(r.l.tag, nc).length });
    });
    if (tags) {   // noms au bout des courbes, écartés s'ils se touchent
      ends.sort(function (a, b) { return a.y - b.y; });
      ends.forEach(function (e, i) { for (var j = 0; j < i; j++) { var o = ends[j]; if (e.x < o.x + o.w + 4 && o.x < e.x + e.w + 4 && e.y - o.y < 15) e.y = o.y + 15; } });
      var over = Math.max.apply(null, ends.map(function (e) { return e.y; })) - (T + ph + 4); if (over > 0) ends.forEach(function (e) { e.y -= over; });
      ends.forEach(function (e) { h += '<text class="gr-n" x="' + r1(e.x) + '" y="' + r1(e.y) + '">' + esc(e.t) + '</text>'; });
    }
    return { html: h + '</svg>', rows: rows, X: X, n: n, W: W, L: L };
  }

  // ---------- Carte complète : réglages, dessin, joueurs ou parties à superposer, chiffres ----------
  function chip(a, v, on, text, extra) { return '<button type="button" class="gr-c' + (on ? ' on' : '') + '" aria-pressed="' + !!on + '" data-gr="' + a + '" data-v="' + esc(v) + '"' + (extra || '') + '>' + text + '</button>'; }
  function draw(box) {
    var o = box._gr, st = o.st, g = o.type === 'match' ? byId(o.id) : null, d, h = '', who = '';
    if (o.type === 'match' && !g) { box.innerHTML = ''; return; }
    if (g) {
      var ppl = []; g.s.forEach(function (s) { (s.m || [s.n]).forEach(function (n) { if (!generic(n) && gamesOf(norm(n)).length > 1) ppl.push(n); }); });
      if (st.who && !ppl.some(function (n) { return norm(n) === st.who; })) st.who = '';
      if (ppl.length) h += '<div class="gr-row">' + chip('who', '', !st.who, 'Cette partie') + ppl.map(function (n) { return chip('who', norm(n), st.who === norm(n), 'Parties de ' + esc(n)); }).join('') + '</div>';
      who = st.who;
    } else if (o.type === 'player') who = norm(o.id);
    d = who ? playerData(who, st, g && g.id) : g ? matchData(g, st) : tour ? tourData(tour, st) : { lines: [] };
    d.lines = d.lines.filter(function (l) { return l.pts.length; });
    if (!d.lines.length) { box.innerHTML = o.type === 'player' ? '<div class="card gr-card"><h3>Points par volée</h3><p class="hint gr-note">Le graphique apparaîtra ici après la prochaine partie terminée sur cet appareil.</p></div>' : ''; return; }

    var ctx = [who, who ? st.opp : '', st.mem].join('|'), sel = st.sel[ctx];
    if (!sel) sel = box._gr.sel = d.lines.slice(0, d.pick).map(function (l) { return l.k; });
    var shown = []; sel.forEach(function (k, i) { var l = d.lines.filter(function (x) { return x.k === k; })[0]; if (l) shown.push({ l: l, c: COL[i] }); });
    if (!shown.length) { sel.length = 0; sel.push(d.lines[0].k); shown = [{ l: d.lines[0], c: COL[0] }]; }
    var far = Math.max.apply(null, shown.map(function (s) { return s.l.pts[s.l.pts.length - 1].x; }));
    var mode = st.mode || (shown.length > 2 || far > 40 ? 'avg' : 'pts');

    if (who && d.opps.length) h += '<label class="gr-lab">Adversaire<select class="text-field" data-gr="opp"><option value="">Tous, une courbe par partie</option>' + d.opps.map(function (x) { return '<option value="' + esc(x.k) + '"' + (st.opp === x.k ? ' selected' : '') + '>Face à face avec ' + esc(x.n) + ' (' + x.c + ')</option>'; }).join('') + '</select></label>';
    if (!who && d.duo) h += '<div class="gr-row">' + chip('mem', '', !st.mem, 'Par équipe') + chip('mem', '1', st.mem, 'Par joueur') + '</div>';
    if (!who && g && d.legs > 1) { h += '<div class="gr-row">' + chip('leg', -1, st.leg < 0, 'Tout le match'); for (var i = 0; i < d.legs; i++) h += chip('leg', i, st.leg === i, 'Manche ' + (i + 1)); h += '</div>'; }
    h += '<div class="seg-mode gr-mode"><button type="button" data-gr="mode" data-v="pts" class="' + (mode === 'pts' ? 'on' : '') + '" aria-pressed="' + (mode === 'pts') + '">Volée par volée</button><button type="button" data-gr="mode" data-v="avg" class="' + (mode === 'avg' ? 'on' : '') + '" aria-pressed="' + (mode === 'avg') + '">Moyenne au fil du jeu</button></div>';
    h += '<div class="gr-plot"><div class="gr-in"></div><div class="gr-tip" hidden></div></div>';
    h += '<div class="gr-row gr-leg" role="group" aria-label="Courbes affichées">' + d.lines.map(function (l) {
      var i = sel.indexOf(l.k), v = l.pts.map(function (p) { return p.v; });
      return chip('sel', l.k, i >= 0, '<i style="background:' + (i >= 0 ? COL[i] : 'transparent') + '"></i><span>' + esc(l.name) + '<small>moy. ' + f1(sum(v) / v.length) + ' · max ' + Math.max(0, Math.max.apply(null, v)) + '</small></span>');
    }).join('') + '</div>';
    if (d.note) h += '<p class="hint gr-note">' + esc(d.note) + '</p>';
    h += '<details class="gr-num"' + (st.num ? ' open' : '') + '><summary>Voir les chiffres</summary><div class="gr-tab"></div></details>';
    box.innerHTML = '<div class="card gr-card"><h3>' + (mode === 'avg' ? 'Moyenne par volée' : 'Points par volée') + '</h3>' + h + '</div>';

    var plot = box.querySelector('.gr-in'), tip = box.querySelector('.gr-tip'), num = box.querySelector('.gr-num'), G = null, at = 0;
    function val(r, x) { var p = r.v.filter(function (q) { return q.x === x; })[0]; return !p ? '–' : mode === 'avg' ? f1(p.y) : p.bust ? 'bust' : String(p.y); }
    function paint() { var W = Math.floor(plot.clientWidth); if (!W || (G && G.W === W)) return; tip.hidden = true; G = svg(d, shown, mode, W); plot.innerHTML = G.html; }
    function show(x) {
      if (!G) return; at = Math.max(1, Math.min(G.n, x));
      var c = plot.querySelector('.gr-x'), px = G.X(at); c.setAttribute('x1', px); c.setAttribute('x2', px);
      tip.innerHTML = '<div>Volée ' + at + '</div>' + G.rows.map(function (r) { return '<p><i style="background:' + r.c + '"></i><b class="num">' + val(r, at) + '</b> ' + esc(cut(r.l.tag, 16)) + '</p>'; }).join('');
      tip.hidden = false; var left = px > G.W / 2; tip.style.left = left ? 'auto' : Math.round(px + 14) + 'px'; tip.style.right = left ? Math.round(G.W - px + 14) + 'px' : 'auto';
    }
    function hide() { tip.hidden = true; at = 0; var c = plot.querySelector('.gr-x'); if (c) { c.setAttribute('x1', -9); c.setAttribute('x2', -9); } }
    function point(e) { if (!G) return; var x = e.clientX - plot.getBoundingClientRect().left; show(G.n < 2 ? 1 : Math.round((x - G.X(1)) / (G.X(2) - G.X(1))) + 1); }
    plot.addEventListener('pointerdown', point); plot.addEventListener('pointermove', point);
    plot.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hide(); });
    plot.addEventListener('focusout', hide);
    plot.addEventListener('keydown', function (e) { var s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (s) { e.preventDefault(); show(at + s); } });
    function table() {
      if (!num.open || !G) return;
      var t = '<table><thead><tr><th>Volée</th>' + G.rows.map(function (r) { return '<th>' + esc(r.l.tag) + '</th>'; }).join('') + '</tr></thead><tbody>';
      for (var x = 1; x <= G.n; x++) t += '<tr><td>' + x + '</td>' + G.rows.map(function (r) { return '<td class="num">' + val(r, x) + '</td>'; }).join('') + '</tr>';
      num.querySelector('.gr-tab').innerHTML = t + '</tbody></table>';
    }
    num.addEventListener('toggle', function () { st.num = num.open; table(); });
    if (o.ro) o.ro.disconnect();
    if (window.ResizeObserver) { o.ro = new ResizeObserver(function () { paint(); table(); }); o.ro.observe(plot); }
    paint(); table();
  }
  function pick(box, a, v) {
    var st = box._gr.st;
    if (a === 'mode') st.mode = v;
    else if (a === 'who') { st.who = v; st.opp = ''; st.mode = ''; }
    else if (a === 'opp') { st.opp = v; st.mode = ''; }
    else if (a === 'mem') st.mem = !!v;
    else if (a === 'leg') st.leg = parseInt(v, 10);
    else if (a === 'sel') {
      var g = box._gr, who = g.type === 'player' ? norm(g.id) : st.who, ctx = [who, who ? st.opp : '', st.mem].join('|'), sel = st.sel[ctx] || (st.sel[ctx] = g.sel), i = sel.indexOf(v);   // tant qu'on n'a rien choisi, les courbes proposées suivent le classement
      if (i >= 0) { if (sel.filter(Boolean).length > 1) sel[i] = null; }   // la place reste libre : les autres gardent leur couleur
      else { i = sel.indexOf(null); if (i < 0) i = sel.length; if (i >= MAX) { if (window.PDCRecords) window.PDCRecords.toast(MAX + ' courbes au plus : retirez-en une'); return; } sel[i] = v; }
    }
    draw(box);
    [].some.call(box.querySelectorAll('[data-gr="' + a + '"]'), function (b) { if (b.tagName === 'SELECT' || b.dataset.v === v) { b.focus({ preventScroll: true }); return true; } });
  }
  function host(type, id) { return '<div class="gr-host" data-type="' + type + '" data-id="' + esc(id == null ? '' : id) + '"></div>'; }
  function mount(root, t) {
    if (t) tour = t;
    [].forEach.call(root.querySelectorAll('.gr-host'), function (box) {
      var type = box.dataset.type, id = box.dataset.id, k = type + ' ' + id;
      box._gr = { type: type, id: id, st: ST[k] || (ST[k] = { mode: '', who: '', opp: '', mem: false, leg: -1, sel: {}, num: false }) };
      box.addEventListener('click', function (e) { var b = e.target.closest('button[data-gr]'); if (b) pick(box, b.dataset.gr, b.dataset.v); });
      box.addEventListener('change', function (e) { if (e.target.dataset.gr === 'opp') { e.stopPropagation(); pick(box, 'opp', e.target.value); } });
      try { draw(box); } catch (e) { box.innerHTML = ''; }   // un graphique ne doit jamais bloquer un résultat
    });
  }

  // Match de tournoi déjà joué : graphique en plein écran. La classe ol-ov et data-a="close" le relient au retour d'Android (retour.js).
  var ov = null, from = null;
  function open(id, title) {
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'ol-ov gr-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Graphique du match');
      ov.addEventListener('click', function (e) { if (e.target.closest('[data-a="close"]')) close(); });
      ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
      document.body.appendChild(ov);
    }
    from = document.activeElement;
    ov.innerHTML = '<div class="ol-in"><button type="button" class="tool-btn" data-a="close">← Retour</button><h2 class="pg-title">' + esc(title) + '</h2>' + host('match', id) + '</div>';
    ov.classList.add('show'); ov.scrollTop = 0; mount(ov); ov.querySelector('[data-a="close"]').focus();
  }
  function close() { ov.classList.remove('show'); ov.innerHTML = ''; if (from && from.isConnected) from.focus({ preventScroll: true }); }

  var css = document.createElement('style');
  css.textContent = '.gr-host{margin:16px 0;text-align:left}.gr-card h3{margin:0 0 10px;font-family:var(--font-head);font-size:1.15rem}' +
    '.gr-row{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}.gr-c{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:6px 12px;border:1px solid var(--line);border-radius:7px;background:rgba(255,255,255,.05);color:var(--ink-soft);font:600 .85rem var(--font-body);text-align:left;cursor:pointer}' +
    '.gr-c.on{border-color:var(--gold);color:var(--ink);background:rgba(227,169,58,.16)}.gr-leg .gr-c.on{border-color:var(--ink-soft);background:rgba(255,255,255,.1)}.gr-c small{display:block;font-weight:500;font-size:.74rem;color:var(--ink-soft)}.gr-c i{flex:none;width:18px;height:4px;border-radius:2px;box-shadow:0 0 0 1px var(--ink-soft)}.gr-c.on i{box-shadow:none}' +
    '.gr-c:focus-visible,.gr-svg:focus-visible{outline:3px solid var(--gold);outline-offset:2px}.gr-lab{display:block;margin:0 0 10px;font-size:.82rem;color:var(--ink-soft)}.gr-lab select{display:block;width:100%;margin-top:4px;min-height:44px}' +
    '.gr-plot{position:relative;margin:0 0 12px;padding:6px 4px 4px;border-radius:8px;background:#0b1f33;box-shadow:inset 0 5px 9px rgba(0,0,0,.42)}.gr-in{min-height:230px}.gr-svg{display:block;touch-action:pan-y;user-select:none;-webkit-user-select:none}' +
    '.gr-g{stroke:rgba(255,255,255,.09)}.gr-g.b{stroke:rgba(255,255,255,.28)}.gr-sep{stroke:rgba(255,255,255,.3);stroke-dasharray:3 4}.gr-x{stroke:rgba(255,255,255,.55)}.gr-t{fill:#9fb0c3;font:500 11px var(--font-body);font-variant-numeric:tabular-nums}' +
    '.gr-l{fill:none;stroke-width:2.25;stroke-linejoin:round;stroke-linecap:round}.gr-d{stroke:#0b1f33;stroke-width:1.5}.gr-b{fill:#0b1f33;stroke-width:2}.gr-n{fill:#f8fafc;font:700 12px var(--font-body);paint-order:stroke;stroke:#0b1f33;stroke-width:4px;stroke-linejoin:round}' +
    '.gr-tip{position:absolute;top:10px;padding:8px 10px;border-radius:7px;background:#1b3d60;color:#f8fafc;font-size:.82rem;pointer-events:none;box-shadow:0 6px 16px rgba(0,0,0,.5);white-space:nowrap}.gr-tip[hidden]{display:none}.gr-tip div{color:#c3cfdb}.gr-tip p{margin:3px 0 0;color:#c3cfdb}.gr-tip b{color:#fff;font-size:1rem}.gr-tip i{display:inline-block;width:14px;height:3px;border-radius:2px;vertical-align:middle;margin-right:6px}' +
    '.gr-card .gr-note{margin:0 0 10px;text-align:left}.gr-num summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:.88rem;color:var(--ink-soft)}.gr-num summary::before{content:"▸";margin-right:8px}.gr-num[open] summary::before{content:"▾"}.gr-tab{overflow:auto;max-height:320px}.gr-tab table{width:100%;min-width:0;border-collapse:collapse;font-size:.88rem}.gr-tab th,.gr-tab td{width:auto;min-width:0;padding:6px 8px;text-align:right;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}.gr-tab th:first-child,.gr-tab td:first-child{text-align:left;color:var(--ink-soft)}' +
    '.gr-ov .ol-in{max-width:760px}.gr-ov .pg-title{margin-top:14px}';
  document.head.appendChild(css);

  window.PDCGraph = { save: save, drop: drop, ofTour: ofTour, host: host, mount: mount, open: open };
})();
