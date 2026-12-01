// Vizualizace Přehledu a Analytiky: mapa příspěvků, frekvence, rozložení, struktura, síť hashtagů, anatomie hitu, tón, srovnatelné, kvadranty, žebříček a vývoj pořadí.
// Samostatný soubor kvůli limitu 256 kB. Běží po rn.js, pomůcky má z globalThis.RN; výpočty pro ContentBrain do RN vrací.
(function () {
  const {$, accKey, addDays, ago, cap, dayDiff, dLong, dot, DOW, dShort, esc, FEED_STEP, fmtN, fmtPct, fmtRel, fmtX, heatColor, indexOf, median, MIN_AGE, Mo, moAll, moClear, moGo, moStag, MT, NET_COL, nf, pf1, pl, rel, segHtml, stCol, sum, tone} = globalThis.RN;

  // Mapa příspěvků: každá tečka je jeden hodnocený příspěvek, poloha je výkon proti obvyklému příspěvku účtu.
  // D3 spočítá rozložení teček bez překryvů, Anime.js přehraje přesun, kreslí se do canvasu kvůli tisícům bodů.
  const PM_MAX = 4000, PM_TICKS = [[0.1, '≤0,1×'], [0.25, '0,25×'], [0.5, '0,5×'], [1, '1×'], [2, '2×'], [4, '4×'], [10, '≥10×']];
  const PM = {key: null, nodes: [], bands: [], tree: null, geo: null, pos: new Map(), tok: 0, hover: null};
  const pmRows = (m) => m.cur.filter((r) => dayDiff(m.dataDay, r.date) >= MIN_AGE).map((r) => ({r, idx: indexOf(r, m.base)})).filter((x) => x.idx != null);
  function pmDraw(t) {
    const cv = $('rn-pm-cv'), g = PM.geo;
    if (!cv || !g) return;
    const css = getComputedStyle(cv), fg2 = css.getPropertyValue('--fg2'), line = css.getPropertyValue('--line'), mono = css.getPropertyValue('--mono');
    const dpr = window.devicePixelRatio || 1, c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, g.W, g.H);
    c.font = `11px ${mono}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    PM_TICKS.forEach(([v, lab]) => {
      const x = g.x(v);
      c.strokeStyle = line; c.globalAlpha = v === 1 ? 1 : 0.45; c.lineWidth = 1; c.setLineDash(v === 1 ? [] : [2, 4]);
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, g.H - 22); c.stroke();
      c.globalAlpha = 1; c.setLineDash([]); c.fillStyle = fg2; c.fillText(lab, x, g.H - 6);
    });
    c.textAlign = 'left'; c.font = `500 12px ${css.fontFamily}`;
    PM.bands.forEach((b) => { c.fillStyle = fg2; c.fillText(b.name, 0, b.top + 16, g.L ? g.L - 8 : g.W); });
    const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
    PM.nodes.forEach((n) => {
      const u = t >= 1 ? 1 : ease(Math.min(1, Math.max(0, t * 1.3 - n.wait * 0.3)));
      n.px = n.ox + (n.x - n.ox) * u; n.py = n.oy + (n.y - n.oy) * u;
      c.fillStyle = n.color; c.globalAlpha = n.idx >= 2 || n.idx <= 0.5 ? 1 : 0.5;
      c.beginPath(); c.arc(n.px, n.py, g.r, 0, Math.PI * 2); c.fill();
    });
    c.globalAlpha = 1;
    if (PM.hover) { const n = PM.hover; c.strokeStyle = css.getPropertyValue('--fg'); c.lineWidth = 2; c.beginPath(); c.arc(n.x, n.y, g.r + 2.5, 0, Math.PI * 2); c.stroke(); }
  }
  function pmLayout(list, split, W) {
    const names = [...new Set(list.map((x) => (split === 'nets' ? x.r.platform : x.r.radio)))].sort((a, b) => a.localeCompare(b, 'cs'));
    const n = list.length, r = n > 2500 ? 1.8 : n > 1000 ? 2.4 : 3.2, L = W < 560 ? 0 : 104, right = 26;
    const pad = L ? 8 : 20, inner = Math.max(120, W - L - right - (L ? 0 : 12)), x = (v) => L + pad + ((Math.log10(Math.min(10, Math.max(0.1, v))) + 1) / 2) * inner;
    let top = 4;
    const bands = names.map((name) => {
      const k = list.filter((p) => (split === 'nets' ? p.r.platform : p.r.radio) === name).length;
      const h = Math.max(L ? 64 : 84, Math.min(220, (k * Math.pow(2 * r + 1, 2)) / inner * 3.2 + 28));
      const b = {name, top, h, mid: top + (L ? h / 2 : h / 2 + 10)};
      top += h + 6;
      return b;
    });
    const by = new Map(bands.map((b) => [b.name, b]));
    const nodes = list.map(({r: row, idx}) => {
      const name = split === 'nets' ? row.platform : row.radio, b = by.get(name);
      return {key: row.key, row, idx, band: b, tx: x(idx), x: x(idx), y: b.mid, color: split === 'nets' ? NET_COL[name] || '#888' : stCol(PM.m, name)};
    });
    const sim = d3.forceSimulation(nodes).force('x', d3.forceX((d) => d.tx).strength(0.8)).force('y', d3.forceY((d) => d.band.mid).strength(0.1)).force('hit', d3.forceCollide(r + 0.5)).stop();
    for (let i = 0; i < 70; i++) sim.tick();
    nodes.forEach((d) => {
      const pad = L ? r + 1 : 22 + r;
      d.y = Math.max(d.band.top + pad, Math.min(d.band.top + d.band.h - r - 1, d.y));
      d.x = Math.max(L + r, Math.min(W - r, d.x));
    });
    PM.bands = bands; PM.nodes = nodes;
    PM.tree = d3.quadtree(nodes, (d) => d.x, (d) => d.y);
    PM.geo = {W, H: top + 24, L, r, x};
  }
  function renderMap(m, split0) {
    if (typeof window === 'undefined') return;
    const split = split0 === 'stations' || split0 === 'nets' ? split0 : m.station || m.account ? 'nets' : 'stations';
    $('rn-f-pmap').innerHTML = segHtml('pmap', [['stations', 'Po stanicích'], ['nets', 'Po sítích']], split);
    const all = pmRows(m), top = [...all].sort((a, b) => b.idx - a.idx), hi = all.filter((x) => x.idx >= 2).length, lo = all.filter((x) => x.idx <= 0.5).length;
    const list = all.length > PM_MAX ? [...all].sort((a, b) => Math.abs(Math.log10(Math.max(b.idx, 0.01))) - Math.abs(Math.log10(Math.max(a.idx, 0.01)))).slice(0, PM_MAX) : all;
    $('rn-pm-sub').textContent = `${cap(m.period.span)}: ${nf.format(all.length)} hodnocených příspěvků, z toho ${nf.format(hi)} aspoň 2× nad obvyklým a ${nf.format(lo)} nejvýš na polovině. Příspěvky mladší než 2 dny se ještě nehodnotí.${list.length < all.length ? ` Zobrazeno ${nf.format(PM_MAX)} nejvýraznějších.` : ''}`;
    const row = (x) => `<button type="button" class="rn-pmrow" data-pm="${esc(x.r.key)}" style="--c:${stCol(m, x.r.radio)}"><span><b>${esc(x.r.title)}</b><small>${esc(x.r.account)} · ${esc(x.r.platform)} · ${dShort(x.r.date)}</small></span><em>${fmtX(x.idx)}</em></button>`;
    const uniq = (rows) => { const seen = new Set(); return rows.filter((x) => !seen.has(x.r.title) && seen.add(x.r.title)).slice(0, 5); };
    $('rn-pm-top').innerHTML = uniq(top).map(row).join('') || '<p class="rn-empty">Žádné hodnocené příspěvky.</p>';
    $('rn-pm-low').innerHTML = uniq([...top].reverse()).map(row).join('') || '<p class="rn-empty">Žádné hodnocené příspěvky.</p>';
    const box = $('rn-pm'), W = box.clientWidth;
    if (typeof d3 === 'undefined' || !W) return;
    if (!all.length) { box.hidden = true; return; }
    box.hidden = false;
    const key = [m.from, m.to, m.station, m.account, m.net, split, W].join('|'), tok = ++PM.tok;
    if (key !== PM.key) {
      PM.key = key; PM.m = m; PM.hover = null;
      pmLayout(list, split, W);
      const cv = $('rn-pm-cv'), dpr = window.devicePixelRatio || 1;
      cv.width = W * dpr; cv.height = PM.geo.H * dpr; cv.style.height = PM.geo.H + 'px';
      cv.setAttribute('aria-label', `Rozložení ${nf.format(list.length)} příspěvků podle výkonu proti obvyklému, ${split === 'nets' ? 'po sítích' : 'po stanicích'}. Největší odchylky jsou v seznamech pod grafem.`);
      const was = PM.pos, next = new Map();
      PM.nodes.forEach((n) => {
        const o = was.get(n.key);
        n.ox = o ? o.x : n.tx; n.oy = o ? o.y : n.band.mid; n.wait = Math.min(1, (n.x - PM.geo.L) / (W - PM.geo.L));
        next.set(n.key, {x: n.x, y: n.y});
      });
      PM.pos = next;
    } else { pmDraw(1); return; }
    if (!Mo.changed) { pmDraw(1); return; }
    const o = {t: 0};
    pmDraw(0);
    moGo(o, {t: 1, duration: 1000, ease: 'linear', onUpdate: () => { if (tok === PM.tok) pmDraw(o.t); }, onComplete: () => { if (tok === PM.tok) pmDraw(1); }});
  }
  function pmHover(e) {
    const tip = $('rn-pm-tip');
    if (!tip) return;
    const cv = e.target && e.target.id === 'rn-pm-cv' ? e.target : null;
    if (!cv || !PM.tree) { if (PM.hover) { PM.hover = null; pmDraw(1); } tip.hidden = true; return; }
    const q = cv.getBoundingClientRect(), mx = e.clientX - q.left, my = e.clientY - q.top, n = PM.tree.find(mx, my, 14) || null;
    if (n !== PM.hover) { PM.hover = n; pmDraw(1); }
    cv.style.cursor = n ? 'pointer' : 'default';
    if (!n) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${esc(n.row.title.length > 60 ? n.row.title.slice(0, 59) + '…' : n.row.title)}</b><div>${esc(n.row.account)} · ${esc(n.row.platform)} · ${dShort(n.row.date)}</div><div>Výkon ${fmtX(n.idx)} · ${fmtN(n.row.inter)} interakcí</div>`;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(q.width - w, n.x + 12)) + 'px';
    tip.style.top = n.y + 12 + 'px';
  }
  document.addEventListener('mousemove', pmHover);
  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-pm]') : null, key = b ? b.getAttribute('data-pm') : e.target.id === 'rn-pm-cv' && PM.hover ? PM.hover.key : null;
    if (key) dash.setParams({page: 'obsah', sub: 'detail', post: key});
  });

  // Frekvence × výkon: každá síť má vlastní graf i mediány, protože běžný příspěvek není mezi sítěmi srovnatelný.
  const FQ_MIN = 3, FQ_MIN_ACC = 4;
  const FQ = {pos: new Map(), panels: [], hover: null};
  function renderFreq(m) {
    if (typeof window === 'undefined') return;
    const box = $('rn-fq'), rows = m.accts.filter((a) => a.posts >= FQ_MIN && a.med != null);
    const nets = [...new Set(rows.map((a) => a.platform))].sort((a, b) => a.localeCompare(b, 'cs'));
    $('rn-fq-sub').textContent = `${cap(m.period.span)}: účty s aspoň ${FQ_MIN} příspěvky, každá síť se srovnává sama se sebou. Čáry jsou mediány mezi zobrazenými účty. Graf ukazuje kandidáty na změnu, ne důkaz, že víc příspěvků přinese víc interakcí.`;
    $('rn-fq-legend').innerHTML = m.stations.filter((st) => rows.some((a) => a.radio === st)).map((st) => `<span><i class="rn-dot" style="background:${stCol(m, st)}"></i>${esc(st)}</span>`).join('');
    if (!rows.length) { box.innerHTML = '<p class="rn-empty">V období nemá žádný účet aspoň 3 příspěvky.</p>'; $('rn-fq-add').innerHTML = ''; $('rn-fq-fix').innerHTML = ''; FQ.panels = []; return; }
    const full = box.clientWidth, cols = full < 720 ? 1 : Math.min(nets.length, 3), gap = 22, w = (full - gap * (cols - 1)) / cols, h = 340, L = 50, R = 12, T = 28, B = 42;
    const add = [], fix = [];
    FQ.panels = [];
    box.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    const old = FQ.pos, next = new Map(), dots = [];
    box.innerHTML = nets.map((net, pi) => {
      const list = rows.filter((a) => a.platform === net), cut = list.length >= FQ_MIN_ACC, mp = median(list.map((a) => a.posts)), mm = median(list.map((a) => a.med));
      const xMax = Math.max(...list.map((a) => a.posts)) * 1.08, lg = (v) => Math.log10(v + 1), yMax = lg(Math.max(...list.map((a) => a.med))) * 1.08, yMin = Math.max(0, lg(Math.min(...list.map((a) => a.med))) * 0.85);
      const x = (v) => L + (v / xMax) * (w - L - R), y = (v) => h - B - ((lg(v) - yMin) / Math.max(0.1, yMax - yMin)) * (h - T - B);
      let g = '';
      [1, 3, 10, 30, 100, 300, 1000, 3000, 10000, 30000].filter((v) => lg(v) >= yMin && lg(v) <= yMax).forEach((v) => { g += `<line class="rn-fqgrid" x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmtN(v)}</text>`; });
      const step = xMax > 60 ? 20 : xMax > 25 ? 10 : 5;
      for (let v = 0; v <= xMax; v += step) g += `<text x="${x(v)}" y="${h - B + 16}" text-anchor="middle">${v}</text>`;
      g += `<text x="${L + (w - L - R) / 2}" y="${h - 6}" text-anchor="middle">Příspěvky za období</text><text class="rn-fqtitle" x="0" y="16">${esc(net)}</text><text x="${w - R}" y="16" text-anchor="end">běžný příspěvek, log. osa</text>`;
      if (cut) {
        g += `<line class="rn-fqmed" x1="${x(mp)}" x2="${x(mp)}" y1="${T}" y2="${h - B}"/><line class="rn-fqmed" x1="${L}" x2="${w - R}" y1="${y(mm)}" y2="${y(mm)}"/>`;
        g += `<text class="rn-fqq" x="${L + 6}" y="${T + 13}">Zkusit přidat</text><text class="rn-fqq" x="${w - R - 6}" y="${T + 13}" text-anchor="end">Držet</text><text class="rn-fqq" x="${L + 6}" y="${h - B - 7}">Prověřit</text><text class="rn-fqq" x="${w - R - 6}" y="${h - B - 7}" text-anchor="end">Ubrat a zlepšit</text>`;
      } else g += `<text class="rn-fqq" x="${w - R - 6}" y="${T + 13}" text-anchor="end">Málo účtů na srovnání</text>`;
      const nodes = list.map((a) => {
        if (cut && a.posts <= mp && a.med > mm) add.push({a, score: a.med / Math.max(1, mm)});
        if (cut && a.posts > mp && a.med < mm) fix.push({a, score: a.posts / Math.max(1, mp)});
        const key = accKey(a), n = {a, key, x: x(a.posts), y: y(a.med)};
        next.set(key, n); dots.push(n);
        const on = m.account === a.account && m.net === a.platform;
        return `<circle class="rn-fqdot" data-k="${esc(key)}" data-acc="${esc(key)}" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${on ? 7 : 5.5}" fill="${stCol(m, a.radio)}" stroke="${on ? 'var(--fg)' : 'var(--panel)'}" stroke-width="2"/>`;
      }).join('');
      FQ.panels[pi] = typeof d3 === 'undefined' ? null : d3.quadtree(list.map((a) => next.get(accKey(a))), (d) => d.x, (d) => d.y);
      return `<svg data-fq="${pi}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(net)}: počet příspěvků a běžný příspěvek u ${list.length} účtů">${g}${nodes}</svg>`;
    }).join('') + '<div class="rn-tip" id="rn-fq-tip" hidden></div>';
    const item = (x) => `<button type="button" class="rn-pmrow" data-acc="${esc(accKey(x.a))}" style="--c:${stCol(m, x.a.radio)}"><span><b>${esc(x.a.account)}</b><small>${esc(x.a.platform)} · ${esc(x.a.radio)}</small></span><em>${nf.format(x.a.posts)} příspěvků · běžný ${fmtN(x.a.med)}</em></button>`;
    const none = '<p class="rn-empty">V tomto výběru nikdo.</p>';
    $('rn-fq-add').innerHTML = add.sort((p, q) => q.score - p.score).slice(0, 6).map(item).join('') || none;
    $('rn-fq-fix').innerHTML = fix.sort((p, q) => q.score - p.score).slice(0, 6).map(item).join('') || none;
    FQ.pos = next;
    if (!Mo.changed) return;
    const els = moAll('.rn-fqdot').map((el) => ({el, n: next.get(el.getAttribute('data-k'))})).filter((e) => e.n);
    const o = {t: 0}, set = () => els.forEach(({el, n}) => { const a = old.get(n.key) || {x: n.x, y: h - B}, u = o.t; el.setAttribute('cx', (a.x + (n.x - a.x) * u).toFixed(1)); el.setAttribute('cy', (a.y + (n.y - a.y) * u).toFixed(1)); });
    set();
    moGo(o, {t: 1, duration: 760, ease: 'inOutCubic', onUpdate: set, onComplete: set});
  }
  function fqHover(e) {
    const tip = $('rn-fq-tip');
    if (!tip) return;
    const svg = e.target.closest ? e.target.closest('svg[data-fq]') : null, tree = svg ? FQ.panels[Number(svg.getAttribute('data-fq'))] : null;
    if (!tree) { tip.hidden = true; return; }
    const r = svg.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, n = tree.find(mx, my, 18);
    if (!n) { tip.hidden = true; svg.style.cursor = 'default'; return; }
    svg.style.cursor = 'pointer';
    const a = n.a, wrap = $('rn-fq').getBoundingClientRect();
    tip.innerHTML = `<b>${esc(a.account)}</b><div>${esc(a.platform)} · ${esc(a.radio)}</div><div>${nf.format(a.posts)} příspěvků · běžný ${fmtN(a.med)}</div><div>Změna běžného ${a.dmed == null ? 'není k dispozici' : fmtRel(a.dmed)}</div>`;
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(wrap.width - tip.offsetWidth, r.left - wrap.left + n.x + 12)) + 'px';
    tip.style.top = r.top - wrap.top + n.y + 12 + 'px';
  }
  document.addEventListener('mousemove', fqHover);

  // Rozdělení výkonu: výkon je vždy proti obvyklému příspěvku téhož účtu, proto jsou účty srovnatelné napříč sítěmi
  const DS_MIN = 5, DS_HITS = 10, DS_SORT = [['wild', 'Nejvíc kolísá'], ['calm', 'Nejstabilnější'], ['hits', 'Nejvíc táhnou hity']];
  const dsX = (v) => (v < 0.1 ? 'pod 0,1×' : fmtX(v));
  const dsPct = (v) => ((Math.log10(Math.min(10, Math.max(0.1, v))) + 1) / 2) * 100;
  const dsQ = (a, p) => { const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
  function renderDist(m, key) {
    if (typeof window === 'undefined') return;
    const sort = DS_SORT.some(([k]) => k === key) ? key : 'wild', box = $('rn-ds');
    $('rn-f-dist').innerHTML = segHtml('dsort', DS_SORT, sort);
    $('rn-ds-axis').innerHTML = PM_TICKS.map(([v, lab]) => `<span class="${v === 0.25 || v === 4 ? 'rn-dsminor' : ''}" style="left:${dsPct(v)}%">${lab}</span>`).join('');
    const groups = new Map();
    pmRows(m).forEach((x) => { const k = accKey(x.r); if (!groups.has(k)) groups.set(k, {a: x.r, rows: []}); groups.get(k).rows.push(x); });
    const rows = [...groups.values()].filter((g) => g.rows.length >= DS_MIN).map((g) => {
      const v = g.rows.map((x) => x.idx).sort((p, q) => p - q), inter = g.rows.map((x) => x.r.inter || 0).sort((p, q) => q - p), sum = inter.reduce((p, q) => p + q, 0);
      const q25 = dsQ(v, 0.25), q75 = dsQ(v, 0.75);
      return {a: g.a, n: v.length, p10: dsQ(v, 0.1), max: v[v.length - 1], q25, med: dsQ(v, 0.5), q75, p90: dsQ(v, 0.9), spread: Math.min(q75, 10) / Math.max(q25, 0.1), top3: sum ? (inter[0] + (inter[1] || 0) + (inter[2] || 0)) / sum : null};
    });
    const skipped = groups.size - rows.length;
    $('rn-ds-sub').textContent = `${cap(m.period.span)}: ${nf.format(rows.length)} účtů s aspoň ${DS_MIN} hodnocenými příspěvky${skipped ? `, ${nf.format(skipped)} s méně příspěvky nezobrazeno` : ''}. Rámeček je prostřední polovina příspěvků, čára 80 % příspěvků, svislá značka medián, 1× je obvyklý výkon účtu. Top 3 je podíl tří nejsilnějších příspěvků na interakcích účtu; řazení podle hitů proto počítá jen účty s aspoň ${DS_HITS} příspěvky.`;
    $('rn-ds-legend').innerHTML = m.stations.filter((st) => rows.some((r) => r.a.radio === st)).map((st) => `<span><i class="rn-dot" style="background:${stCol(m, st)}"></i>${esc(st)}</span>`).join('');
    if (!rows.length) { box.innerHTML = `<p class="rn-empty">V období nemá žádný účet aspoň ${DS_MIN} hodnocených příspěvků.</p>`; return; }
    const val = {wild: (r) => r.spread, calm: (r) => -r.spread, hits: (r) => r.top3}[sort];
    const pick = (sort === 'hits' ? rows.filter((r) => r.n >= DS_HITS && r.top3 != null) : rows).sort((p, q) => val(q) - val(p)), span = (a, b) => `left:${dsPct(a)}%;width:${Math.max(0.4, dsPct(b) - dsPct(a))}%`;
    if (!pick.length) { box.innerHTML = `<p class="rn-empty">V období nemá žádný účet aspoň ${DS_HITS} hodnocených příspěvků s interakcemi.</p>`; return; }
    box.innerHTML = pick.map((r, i) => `<button type="button" class="rn-dsrow" data-i="${i}" data-acc="${accKey(r.a)}" aria-current="${m.account === r.a.account && m.net === r.a.platform}" data-rank="${String(i + 1).padStart(2, '0')}" style="--c:${stCol(m, r.a.radio)}">
      <span class="rn-rname"><b>${esc(r.a.account)}</b><small>${esc(r.a.platform)} · ${nf.format(r.n)}</small></span>
      <span class="rn-dstrack"><i class="rn-dsone"></i><i class="rn-dswh" style="${span(r.p10, r.p90)}"></i><i class="rn-dsbox" style="${span(r.q25, r.q75)}"></i><i class="rn-dsmed" style="left:${dsPct(r.med)}%"></i></span>
      <span class="rn-dsval">${dsX(r.q25)} – ${dsX(r.q75)}</span><span class="rn-dsval">${r.top3 == null ? '—' : `${nf.format(Math.round(r.top3 * 100))} %`}</span></button>`).join('');
    const tip = $('rn-ds-tip'), hide = () => { tip.hidden = true; };
    hide();
    box.onpointerleave = hide;
    box.onpointermove = (e) => {
      const row = e.pointerType === 'mouse' && e.target.closest('.rn-dsrow');
      if (!row) { hide(); return; }
      const r = pick[+row.dataset.i], w = box.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(r.a.account)} · ${esc(r.a.platform)}</b><div>Medián: ${dsX(r.med)}</div><div>80 % příspěvků: ${dsX(r.p10)} – ${dsX(r.p90)}</div><div>Nejsilnější příspěvek: ${dsX(r.max)}</div><div>Hodnocené příspěvky: ${nf.format(r.n)}</div>`;
      tip.hidden = false;
      tip.style.left = `${Math.min(e.clientX - w.left + 14, w.width - tip.offsetWidth - 4)}px`;
      tip.style.top = `${e.clientY - w.top + 14}px`;
    };
    if (!Mo.changed) return;
    const bars = moAll('.rn-dsbox, .rn-dswh');
    moGo(bars, {scaleX: [0, 1], duration: 620, delay: moStag(14), ease: 'outQuart', onComplete: () => moClear(bars)});
  }

  // Struktura skupiny: plocha dlaždice je podíl účtu na celku, stanice drží své účty pohromadě
  const ST_MET = [['inter', 'Interakce'], ['posts', 'Příspěvky']], ST_HEAD = 22, ST_GAP = 3;
  function stSquarify(items, x, y, w, h) {
    const unit = (w * h) / items.reduce((s, t) => s + t.v, 0), area = (t) => t.v * unit, out = [];
    let i = 0;
    while (i < items.length) {
      const side = Math.min(w, h), row = [];
      let sum = 0, worst = Infinity, mx = 0, mn = Infinity;
      for (; i < items.length; i++) {
        const a = area(items[i]), s = sum + a, top = Math.max(mx, a), low = Math.min(mn, a), next = Math.max((side * side * top) / (s * s), (s * s) / (side * side * low));
        if (row.length && next > worst) break;
        row.push(items[i]); sum = s; worst = next; mx = top; mn = low;
      }
      const t = sum / side;
      let p = 0;
      row.forEach((it) => {
        const l = (area(it) / sum) * side;
        out.push(Object.assign({}, it, w >= h ? {x, y: y + p, w: t, h: l} : {x: x + p, y, w: l, h: t}));
        p += l;
      });
      if (w >= h) { x += t; w -= t; } else { y += t; h -= t; }
    }
    return out;
  }
  function renderStruct(m, key) {
    if (typeof window === 'undefined') return;
    const metric = ST_MET.some(([k]) => k === key) ? key : 'inter', noun = metric === 'inter' ? 'interakcí' : 'příspěvků', box = $('rn-st'), facts = $('rn-st-facts');
    $('rn-f-struct').innerHTML = segHtml('smet', ST_MET, metric);
    const all = m.accts.filter((a) => a.posts), rows = all.filter((a) => a[metric] > 0).map((a) => ({a, v: a[metric]})).sort((p, q) => q.v - p.v);
    const skipped = all.length - rows.length, total = rows.reduce((s, r) => s + r.v, 0), totI = all.reduce((s, a) => s + (a.inter || 0), 0), totP = all.reduce((s, a) => s + (a.posts || 0), 0);
    const pct = (v, t) => (t ? `${pf1.format((v / t) * 100)} %` : '—');
    $('rn-st-sub').textContent = `${cap(m.period.span)}: plocha je podíl účtu na ${metric === 'inter' ? 'interakcích' : 'příspěvcích'} ve výběru, barva stanice. Účty z různých sítí se sčítají přímo.${skipped ? ` ${nf.format(skipped)} účtů s nulovou hodnotou nezobrazeno.` : ''} Kliknutím vyberete účet.`;
    const stations = [...new Set(rows.map((r) => r.a.radio))];
    $('rn-st-legend').innerHTML = stations.map((st) => `<span><i class="rn-dot" style="background:${stCol(m, st)}"></i>${esc(st)}</span>`).join('');
    if (!rows.length) { facts.innerHTML = ''; box.innerHTML = '<p class="rn-empty">Ve výběru nejsou žádné účty s touto hodnotou.</p>'; box.style.height = 'auto'; return; }
    let cum = 0, half = 0;
    rows.some((r, i) => { cum += r.v; half = i + 1; return cum >= total / 2; });
    const top3 = rows.slice(0, 3).reduce((s, r) => s + r.v, 0);
    facts.innerHTML = [[`${nf.format(half)} z ${nf.format(rows.length)}`, `účtů dělá polovinu ${noun}`], [pct(rows[0].v, total), `má největší účet, ${rows[0].a.account} (${rows[0].a.platform})`], [pct(top3, total), `mají tři největší účty`]]
      .map(([v, lab]) => `<div><b>${esc(v)}</b><span>${esc(lab)}</span></div>`).join('');
    const W = box.clientWidth || 900, H = W < 600 ? 460 : 520;
    box.style.height = `${H}px`;
    const groups = stSquarify(stations.map((st) => ({st, list: rows.filter((r) => r.a.radio === st)})).map((g) => Object.assign(g, {v: g.list.reduce((s, r) => s + r.v, 0)})).sort((p, q) => q.v - p.v), 0, 0, W, H);
    const pos = (x, y, w, h) => `left:${(x / W) * 100}%;top:${(y / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%`, tiles = [];
    let html = '';
    groups.forEach((g) => {
      const head = stations.length > 1 && g.w > 80 && g.h > 70 ? ST_HEAD : 0, x = g.x + ST_GAP, y = g.y + ST_GAP + head, w = Math.max(1, g.w - ST_GAP * 2), h = Math.max(1, g.h - ST_GAP * 2 - head);
      if (head) html += `<span class="rn-sthead" style="${pos(x, g.y + ST_GAP, w, head)}">${esc(g.st)} · ${pct(g.v, total)}</span>`;
      stSquarify(g.list, x, y, w, h).forEach((t) => {
        const i = tiles.push(t) - 1, on = m.account === t.a.account && m.net === t.a.platform, full = t.w >= 92 && t.h >= 52, name = t.w >= 64 && t.h >= 24;
        html += `<button type="button" class="rn-sttile${name ? '' : ' rn-stbare'}" data-i="${i}" data-acc="${accKey(t.a)}" aria-current="${on}" aria-label="${esc(`${t.a.account}, ${t.a.platform}, ${pct(t.v, total)}`)}" style="${pos(t.x, t.y, t.w, t.h)};--st:${stCol(m, t.a.radio)}">${name ? `<b>${esc(t.a.account)}</b>` : ''}${full ? `<small>${esc(t.a.platform)}</small><small>${pct(t.v, total)}</small>` : ''}</button>`;
      });
    });
    box.innerHTML = `${html}<div class="rn-tip" id="rn-st-tip" hidden></div>`;
    const tip = $('rn-st-tip'), hide = () => { tip.hidden = true; };
    box.onpointerleave = hide;
    box.onpointermove = (e) => {
      const el = e.pointerType === 'mouse' && e.target.closest('.rn-sttile');
      if (!el) { hide(); return; }
      const t = tiles[+el.dataset.i], a = t.a, b = box.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(a.account)} · ${esc(a.platform)}</b><div>${esc(a.radio)}</div><div>Interakce: ${a.inter == null ? '—' : nf.format(a.inter)} (${pct(a.inter || 0, totI)})</div><div>Příspěvky: ${nf.format(a.posts)} (${pct(a.posts, totP)})</div>`;
      tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(e.clientX - b.left + 14, b.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.min(e.clientY - b.top + 14, H - tip.offsetHeight - 4)}px`;
    };
    if (!Mo.changed) return;
    const els = moAll('.rn-sttile, .rn-sthead');
    moGo(els, {opacity: [0, 1], scale: [0.96, 1], duration: 460, delay: moStag(9), ease: 'outQuart', onComplete: () => moClear(els)});
  }

  // Síť hashtagů: které hashtagy se objevují spolu. Názvy stanic a účtů spojují téměř vše, proto jdou skrýt
  const TN_MODES = [['clean', 'Bez názvů stanic'], ['all', 'Všechny hashtagy']], TN_MAX = 40, TN_LABELS = 18;
  const tnNorm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  function tagGraph(cur, base, mode) {
    const brand = new Set(['radio']);
    cur.forEach((r) => { brand.add(tnNorm(r.radio)); brand.add(tnNorm(r.account)); });
    // Stejný hashtag s diakritikou i bez ní je jeden uzel, jmenuje se podle častějšího tvaru
    const spell = new Map(), hide = (t) => mode !== 'all' && brand.has(tnNorm(t)), groups = new Map(), pairs = new Map();
    cur.forEach((r) => r.tags.forEach((t) => { const k = tnNorm(t) || t; if (!spell.has(k)) spell.set(k, new Map()); spell.get(k).set(t, (spell.get(k).get(t) || 0) + 1); }));
    const name = new Map([...spell.entries()].map(([k, v]) => [k, [...v.entries()].sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1))[0][0]]));
    cur.forEach((r) => {
      const list = [...new Set(r.tags.filter((t) => !hide(t)).map((t) => name.get(tnNorm(t) || t)))].sort();
      list.forEach((t, i) => {
        if (!groups.has(t)) groups.set(t, []);
        groups.get(t).push(r);
        list.slice(i + 1).forEach((o) => { const k = `${t}\n${o}`; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(r); });
      });
    });
    const links = [...pairs.entries()].filter(([, rs]) => rs.length >= 2).map(([k, rs]) => { const [source, target] = k.split('\n'); return {source, target, w: rs.length, idx: median(rs.map((r) => indexOf(r, base))), accts: new Set(rs.map((r) => r.account + '|' + r.platform)).size}; });
    const linked = new Set(links.flatMap((l) => [l.source, l.target]));
    const nodes = [...linked].map((tag) => {
      const rs = groups.get(tag), by = new Map();
      rs.forEach((r) => by.set(r.radio, (by.get(r.radio) || 0) + 1));
      const top = [...by.entries()].sort((p, q) => q[1] - p[1])[0];
      return {tag, n: rs.length, radio: top[0], accts: new Set(rs.map((r) => r.account + '|' + r.platform)).size, idx: median(rs.map((r) => indexOf(r, base)))};
    }).sort((p, q) => q.n - p.n || (p.tag < q.tag ? -1 : 1)).slice(0, TN_MAX);
    const kept = new Set(nodes.map((n) => n.tag)), shown = links.filter((l) => kept.has(l.source) && kept.has(l.target)).sort((p, q) => q.w - p.w), joined = new Set(shown.flatMap((l) => [l.source, l.target]));
    return {nodes: nodes.filter((n) => joined.has(n.tag)), links: shown, hiddenN: linked.size - joined.size};
  }
  function renderTagNet(m, mode0) {
    if (typeof window === 'undefined') return;
    const mode = TN_MODES.some(([k]) => k === mode0) ? mode0 : 'clean', box = $('rn-tn'), list = $('rn-tn-pairs');
    $('rn-f-tagnet').innerHTML = segHtml('tnet', TN_MODES, mode);
    const g = tagGraph(m.cur, m.base, mode), stations = [...new Set(m.cur.map((r) => r.radio))], without = stations.filter((st) => !m.cur.some((r) => r.radio === st && r.tags.length));
    $('rn-tn-sub').textContent = `Hashtag má ${nf.format(m.an.tagged)} z ${nf.format(m.counts.cur)} příspěvků ${m.period.span}${without.length ? `, žádný u: ${without.join(', ')}` : ''}. Síť proto popisuje jen účty, které hashtagy používají, a většinou jejich značky a pořady, ne témata celé skupiny. Spojené jsou hashtagy použité spolu aspoň dvakrát.${g.hiddenN ? ` Zobrazeno ${nf.format(g.nodes.length)} nejčastějších, ${nf.format(g.hiddenN)} dalších skryto.` : ''}`;
    $('rn-tn-legend').innerHTML = [...new Set(g.nodes.map((n) => n.radio))].map((st) => `<span><i class="rn-dot" style="background:${stCol(m, st)}"></i>${esc(st)}</span>`).join('') + (g.nodes.length ? '<span>Velikost: počet příspěvků</span><span>Čára: společné příspěvky</span>' : '');
    if (!g.nodes.length) { box.innerHTML = '<p class="rn-empty">V období nejsou dva hashtagy použité spolu aspoň dvakrát. Zkuste delší období nebo Všechny hashtagy.</p>'; box.style.height = 'auto'; list.innerHTML = ''; return; }
    const W = box.clientWidth || 900, small = W < 600, H = small ? 560 : 520, labels = small ? 9 : TN_LABELS, maxN = g.nodes[0].n, maxW = g.links[0].w, nodes = g.nodes.map((n) => Object.assign({}, n, {r: 5 + 13 * Math.sqrt(n.n / maxN)}));
    const links = g.links.map((l) => Object.assign({}, l));
    box.style.height = `${H}px`;
    if (typeof d3 === 'undefined') return;
    const sim = d3.forceSimulation(nodes).force('link', d3.forceLink(links).id((d) => d.tag).distance(small ? 42 : 70).strength((l) => 0.25 + 0.5 * (l.w / maxW))).force('push', d3.forceManyBody().strength(small ? -70 : -170)).force('hit', d3.forceCollide((d) => d.r + (small ? 7 : 10))).force('x', d3.forceX(W / 2).strength(small ? 0.12 : 0.07)).force('y', d3.forceY(H / 2).strength(small ? 0.05 : 0.09)).stop();
    for (let i = 0; i < 260; i++) {
      sim.tick();
      nodes.forEach((d) => { d.x = Math.max(d.r + 4, Math.min(W - d.r - 4, d.x)); d.y = Math.max(d.r + 4, Math.min(H - d.r - 16, d.y)); });
    }
    const anchor = (n) => (n.x < 70 ? ['start', n.x - n.r] : n.x > W - 70 ? ['end', n.x + n.r] : ['middle', n.x]);
    const near = new Map(nodes.map((n) => [n.tag, new Set([n.tag])]));
    links.forEach((l) => { near.get(l.source.tag).add(l.target.tag); near.get(l.target.tag).add(l.source.tag); });
    const edges = links.map((l) => `<line class="rn-tnedge" data-a="${esc(l.source.tag)}" data-b="${esc(l.target.tag)}" x1="${l.source.x.toFixed(1)}" y1="${l.source.y.toFixed(1)}" x2="${l.target.x.toFixed(1)}" y2="${l.target.y.toFixed(1)}" stroke-width="${(1 + 3 * (l.w / maxW)).toFixed(1)}"/>`).join('');
    const dots = nodes.map((n, i) => `<g class="rn-tnnode" data-i="${i}" tabindex="0" role="button" aria-label="${esc(`#${n.tag}, ${n.n} příspěvků, otevřít v seznamu`)}"><circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="12" class="rn-tnhit"/><circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}" fill="${stCol(m, n.radio)}"/>${i < labels ? `<text x="${anchor(n)[1].toFixed(1)}" y="${(n.y + n.r + 12).toFixed(1)}" text-anchor="${anchor(n)[0]}">#${esc(n.tag)}</text>` : ''}</g>`).join('');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Síť hashtagů používaných spolu">${edges}${dots}</svg><div class="rn-tip" id="rn-tn-tip" hidden></div>`;
    const tip = $('rn-tn-tip'), svg = box.querySelector('svg');
    const focus = (tag) => {
      svg.classList.toggle('rn-tnfocus', !!tag);
      box.querySelectorAll('.rn-tnnode').forEach((el) => el.classList.toggle('rn-tnon', !!tag && near.get(tag).has(nodes[+el.dataset.i].tag)));
      box.querySelectorAll('.rn-tnedge').forEach((el) => el.classList.toggle('rn-tnon', !!tag && (el.dataset.a === tag || el.dataset.b === tag)));
    };
    const open = (tag) => dash.setParams({page: 'obsah', sub: 'list', cq: tag, cN: FEED_STEP});
    box.onpointerleave = () => { tip.hidden = true; focus(''); };
    box.onpointermove = (e) => {
      const el = e.target.closest('.rn-tnnode');
      if (!el) { tip.hidden = true; focus(''); return; }
      const n = nodes[+el.dataset.i], b = box.getBoundingClientRect();
      focus(n.tag);
      tip.innerHTML = `<b>#${esc(n.tag)}</b><div>Příspěvky: ${nf.format(n.n)}</div><div>Účty: ${nf.format(n.accts)}</div><div>Převažuje: ${esc(n.radio)}</div><div>Výkon proti obvyklému: ${fmtX(n.idx)}</div>`;
      tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(e.clientX - b.left + 14, b.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.min(e.clientY - b.top + 14, H - tip.offsetHeight - 4)}px`;
    };
    box.onclick = (e) => { const el = e.target.closest('.rn-tnnode'); if (el) open(nodes[+el.dataset.i].tag); };
    box.onkeydown = (e) => { const el = e.target.closest('.rn-tnnode'); if (el && e.key === 'Enter') open(nodes[+el.dataset.i].tag); };
    list.innerHTML = `<table class="rn-table"><thead><tr><th>Dvojice hashtagů</th><th>Spolu</th><th>Účty</th><th>Výkon</th></tr></thead><tbody>${links.slice(0, 8).map((l) => `<tr><td>#${esc(l.source.tag)} + #${esc(l.target.tag)}</td><td>${nf.format(l.w)}×</td><td>${nf.format(l.accts)}</td><td>${fmtX(l.idx)}</td></tr>`).join('')}</tbody></table>`;
    if (!Mo.changed) return;
    const els = moAll('.rn-tnnode, .rn-tnedge');
    moGo(els, {opacity: [0, 1], duration: 420, delay: moStag(7), ease: 'outQuart', onComplete: () => moClear(els)});
  }

  // Anatomie hitu: hit je příspěvek s aspoň HIT_X násobkem obvyklého výkonu svého účtu a aspoň HIT_ABS interakcemi
  // (u účtu s mediánem 1 by jinak hitem byly 3 lajky). Matice typ × čas se počítá po sítích, protože obvyklý podíl hitů
  // se mezi sítěmi liší. Rámeček dostane jen buňka, u které je rozdíl větší než náhoda při tomto N a kterou nedělá
  // jeden účet nebo jeden měsíc: silná buňka bývá jinak jen jeden účet nebo jedna akce.
  const HIT_X = 3, HIT_ABS = 20, HIT_MIN = 20, HIT_Z = 2.58, HIT_SPREAD = 0.6;
  const HIT_SLOTS = [[0, 6], [6, 9], [9, 12], [12, 15], [15, 18], [18, 21], [21, 24]];
  const hitSlot = (h) => (h == null ? -1 : HIT_SLOTS.findIndex(([a, b]) => h >= a && h < b));
  const hitSlotName = (i) => `${HIT_SLOTS[i][0]}–${HIT_SLOTS[i][1]}`;
  const hitLow = (k, n, z = HIT_Z) => {  // spodní mez Wilsonova intervalu
    if (!n) return 0;
    const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), e = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return (c - e) / d;
  };
  // Porovnání času uvnitř stejného účtu, typu média a měsíce, nikoli proti
  // složení celé sítě. CMH skóre s korekcí kontinuity a konzervativním prahem
  // pro všechny prohlížené buňky; jde o observační screening, ne důkaz příčiny.
  function hitContrast(xs, mt, slot, comparisons) {
    const strata = new Map();
    xs.forEach((x) => {
      if (hitSlot(x.r.hour) < 0 || (mt != null && x.r.mt !== mt)) return;
      const key = [x.r.account, x.r.mt, x.r.date.slice(0, 7)].join('|');
      if (!strata.has(key)) strata.set(key, {a: 0, b: 0, c: 0, d: 0});
      const g = strata.get(key), exposed = hitSlot(x.r.hour) === slot;
      const hit = x.idx >= HIT_X && x.r.inter >= HIT_ABS;
      g[exposed ? (hit ? 'a' : 'b') : (hit ? 'c' : 'd')]++;
    });
    let score = 0, variance = 0, expected = 0, observed = 0, n = 0, referenceN = 0, pooledExpected = 0;
    strata.forEach(({a, b, c, d}) => {
      const exposed = a + b, reference = c + d, total = exposed + reference;
      if (!exposed || !reference) return;
      const e = exposed * (a + c) / total;
      score += a - e;
      variance += exposed * reference * (a + c) * (b + d) / (total * total * (total - 1));
      pooledExpected += e; expected += exposed * c / reference; observed += a;
      n += exposed; referenceN += reference;
    });
    const threshold = Math.sqrt(2 * Math.log(2 * Math.max(1, comparisons) / 0.01));
    const z = variance > 0 ? Math.max(0, (score - 0.5) / Math.sqrt(variance)) : null;
    return {comparisonN: n, referenceN, adjustedLift: expected > 0 ? observed / expected : null,
      difference: n ? (observed - expected) / n : null, z, threshold,
      screened: n >= HIT_MIN && referenceN >= HIT_MIN && pooledExpected >= 5
        && n - pooledExpected >= 5 && z != null && z > threshold};
  }
  function hitStats(rows, base, dataDay) {
    const ev = rows.filter((r) => dayDiff(dataDay, r.date) >= MIN_AGE).map((r) => ({r, idx: indexOf(r, base)})).filter((x) => x.idx != null);
    const isHit = (x) => x.idx >= HIT_X && x.r.inter >= HIT_ABS;
    const hits = ev.filter(isHit), tot = sum(ev.map((x) => x.r.inter)), hitI = sum(hits.map((x) => x.r.inter));
    const tally = (xs) => { const k = xs.filter(isHit).length; return {n: xs.length, hits: k, rate: xs.length ? k / xs.length : null}; };
    const groups = (xs, f) => { const g = new Map(); xs.forEach((x) => g.set(f(x), (g.get(f(x)) || 0) + 1)); return g; };
    const mon = (x) => x.r.date.slice(0, 7), acc = (x) => x.r.account, topShare = (g, n) => Math.max(...g.values()) / n;
    const nets = [...new Set(ev.map((x) => x.r.platform))].map((net) => [net, ev.filter((x) => x.r.platform === net)]).sort((a, b) => b[1].length - a[1].length);
    const comparisons = nets.reduce((n, [, xs]) => n + (1 + [...new Set(xs.map((x) => x.r.mt))]
      .filter((mt) => xs.filter((x) => x.r.mt === mt).length >= HIT_MIN).length) * HIT_SLOTS.length, 0);
    const best = [];
    const panels = nets.map(([net, xs]) => {
      const all = tally(xs), manyA = groups(xs, acc).size >= 3, manyM = groups(xs, mon).size >= 3, cell = (ys, mt, s) => {
        const c = tally(ys), accs = ys.length ? groups(ys, acc) : new Map();
        if (c.n < HIT_MIN) return {n: c.n, hits: c.hits, rate: null, lift: null, sure: false, accs: accs.size};
        const broad = (!manyA || topShare(accs, c.n) <= HIT_SPREAD) && (!manyM || topShare(groups(ys, mon), c.n) <= HIT_SPREAD);
        const contrast = hitContrast(xs, mt, s, comparisons);
        const out = Object.assign(c, contrast, {lift: all.rate ? c.rate / all.rate : null, accs: accs.size,
          sure: mt != null && broad && contrast.screened});
        if (out.sure) best.push(Object.assign({net, mt, slot: s, n: c.n, hits: c.hits, rate: c.rate, lift: out.lift, accs: accs.size}, contrast));
        return out;
      };
      const mts = [...new Set(xs.map((x) => x.r.mt))].map((mt) => [mt, xs.filter((x) => x.r.mt === mt)]).filter(([, ys]) => ys.length >= HIT_MIN).sort((a, b) => b[1].length - a[1].length);
      const types = mts.map(([mt, ys]) => ({mt, all: tally(ys), cells: HIT_SLOTS.map((_, s) => cell(ys.filter((x) => hitSlot(x.r.hour) === s), mt, s))}));
      const slots = HIT_SLOTS.map((_, s) => cell(xs.filter((x) => hitSlot(x.r.hour) === s), null, s));
      return Object.assign({net, types, slots}, all);
    });
    best.sort((a, b) => b.difference - a.difference || b.n - a.n);
    return {n: ev.length, hits: hits.length, rate: ev.length ? hits.length / ev.length : null, interShare: tot ? hitI / tot : null, panels, best,
      top: [...hits].sort((a, b) => b.r.inter - a.r.inter)};
  }
  const HIT = {sel: '', top: []};
  function hitDraw() {
    const [net, mt, s] = HIT.sel ? HIT.sel.split('|') : [], slot = Number(s);
    const rows = HIT.sel ? HIT.top.filter((x) => x.r.platform === net && x.r.mt === mt && hitSlot(x.r.hour) === slot) : HIT.top;
    const seen = new Set(), list = rows.filter((x) => !seen.has(x.r.title) && seen.add(x.r.title)).slice(0, 6);
    $('rn-hit-lt').textContent = HIT.sel ? `Hity: ${net} · ${MT[mt] || mt} · ${hitSlotName(slot)} h` : 'Nejsilnější hity';
    $('rn-hit-top').innerHTML = list.map((x) => `<button type="button" class="rn-pmrow" data-pm="${esc(x.r.key)}" style="--c:${NET_COL[x.r.platform] || 'var(--cyan)'}"><span><b>${esc(x.r.title)}</b><small>${esc(x.r.account)} · ${esc(x.r.platform)} · ${dShort(x.r.date)} · ${fmtX(x.idx)} obvyklého</small></span><em>${fmtN(x.r.inter)}</em></button>`).join('') || '<p class="rn-empty">V této kombinaci žádný hit není.</p>';
    document.querySelectorAll('[data-hit]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.hit === HIT.sel)));
  }
  function renderHit(m) {
    if (typeof window === 'undefined') return;
    const S = hitStats(m.scoped, m.base, m.dataDay), box = $('rn-hit');
    const pc = (v) => (v == null ? '—' : `${Math.round(v * 100)}`);
    $('rn-hit-sub').textContent = `Hit je příspěvek s aspoň ${HIT_X}× obvyklým výkonem svého účtu a aspoň ${HIT_ABS} interakcemi. Bere se vše od ${dShort(m.firstDay)}, bez ohledu na zvolené období, kromě příspěvků mladších ${MIN_AGE} dnů. Čísla v matici jsou procenta hitů. Rámeček porovnává čas uvnitř stejného účtu, typu a měsíce a zohledňuje počet buněk; nejde o důkaz příčiny. Prokazatelně placené příspěvky se nehodnotí; u neznámé distribuce není organika ověřená.`;
    HIT.top = S.top;
    if (!S.n) {
      $('rn-hit-bars').innerHTML = ''; $('rn-hit-key').innerHTML = ''; $('rn-hit-best').innerHTML = ''; $('rn-hit-top').innerHTML = '';
      box.innerHTML = '<p class="rn-empty">Pro tento výběr nejsou hodnocené příspěvky.</p>'; return;
    }
    const bar = (l, v, t) => `<div class="rn-hitbar"><span>${l}</span><div><i style="width:${(v || 0) * 100}%"></i></div><b>${t}</b></div>`;
    $('rn-hit-bars').innerHTML = bar('Příspěvky', S.rate, fmtPct(S.rate)) + bar('Interakce', S.interShare, fmtPct(S.interShare));
    const keys = new Set(), title = (where, c) => `${where}: ${c.rate == null ? `málo dat, jen ${c.n} příspěvků` : `${pc(c.rate)} % hitů, ${c.hits} z ${c.n}${c.accs ? `, ${c.accs} ${c.accs === 1 ? 'účet' : c.accs < 5 ? 'účty' : 'účtů'}` : ''}`}`;
    box.innerHTML = S.panels.map((P) => {
      const head = `<span></span>${HIT_SLOTS.map((_, i) => `<span>${hitSlotName(i)}</span>`).join('')}<span>vše</span>`;
      const rows = P.types.map((t) => `<span data-l>${esc(MT[t.mt] || t.mt)}</span>${t.cells.map((c, s) => {
        const where = `${P.net} · ${MT[t.mt] || t.mt} · ${hitSlotName(s)} h`, label = title(where, c);
        if (c.rate == null) return `<i data-tip="${esc(label)}" aria-label="${esc(label)}"></i>`;
        const key = `${P.net}|${t.mt}|${s}`; keys.add(key);
        return `<button type="button" data-hit="${esc(key)}" data-tip="${esc(label)}" aria-label="${esc(label)}" aria-pressed="false"${c.sure ? ' data-sure' : ''} style="background:${heatColor(c.lift)}">${pc(c.rate)}</button>`;
      }).join('')}<span data-t title="${esc(title(P.net + ' · ' + (MT[t.mt] || t.mt), t.all))}">${pc(t.all.rate)}</span>`).join('');
      const foot = `<span data-l>Vše</span>${P.slots.map((c) => `<span data-t>${c.rate == null ? '·' : pc(c.rate)}</span>`).join('')}<span data-t>${pc(P.rate)}</span>`;
      return `<div class="rn-hitpanel"><h3><i class="rn-dot" style="background:${NET_COL[P.net] || 'var(--muted)'}"></i>${esc(P.net)}<small>${pc(P.rate)} % hitů z ${nf.format(P.n)} příspěvků</small></h3><div class="rn-hit" role="group" aria-label="Podíl hitů podle typu obsahu a času, ${esc(P.net)}">${head}${rows}${foot}</div></div>`;
    }).join('') + '<div class="rn-tip" id="rn-hit-tip" hidden></div>';
    if (!keys.has(HIT.sel)) HIT.sel = '';
    $('rn-hit-key').innerHTML = `<span>míň hitů, než je na síti běžné<i data-g></i>víc hitů</span><span><i data-s></i>rámeček: orientační rozdíl po srovnání účtu, typu a měsíce; ověřit experimentem</span><span><i data-e></i>méně než ${HIT_MIN} příspěvků</span>`;
    $('rn-hit-best').innerHTML = S.best.slice(0, 5).map((b) => `<button type="button" class="rn-hitcombo" data-hit="${esc(`${b.net}|${b.mt}|${b.slot}`)}" aria-pressed="false"><span>${esc(MT[b.mt] || b.mt)} · ${hitSlotName(b.slot)} h<small>${esc(b.net)} · ${pc(b.rate)} % hitů, ${b.hits} z ${b.n}, účtů ${b.accs}</small></span><em>${b.adjustedLift == null ? 'nad referencí' : fmtX(b.adjustedLift)}</em></button>`).join('') || '<p class="rn-empty">Žádná kombinace neprošla stratifikovaným screeningem.</p>';
    hitDraw();
    const tip = $('rn-hit-tip'), hide = () => { tip.hidden = true; };
    box.onpointerleave = hide;
    box.onpointermove = (e) => {
      const el = e.pointerType === 'mouse' && e.target.closest('[data-tip]');
      if (!el) { hide(); return; }
      const b = box.getBoundingClientRect();
      tip.textContent = el.dataset.tip; tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(e.clientX - b.left + 14, b.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.max(4, e.clientY - b.top - tip.offsetHeight - 10)}px`;
    };
    if (!Mo.changed) return;
    const bars = moAll('.rn-hitbar i'), cells = moAll('.rn-hit > button, .rn-hit > i');
    moGo(bars, {scaleX: [0, 1], duration: 700, delay: moStag(120), ease: 'outQuart', onComplete: () => moClear(bars)});
    moGo(cells, {opacity: [0, 1], duration: 320, delay: moStag(4), ease: 'outQuart', onComplete: () => moClear(cells)});
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-hit]') : null;
    if (!b) return;
    HIT.sel = HIT.sel === b.dataset.hit ? '' : b.dataset.hit;
    hitDraw();
  });

  // Témata a zabarvení: tagy z textu příspěvků. Vzorek má hity a běžné příspěvky 1 : 1, takže podíl hitů v něm není šance
  // na hit; platí jen poměr šancí. Počítá se Mantel-Haenszel uvnitř stejného účtu, sítě a typu obsahu, aby rozdíl nebyl
  // jen tím, kdo a v jakém formátu tag používá. Tagů je přes 30, proto přísnější interval (z = 3,1, asi 99,8 %).
  const TAG_DIMS = [['tema', 'Téma'], ['zab', 'Zabarvení'], ['spou', 'Spouštěč'], ['cta', 'Výzva']];
  const TAG_Z = 3.1, TAG_MIN = 20, TAG_PAIR = 30, TAG_SMALL = 500, TAG_AX = Math.log(4);
  const tagScope = (rows, m) => rows.filter((e) => (!m.station || e.radio === m.station) && (!m.net || e.net === m.net) && (!m.account || e.acc === m.account));
  function tagOdds(rows, has) {
    const st = new Map();
    rows.forEach((e) => { const k = `${e.acc}|${e.net}|${e.mt}`; if (st.has(k)) st.get(k).push(e); else st.set(k, [e]); });
    let R = 0, S = 0, PR = 0, PS = 0, QR = 0, QS = 0;
    st.forEach((g) => {
      let a = 0, b = 0, c = 0, d = 0;
      g.forEach((e) => { if (e.hit) { if (has(e)) a++; else c++; } else if (has(e)) b++; else d++; });
      const n = g.length, r = a * d / n, s = b * c / n, p = (a + d) / n, q = (b + c) / n;
      R += r; S += s; PR += p * r; PS += p * s; QR += q * r; QS += q * s;
    });
    if (!R || !S) return null;
    const or = R / S, se = Math.sqrt(PR / (2 * R * R) + (PS + QR) / (2 * R * S) + QS / (2 * S * S));
    return {or, lo: Math.exp(Math.log(or) - TAG_Z * se), hi: Math.exp(Math.log(or) + TAG_Z * se)};
  }
  function tagStats(rows) {
    const hits = rows.filter((e) => e.hit).length;
    const dims = TAG_DIMS.map(([k, label]) => {
      const all = [...new Set(rows.map((e) => e[k]))].map((v) => {
        const xs = rows.filter((e) => e[k] === v), h = xs.filter((e) => e.hit).length;
        const o = xs.length >= TAG_MIN ? tagOdds(rows, (e) => e[k] === v) : null;
        return Object.assign({k, v, n: xs.length, hits: h, plain: xs.length - h, or: null, lo: null, hi: null, sure: false}, o || {}, o ? {sure: o.lo > 1 || o.hi < 1} : {});
      });
      return {k, label, tags: all.filter((t) => t.or != null).sort((a, b) => b.or - a.or), few: all.filter((t) => t.or == null).length};
    });
    const pairs = new Map();
    rows.forEach((e) => { const k = `${e.zab}|${e.spou}`, c = pairs.get(k) || {zab: e.zab, spou: e.spou, n: 0, hits: 0}; c.n++; if (e.hit) c.hits++; pairs.set(k, c); });
    return {n: rows.length, hits, dims, pairs: [...pairs.values()].filter((c) => c.n >= TAG_PAIR).map((c) => Object.assign(c, {rate: c.hits / c.n})).sort((a, b) => b.rate - a.rate || b.n - a.n)};
  }
  function tagMatrix(rows, k) {
    const st = [...new Set(rows.map((e) => e.radio))].map((radio) => {
      const xs = rows.filter((e) => e.radio === radio), hits = xs.filter((e) => e.hit).length;
      return {radio, n: xs.length, hits, rate: hits / xs.length, xs};
    }).sort((a, b) => b.n - a.n);
    const vals = [...new Set(rows.map((e) => e[k]))].map((v) => [v, rows.filter((e) => e[k] === v).length]).sort((a, b) => b[1] - a[1]).map(([v]) => v);
    return {st: st.map(({radio, n, hits, rate}) => ({radio, n, hits, rate})), rows: vals.map((v) => ({v, cells: st.map((s) => {
      const xs = s.xs.filter((e) => e[k] === v), h = xs.filter((e) => e.hit).length, n = xs.length;
      if (n < TAG_MIN) return {radio: s.radio, n, hits: h, rate: null, lift: null, sure: false};
      return {radio: s.radio, n, hits: h, rate: h / n, lift: s.rate ? (h / n) / s.rate : null, sure: hitLow(h, n, TAG_Z) > s.rate || hitLow(n - h, n, TAG_Z) > 1 - s.rate};
    })}))};
  }
  const TONE = {sel: '', rows: [], posts: new Map()};
  const tonePick = (sel, rows) => {
    const [kind, a, b] = sel.split('|');
    if (kind === 'pair') return {name: `${cap(a)} + ${b}`, rows: rows.filter((e) => e.zab === a && e.spou === b)};
    return {name: b ? `${cap(a)} · ${b}` : cap(a), rows: rows.filter((e) => e[kind] === a && (!b || e.radio === b))};
  };
  function toneDraw() {
    const pick = TONE.sel ? tonePick(TONE.sel, TONE.rows) : {name: '', rows: TONE.rows};
    const seen = new Set(), take = (hit) => pick.rows.filter((e) => Boolean(e.hit) === hit).map((e) => TONE.posts.get(e.url)).filter((r) => r && !seen.has(r.title) && seen.add(r.title)).sort((a, b) => b.inter - a.inter).slice(0, 3);
    const row = (r, lab) => `<button type="button" class="rn-pmrow" data-pm="${esc(r.key)}" style="--c:${NET_COL[r.platform] || 'var(--cyan)'}"><span><b>${esc(r.title)}</b><small>${esc(lab)} · ${esc(r.account)} · ${esc(r.platform)} · ${dShort(r.date)}</small></span><em>${fmtN(r.inter)}</em></button>`;
    const list = take(true).map((r) => row(r, 'hit')).concat(take(false).map((r) => row(r, 'běžný')));
    $('rn-tone-lt').textContent = TONE.sel ? `Příklady: ${pick.name}` : 'Příklady ze vzorku';
    $('rn-tone-ex').innerHTML = list.join('') || '<p class="rn-empty">Příspěvky k tomuto výběru už v dashboardu nejsou.</p>';
    document.querySelectorAll('[data-tone]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tone === TONE.sel)));
  }
  function renderTone(m, mat0) {
    if (typeof window === 'undefined') return;
    let res = null;
    try { res = dash.data('tagy'); } catch (e) { res = null; }
    const ids = ['rn-tone-sum', 'rn-tone-forest', 'rn-tone-key', 'rn-tone-mat', 'rn-tone-pairs', 'rn-tone-ex', 'rn-f-tone'];
    const rows = res && res.status === 'ok' && Array.isArray(res.data) ? tagScope(res.data, m) : [];
    TONE.rows = rows; TONE.posts = new Map(m.scoped.map((r) => [r.key, r]));
    $('rn-tone-note').textContent = 'Tagy vycházejí z prvních 120–150 znaků textu, bez obrazu a videa, a dal je jeden tagovač (Claude). Ukazují souvislost, ne příčinu. U soutěží může interakce zvyšovat i to, že komentář bývá podmínkou účasti. Cílové skupiny stanic v datech zatím nejsou, takže rozdíly mezi stanicemi nejsou vysvětlením proč.';
    if (rows.length < TAG_MIN) {
      ids.forEach((id) => { $(id).innerHTML = ''; });
      $('rn-tone-lt').textContent = 'Příklady'; $('rn-tone-msub').textContent = '';
      $('rn-tone-sub').textContent = rows.length ? `Pro tento výběr je otagováno jen ${nf.format(rows.length)} příspěvků.` : 'Pro tento výběr nejsou otagované příspěvky.';
      return;
    }
    const S = tagStats(rows), mat = TAG_DIMS.some(([k]) => k === mat0) ? mat0 : 'tema', M = tagMatrix(rows, mat);
    $('rn-tone-sub').textContent = `Otagovaný vzorek ${nf.format(S.n)} příspěvků z 3. 11. 2026: ${nf.format(S.hits)} hitů a ${nf.format(S.n - S.hits)} běžných. Vzorek se neřídí zvoleným obdobím, jen výběrem stanice, sítě a účtu. Poměr říká, kolikrát je tag častější u hitů než u běžných příspěvků stejného účtu a typu obsahu.${S.n < TAG_SMALL ? ' Malý výběr: i výrazný rozdíl ber jen jako tip k ověření.' : ''}`;
    const sure = S.dims.flatMap((d) => d.tags.filter((t) => t.sure)), line = (xs) => (xs.length ? xs.map((t) => `${esc(cap(t.v))} ${pf1.format(t.or)}×`).join(', ') : 'V tomto výběru nic, co by nebylo možné přičíst náhodě.');
    $('rn-tone-sum').innerHTML = `<div><h3>Častěji u hitů</h3>${line(sure.filter((t) => t.or > 1).sort((a, b) => b.or - a.or))}</div><div><h3>Častěji u běžných příspěvků</h3>${line(sure.filter((t) => t.or < 1).sort((a, b) => a.or - b.or))}</div>`;
    const x = (v) => Math.max(0, Math.min(100, (Math.log(v) + TAG_AX) / (2 * TAG_AX) * 100));
    $('rn-tone-forest').innerHTML = S.dims.map((d) => `<div><h3>${d.label}</h3>${d.tags.map((t) => {
      const dir = !t.sure ? '' : t.or > 1 ? 'up' : 'down', lab = `${cap(t.v)}: poměr ${pf1.format(t.or)}×, interval ${t.lo.toFixed(2).replace('.', ',')}–${t.hi.toFixed(2).replace('.', ',')}, ${t.hits} hitů a ${t.plain} běžných${t.sure ? '' : ', může být náhoda'}`;
      return `<button type="button" class="rn-torow" data-tone="${esc(`${t.k}|${t.v}`)}" aria-pressed="false" aria-label="${esc(lab)}" title="${esc(lab)}"${t.sure ? ' data-sure' : ''}><span>${esc(cap(t.v))}</span><span class="rn-totrack"${dir ? ` data-d="${dir}"` : ''}><i style="left:${x(t.lo)}%;width:${Math.max(0, x(t.hi) - x(t.lo))}%"></i><em style="left:${x(t.or)}%"></em></span><b>${pf1.format(t.or)}×</b><small>${t.hits} : ${t.plain}</small></button>`;
    }).join('')}${d.few ? `<p class="rn-sub">Dalších ${d.few} tagů má méně než ${TAG_MIN} příspěvků.</p>` : ''}</div>`).join('');
    $('rn-tone-key').innerHTML = '<span><i data-o></i>interval nezahrnuje neutrální hodnotu; orientační souvislost</span><span><i data-h></i>může být náhoda</span><span>svislá čára = bez rozdílu, osa 0,25× až 4×, vodorovná úsečka = interval spolehlivosti, čísla vpravo = hity : běžné</span>';
    $('rn-f-tone').innerHTML = segHtml('tmat', TAG_DIMS.map(([k, l]) => [k, l]), mat);
    $('rn-tone-msub').textContent = 'Podíl hitů ve vzorku, barva proti běžnému podílu stejné stanice. Rámeček: interval nezahrnuje neutrální hodnotu; orientační souvislost. Šrafování: méně než ' + TAG_MIN + ' příspěvků. Klik ukáže příklady.';
    const cols = M.st.length;
    $('rn-tone-mat').innerHTML = `<div class="rn-tomat" style="grid-template-columns:150px repeat(${cols}, minmax(64px, 1fr))"><span></span>${M.st.map((s) => `<span title="${esc(s.radio)}: ${s.hits} hitů z ${s.n}">${esc(s.radio)}</span>`).join('')}${M.rows.map((r) => `<span data-l>${esc(cap(r.v))}</span>${r.cells.map((c) => {
      const lab = `${cap(r.v)} · ${c.radio}: ${c.rate == null ? `málo dat, jen ${c.n} příspěvků` : `${Math.round(c.rate * 100)} % hitů, ${c.hits} z ${c.n}`}`;
      if (c.rate == null) return `<i title="${esc(lab)}" aria-label="${esc(lab)}"></i>`;
      return `<button type="button" data-tone="${esc(`${mat}|${r.v}|${c.radio}`)}" aria-pressed="false" title="${esc(lab)}" aria-label="${esc(lab)}"${c.sure ? ' data-sure' : ''} style="background:${heatColor(c.lift)}">${Math.round(c.rate * 100)}</button>`;
    }).join('')}`).join('')}</div>`;
    $('rn-tone-pairs').innerHTML = S.pairs.slice(0, 6).map((c) => `<button type="button" class="rn-hitcombo" data-tone="${esc(`pair|${c.zab}|${c.spou}`)}" aria-pressed="false"><span>${esc(cap(c.zab))} + ${esc(c.spou)}<small>${c.hits} hitů z ${c.n} příspěvků, hypotéza</small></span><em>${Math.round(c.rate * 100)} %</em></button>`).join('') || '<p class="rn-empty">Žádná kombinace nemá aspoň ' + TAG_PAIR + ' příspěvků.</p>';
    const keys = new Set([...document.querySelectorAll('[data-tone]')].map((b) => b.dataset.tone));
    if (!keys.has(TONE.sel)) TONE.sel = '';
    toneDraw();
    if (!Mo.changed) return;
    const els = moAll('.rn-torow, .rn-tomat > button, .rn-tomat > i');
    moGo(els, {opacity: [0, 1], duration: 320, delay: moStag(5), ease: 'outQuart', onComplete: () => moClear(els)});
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-tone]') : null;
    if (!b) return;
    TONE.sel = TONE.sel === b.dataset.tone ? '' : b.dataset.tone;
    toneDraw();
  });

  // Stejný obsah: stejná stanice, stejný začátek textu, Facebook i Instagram do SAME_DAYS dní. Porovnává se výkon proti
  // obvyklému na každé síti, ne interakce: publika sítí jsou různě velká. Když text běží na více účtech, bere se medián sítě,
  // jinak by vyhrávala síť, kde stanice dala příspěvek na víc účtů.
  const SAME_DAYS = 7, SAME_LEN = 25, SAME_KEY = 40, SAME_X = 2, SAME_N = 20;
  const sameKey = (t) => String(t || '').replace(/https?:\/\/\S+|#\S+/g, ' ').replace(/\s+/g, ' ').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trim().slice(0, SAME_KEY);
  function sameStats(rows, base, dataDay) {
    const g = new Map();
    rows.forEach((r) => {
      if (r.platform !== 'Facebook' && r.platform !== 'Instagram') return;
      if (dayDiff(dataDay, r.date) < MIN_AGE) return;
      const idx = indexOf(r, base), k = sameKey(r.title);
      if (idx == null || k.length < SAME_LEN) return;
      const id = `${r.radio}|${k}`;
      if (!g.has(id)) g.set(id, []);
      g.get(id).push({r, idx});
    });
    const sets = [];
    g.forEach((all) => {
      const xs = all.slice().sort((a, b) => a.r.date.localeCompare(b.r.date));
      for (let i = 0; i < xs.length;) {
        const from = xs[i].r.date, c = [];
        while (i < xs.length && dayDiff(xs[i].r.date, from) <= SAME_DAYS) c.push(xs[i++]);
        const fb = c.filter((x) => x.r.platform === 'Facebook'), ig = c.filter((x) => x.r.platform === 'Instagram');
        if (!fb.length || !ig.length) continue;
        const fi = median(fb.map((x) => x.idx)), ii = median(ig.map((x) => x.idx)), mts = new Set(c.map((x) => x.r.mt));
        const top = (ys) => ys.reduce((a, b) => (b.idx > a.idx ? b : a));
        sets.push({radio: c[0].r.radio, mt: mts.size === 1 ? c[0].r.mt : '', fi, ii, win: ii > fi && ii >= SAME_X * fi && top(ig).r.inter >= HIT_ABS ? 'ig' : fi > ii && fi >= SAME_X * ii && top(fb).r.inter >= HIT_ABS ? 'fb' : '', fbTop: top(fb), igTop: top(ig)});
      }
    });
    const tally = (k, xs) => {
      const ig = xs.filter((x) => x.win === 'ig').length, fb = xs.filter((x) => x.win === 'fb').length, dec = ig + fb;
      return {k, n: xs.length, ig, fb, even: xs.length - dec, sure: dec >= SAME_N && hitLow(Math.max(ig, fb), dec) > 0.5};
    };
    const by = (f) => [...new Set(sets.map(f))].filter(Boolean).map((k) => tally(k, sets.filter((x) => f(x) === k))).filter((t) => t.n >= SAME_N).sort((a, b) => b.n - a.n);
    const list = (side, top) => sets.filter((x) => x.win === side).sort((a, b) => b[top].r.inter - a[top].r.inter).slice(0, 5);
    return {n: sets.length, all: tally('Všechno', sets), stations: by((x) => x.radio), types: by((x) => x.mt), ig: list('ig', 'igTop'), fb: list('fb', 'fbTop')};
  }
  function renderSame(m) {
    if (typeof window === 'undefined') return;
    const clear = (t) => { ['rn-same-bars', 'rn-same-key', 'rn-same-ig', 'rn-same-fb'].forEach((id) => { $(id).innerHTML = ''; }); $('rn-same-sub').textContent = t; };
    if (m.net) { clear('Stránka porovnává Facebook a Instagram, proto potřebuje výběr všech sítí.'); return; }
    const S = sameStats(m.scoped, m.base, m.dataDay), pc = (k, n) => `${Math.round(k / n * 100)} %`;
    if (S.n < SAME_N) { clear(`Pro tento výběr je stejný obsah na obou sítích jen ${nf.format(S.n)}×, což na srovnání nestačí.`); return; }
    const fbc = NET_COL.Facebook || 'var(--pos)', igc = NET_COL.Instagram || 'var(--neg)';
    $('rn-same-sub').textContent = `${nf.format(S.n)} případů, kdy stanice dala stejný text na Facebook i Instagram do ${SAME_DAYS} dní. Bere se vše od ${dShort(m.firstDay)}, bez ohledu na zvolené období. Síť vede, když má aspoň ${SAME_X}× vyšší výkon proti svému obvyklému příspěvku a její nejsilnější příspěvek má aspoň ${HIT_ABS} interakcí.`;
    const row = (t, name) => `<div class="rn-samerow"${t.sure ? ' data-sure' : ''} title="${esc(`${name}: Instagram vede ${t.ig}×, Facebook ${t.fb}×, bez jasného rozdílu ${t.even}×${t.sure ? ', orientační interval převahy nad 50 %' : ''}`)}"><span>${esc(name)}</span><span class="rn-samebar"><i style="flex:${t.ig || 0.001};background:${igc}"></i><i style="flex:${t.even || 0.001};background:var(--mid)"></i><i style="flex:${t.fb || 0.001};background:${fbc}"></i></span><small>IG ${pc(t.ig, t.n)} · FB ${pc(t.fb, t.n)} · ${nf.format(t.n)}</small></div>`;
    const block = (h, xs, f) => (xs.length ? `<div><h3>${h}</h3>${xs.map((t) => row(t, f(t.k))).join('')}</div>` : '');
    $('rn-same-bars').innerHTML = row(S.all, 'Vše') + block('Podle stanice', S.stations, (k) => k) + block('Podle typu obsahu', S.types, (k) => MT[k] || k);
    $('rn-same-key').innerHTML = `<span><i data-c style="background:${igc}"></i>vede Instagram</span><span><i data-c style="background:var(--mid)"></i>bez jasného rozdílu</span><span><i data-c style="background:${fbc}"></i>vede Facebook</span><span>tučně: interval převahy nad 50 %, nikoli důkaz příčiny</span>`;
    const same = (v) => (v >= 100 ? `${nf.format(Math.round(v))}×` : fmtX(v));
    const item = (x, top) => { const r = x[top].r; return `<button type="button" class="rn-pmrow" data-pm="${esc(r.key)}"><span><b>${esc(r.title)}</b><small>${esc(x.radio)} · ${dShort(r.date)} · ${fmtN(r.inter)} interakcí</small></span><em>IG ${same(x.ii)} · FB ${same(x.fi)}</em></button>`; };
    const none = '<p class="rn-empty">Žádný jasný rozdíl.</p>';
    $('rn-same-ig').innerHTML = S.ig.map((x) => item(x, 'igTop')).join('') || none;
    $('rn-same-fb').innerHTML = S.fb.map((x) => item(x, 'fbTop')).join('') || none;
    if (!Mo.changed) return;
    const els = moAll('.rn-samebar i');
    moGo(els, {opacity: [0, 1], duration: 420, delay: moStag(10), ease: 'outQuart', onComplete: () => moClear(els)});
  }

  // Kalendář výkonu: každý den jedna buňka. Výkon je medián výkonu proti obvyklému u příspěvků dne; méně než KV_MIN
  // hodnocených příspěvků je málo a buňka zůstane šrafovaná, jinak by den určil jeden příspěvek. Týdny začínají pondělím.
  const KV_MIN = 3, KV_MET = [['idx', 'Výkon'], ['inter', 'Interakce'], ['posts', 'Příspěvky']];
  const kvDow = (d) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7;
  // end = poslední celý den dat (neúplný den exportu se do kalendáře nekreslí); stáří příspěvků se měří od dataDay
  function kvStats(rows, base, dataDay, end = dataDay) {
    const map = new Map();
    rows.forEach((r) => {
      if (r.date > end) return;
      if (!map.has(r.date)) map.set(r.date, {date: r.date, posts: 0, inter: 0, idxs: [], rows: []});
      const d = map.get(r.date), v = dayDiff(dataDay, r.date) >= MIN_AGE ? indexOf(r, base) : null;
      d.posts++; d.inter += r.inter || 0; d.rows.push(r);
      if (v != null) d.idxs.push(v);
    });
    if (!map.size) return {days: [], weeks: [], max: {idx: 0, inter: 0, posts: 0}};
    const days = [...map.values()].map((d) => Object.assign(d, {idx: d.idxs.length >= KV_MIN ? median(d.idxs) : null, rated: d.idxs.length, rows: d.rows.slice().sort((a, b) => (b.inter || 0) - (a.inter || 0))})).sort((a, b) => a.date.localeCompare(b.date));
    const first = days[0].date, start = addDays(first, -kvDow(first)), weeks = [];
    for (let w = start; w <= end; w = addDays(w, 7)) weeks.push({from: w, days: Array.from({length: 7}, (_, i) => { const day = addDays(w, i); return day < first || day > end ? null : map.get(day) || {date: day, posts: 0, inter: 0, idx: null, rated: 0, rows: []}; })});
    return {days, weeks, max: {idx: Math.max(0, ...days.map((d) => d.idx || 0)), inter: Math.max(...days.map((d) => d.inter)), posts: Math.max(...days.map((d) => d.posts))}};
  }
  const KV = {sel: '', byDay: new Map(), top: []};
  const kvRow = (r) => `<button type="button" class="rn-pmrow" data-pm="${esc(r.key)}" style="--c:${NET_COL[r.platform] || 'var(--cyan)'}"><span><b>${esc(r.title)}</b><small>${esc(r.account)} · ${esc(r.platform)} · ${dShort(r.date)}</small></span><em>${fmtN(r.inter)}</em></button>`;
  function kvDraw() {
    const d = KV.sel ? KV.byDay.get(KV.sel) : null, seen = new Set(), rows = (d ? d.rows : KV.top).filter((r) => !seen.has(r.title) && seen.add(r.title)).slice(0, 5);
    $('rn-kv-lt').textContent = d ? `Příspěvky ${dShort(d.date)}` : 'Nejsilnější příspěvky';
    $('rn-kv-top').innerHTML = rows.map(kvRow).join('') || '<p class="rn-empty">Tento den nevyšel žádný příspěvek.</p>';
    document.querySelectorAll('[data-kv]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kv === KV.sel)));
  }
  function renderKv(m, met0) {
    if (typeof window === 'undefined') return;
    const met = KV_MET.some(([k]) => k === met0) ? met0 : 'idx', S = kvStats(m.scoped, m.base, m.dataDay, m.endDay), box = $('rn-kv');
    $('rn-f-kv').innerHTML = segHtml('kmet', KV_MET, met);
    $('rn-kv-sub').textContent = `Každý čtvereček je jeden den od ${dShort(m.firstDay)}, bez ohledu na zvolené období. Klik ukáže příspěvky dne.`;
    if (!S.days.length) { box.innerHTML = '<p class="rn-empty">Pro tento výběr nejsou příspěvky.</p>'; ['rn-kv-key', 'rn-kv-best', 'rn-kv-top'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    KV.byDay = new Map(S.days.map((d) => [d.date, d])); KV.top = m.scoped.slice().sort((a, b) => (b.inter || 0) - (a.inter || 0)).slice(0, 12);
    const val = (d) => (met === 'idx' ? d.idx : d[met]), show = (d) => (met === 'idx' ? fmtX(d.idx) : met === 'inter' ? fmtN(d.inter) : nf.format(d.posts));
    const color = (d) => (met === 'idx' ? heatColor(d.idx || 0.001) : heatColor(2 ** Math.sqrt(val(d) / (S.max[met] || 1))));
    const label = (d) => `${dLong(d.date)}: ${d.posts ? `${d.posts} ${pl(d.posts, 'příspěvek', 'příspěvky', 'příspěvků')}, ${fmtN(d.inter)} interakcí, výkon ${d.idx == null ? `nehodnocen (${d.rated} hodnocených)` : fmtX(d.idx)}` : 'bez příspěvků'}`;
    const mon = new Intl.DateTimeFormat('cs', {month: 'short', timeZone: 'UTC'}), head = S.weeks.map((w, i) => {
      const prev = i ? S.weeks[i - 1].from.slice(5, 7) : '', cur = w.from.slice(5, 7);
      return `<span>${cur !== prev ? esc(mon.format(new Date(`${w.from}T12:00:00Z`))) : ''}</span>`;
    }).join('');
    const cell = (d) => {
      if (!d) return '<i></i>';
      if (val(d) == null || !d.posts) return `<i data-few data-tip="${esc(label(d))}" aria-label="${esc(label(d))}"></i>`;
      return `<button type="button" data-kv="${d.date}" data-tip="${esc(label(d))}" aria-label="${esc(label(d))}" aria-pressed="false" style="background:${color(d)}"></button>`;
    };
    box.innerHTML = `<div class="rn-kv" style="grid-template-columns:22px repeat(${S.weeks.length}, minmax(0, 1fr))"><span></span>${head}${DOW.map((n, i) => `<span>${esc(n)}</span>${S.weeks.map((w) => cell(w.days[i])).join('')}`).join('')}</div><div class="rn-tip" id="rn-kv-tip" hidden></div>`;
    if (KV.sel && !KV.byDay.has(KV.sel)) KV.sel = '';
    $('rn-kv-key').innerHTML = met === 'idx' ? `<span>pod obvyklým<i data-g></i>nad obvyklým</span><span><i data-e></i>méně než ${KV_MIN} hodnocené příspěvky nebo nic</span>` : `<span>méně<i data-g style="background:linear-gradient(90deg,var(--mid),var(--pos))"></i>více</span><span><i data-e></i>den bez příspěvků</span>`;
    const best = S.days.filter((d) => val(d) != null && d.posts).sort((a, b) => val(b) - val(a)).slice(0, 5);
    $('rn-kv-bt').textContent = `Nejsilnější dny: ${KV_MET.find(([k]) => k === met)[1].toLowerCase()}`;
    $('rn-kv-best').innerHTML = best.map((d) => `<button type="button" class="rn-hitcombo" data-kv="${d.date}" aria-pressed="false"><span>${dLong(d.date)}<small>${esc(d.rows[0].title)}</small></span><em>${show(d)}</em></button>`).join('');
    kvDraw();
    const tip = $('rn-kv-tip'), wrap = box;
    wrap.onpointerleave = () => { tip.hidden = true; };
    wrap.onpointermove = (e) => {
      const el = e.pointerType === 'mouse' && e.target.closest('[data-tip]');
      if (!el) { tip.hidden = true; return; }
      const b = wrap.getBoundingClientRect();
      tip.textContent = el.dataset.tip; tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(e.clientX - b.left + 14, b.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.max(4, e.clientY - b.top - tip.offsetHeight - 10)}px`;
    };
    if (!Mo.changed) return;
    const els = moAll('.rn-kv > button');
    moGo(els, {opacity: [0, 1], duration: 300, delay: moStag(3), ease: 'outQuart', onComplete: () => moClear(els)});
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-kv]') : null;
    if (!b) return;
    KV.sel = KV.sel === b.dataset.kv ? '' : b.dataset.kv;
    kvDraw();
  });

  // Vývoj pořadí: účty podle týdnů (po 7 dnech zpět ode dne dat). Účet s méně než RK_MIN příspěvky v týdnu se neřadí, protože
  // jeden příspěvek by ho vynesl nebo srazil. Graf ukazuje RK_TOP účtů posledního týdne; týden mimo první desítku čáru přeruší.
  const RK_WEEKS = 12, RK_TOP = 10, RK_MIN = 3, RK_BACK = 4, RK_MET = [['inter', 'Interakce'], ['med', 'Běžný příspěvek']];
  function rankStats(rows, dataDay, metric) {
    const ends = Array.from({length: RK_WEEKS}, (_, i) => addDays(dataDay, -7 * (RK_WEEKS - 1 - i)));
    const acc = new Map(), start = addDays(ends[0], -6);
    rows.forEach((r) => {
      if (r.date < start || r.date > dataDay) return;
      const k = `${r.radio}|${r.platform}|${r.account}`, w = RK_WEEKS - 1 - Math.floor(dayDiff(dataDay, r.date) / 7);
      if (!acc.has(k)) acc.set(k, {key: k, radio: r.radio, platform: r.platform, account: r.account, weeks: ends.map(() => [])});
      acc.get(k).weeks[w].push(r.inter || 0);
    });
    const all = [...acc.values()];
    all.forEach((a) => { a.vals = a.weeks.map((w) => (w.length < RK_MIN ? null : metric === 'med' ? median(w) : sum(w))); a.ranks = ends.map(() => null); });
    ends.forEach((_, w) => all.filter((a) => a.vals[w] != null).sort((x, y) => y.vals[w] - x.vals[w] || x.key.localeCompare(y.key)).forEach((a, i) => { a.ranks[w] = i + 1; }));
    const last = RK_WEEKS - 1, ago = last - RK_BACK, moved = all.filter((a) => a.ranks[last] != null && a.ranks[ago] != null).map((a) => Object.assign({d: a.ranks[ago] - a.ranks[last]}, a));
    return {ends, ranked: all.filter((a) => a.ranks[last] != null).length, lines: all.filter((a) => a.ranks[last] != null && a.ranks[last] <= RK_TOP).sort((x, y) => x.ranks[last] - y.ranks[last]),
      up: moved.filter((a) => a.d > 0).sort((x, y) => y.d - x.d).slice(0, 3), down: moved.filter((a) => a.d < 0).sort((x, y) => x.d - y.d).slice(0, 3)};
  }
  function renderRank(m, met0) {
    if (typeof window === 'undefined') return;
    const box = $('rn-rk'), met = RK_MET.some(([k]) => k === met0) ? met0 : 'inter', S = rankStats(m.scoped, m.endDay, met);
    const name = RK_MET.find(([k]) => k === met)[1].toLowerCase(), short = {Facebook: 'FB', Instagram: 'IG', YouTube: 'YT'};
    $('rn-f-rank2').innerHTML = segHtml('rkm', RK_MET, met);
    $('rn-rk-sub').textContent = `Pořadí účtů po týdnech podle ukazatele ${name} za posledních ${RK_WEEKS} týdnů, bez ohledu na zvolené období. Řadí se účet s aspoň ${RK_MIN} příspěvky v týdnu; teď ${nf.format(S.ranked)} účtů. Přerušená čára znamená týden mimo ${RK_TOP} nejlepších nebo s málo příspěvky.`;
    if (S.lines.length < 2) { box.innerHTML = '<p class="rn-empty">Pro pořadí je ve výběru málo účtů. Vyberte širší skupinu.</p>'; ['rn-rk-legend', 'rn-rk-up', 'rn-rk-down'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    const W = Math.max(320, box.clientWidth || 720), small = W < 520, L = 26, R = small ? 112 : 190, T = 22, row = small ? 26 : 30, rows = Math.min(RK_TOP, S.ranked), H = T + rows * row;
    const x = (i) => L + (W - L - R) * i / (RK_WEEKS - 1), y = (r) => T + (r - 0.5) * row, seen = (r) => r != null && r <= rows;
    const path = (a) => { let d = '', on = false; a.ranks.forEach((r, i) => { if (!seen(r)) { on = false; return; } d += `${on ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r).toFixed(1)}`; on = true; }); return d; };
    const axis = S.ends.map((e, i) => (i % (small ? 3 : 2) === (RK_WEEKS - 1) % (small ? 3 : 2) ? `<text x="${x(i).toFixed(1)}" y="12" text-anchor="middle">${dShort(e)}</text>` : '')).join('');
    const nums = Array.from({length: rows}, (_, i) => `<text x="${L - 8}" y="${(y(i + 1) + 4).toFixed(1)}" text-anchor="end">${i + 1}</text>`).join('');
    const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
    const lines = S.lines.slice().reverse().map((a, ix) => {
      const c = stCol(m, a.radio), pts = a.ranks.map((r, i) => (!seen(r) ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(r).toFixed(1)}" r="${i === RK_WEEKS - 1 ? 4.5 : 2.5}" fill="${c}" data-pt="${esc(`${a.account}, ${a.platform}, týden do ${dShort(S.ends[i])}: ${r}. místo, ${met === 'med' ? 'běžný příspěvek' : 'interakce'} ${fmtN(a.vals[i])}`)}"></circle>`)).join('');
      return `<g data-line="${S.lines.length - 1 - ix}"><path d="${path(a)}" stroke="${c}"></path><path d="${path(a)}"></path>${pts}<text class="rn-rkname" data-acc="${esc(a.key)}" x="${(W - R + 10).toFixed(1)}" y="${(y(a.ranks[RK_WEEKS - 1]) + 4).toFixed(1)}"><title>${esc(`${a.account} · ${a.platform}`)}</title>${esc(cut(a.account, small ? 13 : 22))} ${short[a.platform] || ''}</text></g>`;
    }).join('');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Vývoj pořadí účtů po týdnech">${axis}${nums}${lines}</svg><div class="rn-tip" id="rn-rk-tip" hidden></div>`;
    const sts = [...new Set(S.lines.map((a) => a.radio))];
    $('rn-rk-legend').innerHTML = sts.map((st) => `<span><i class="rn-dot" style="background:${stCol(m, st)}"></i>${esc(st)}</span>`).join('');
    const mv = (a) => `<button type="button" class="rn-pmrow" data-acc="${esc(a.key)}" style="--c:${stCol(m, a.radio)}"><span><b>${esc(a.account)}</b><small>${esc(a.platform)} · z ${a.ranks[RK_WEEKS - 1 - RK_BACK]}. na ${a.ranks[RK_WEEKS - 1]}. místo</small></span><em class="${a.d > 0 ? 'rn-up' : 'rn-down'}">${a.d > 0 ? '+' : ''}${a.d}</em></button>`;
    const none = '<p class="rn-empty">Nikdo za posledních 4 týdny.</p>';
    $('rn-rk-up').innerHTML = S.up.map(mv).join('') || none; $('rn-rk-down').innerHTML = S.down.map(mv).join('') || none;
    const tip = $('rn-rk-tip'), off = () => { tip.hidden = true; box.classList.remove('rn-rkon'); box.querySelectorAll('.rn-on').forEach((g) => g.classList.remove('rn-on')); };
    box.onpointerleave = off;
    box.onpointermove = (e) => {
      const g = e.target.closest('[data-line]'), pt = e.target.closest('[data-pt]');
      off();
      if (!g) return;
      box.classList.add('rn-rkon'); g.classList.add('rn-on');
      if (!pt) return;
      const b = box.getBoundingClientRect();
      tip.textContent = pt.dataset.pt; tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(e.clientX - b.left + 14, b.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.max(4, e.clientY - b.top - tip.offsetHeight - 10)}px`;
    };
    if (!Mo.changed) return;
    const els = moAll('.rn-rk [data-line]');
    moGo(els, {opacity: [0, 1], duration: 420, delay: moStag(40), ease: 'outQuart', onComplete: () => moClear(els)});
  }

  // Žebříček účtů: řádky zůstávají na stránce a při změně filtru se přeskupí
  const RACE_N = 12, RACE_H = 42, RACE_MET = [['inter', 'Interakce'], ['med', 'Běžný příspěvek'], ['posts', 'Příspěvky']];
  function renderRace(m, key) {
    const box = $('rn-race'), metric = RACE_MET.some(([k]) => k === key) ? key : 'inter', anim = Mo.changed && Mo.place !== null;
    $('rn-f-race').innerHTML = segHtml('rmet', RACE_MET, metric);
    $('rn-race-sub').textContent = `${cap(m.period.span)}, ${RACE_N} nejsilnějších účtů podle zvolené metriky, změna proti minulému období. Kliknutím vyberete účet.`;
    if (typeof window === 'undefined') return;
    const prevOf = {inter: 'interPrev', med: 'medPrev', posts: 'postsPrev'}[metric], enough = (a) => a.posts >= 3 && a.postsPrev >= 3;
    const list = m.accts.filter((a) => a.posts && a[metric] != null).sort((a, b) => b[metric] - a[metric]).slice(0, RACE_N);
    box.style.height = Math.max(1, list.length) * RACE_H + 'px';
    $('rn-race-axis').textContent = RACE_MET.find(([k]) => k === metric)[1];
    $('rn-race-legend').innerHTML = m.stations.filter((st) => list.some((a) => a.radio === st)).map((st) => `<span><i class="rn-dot" style="background:${stCol(m, st)}"></i>${esc(st)}</span>`).join('');
    const top = list.length ? list[0][metric] || 1 : 1, seen = new Set();
    list.forEach((a, i) => {
      const k = accKey(a); seen.add(k);
      let r = Mo.race.get(k);
      if (!r) {
        const el = document.createElement('button');
        el.type = 'button'; el.className = 'rn-rrow'; el.setAttribute('data-acc', `${a.radio}|${a.platform}|${a.account}`); el.style.setProperty('--c', stCol(m, a.radio));
        el.innerHTML = `<span class="rn-rname"><b>${esc(a.account)}</b><small>${esc(a.platform)}</small></span><span class="rn-rtrack"><i></i></span><span class="rn-rval"></span><span class="rn-rd"></span>`;
        box.append(el);
        r = {el, fill: el.querySelector('.rn-rtrack i'), val: el.querySelector('.rn-rval'), d: el.querySelector('.rn-rd'), y: i * RACE_H, w: 0, v: 0};
        Mo.race.set(k, r);
        if (anim) moGo(el, {opacity: [0, 1], duration: 320, ease: 'outQuad'});
      }
      const y = i * RACE_H, w = (a[metric] / top) * 100, to = a[metric];
      r.el.hidden = false; r.el.dataset.rank = String(i + 1).padStart(2, '0');
      r.el.setAttribute('aria-current', String(m.account === a.account && m.net === a.platform));
      const d = enough(a) ? rel(a[metric], a[prevOf]) : null, metricName = RACE_MET.find(([k]) => k === metric)[1];
      r.d.innerHTML = d == null ? '<span class="rn-na">—</span>' : `<span class="rn-d ${tone(d)}">${fmtRel(d)}</span>`;
      r.el.title = `${a.account}, ${a.platform} (${a.radio}). ${metricName}: ${fmtN(a[metric])}, změna ${d == null ? 'není k dispozici' : fmtRel(d)}`;
      if (!anim) { r.el.style.transform = `translateY(${y}px)`; r.fill.style.width = w + '%'; r.val.textContent = fmtN(to); }
      else {
        r.el.style.transform = `translateY(${r.y}px)`; r.fill.style.width = r.w + '%'; r.val.textContent = fmtN(r.v);
        moGo(r.el, {translateY: [r.y, y], ease: anime.spring({bounce: 0.2, duration: 560}), delay: i * 22});
        moGo(r.fill, {width: [r.w + '%', w + '%'], duration: 720, ease: 'outQuart', delay: i * 22});
        const o = {v: r.v};
        moGo(o, {v: to, duration: 800, ease: 'outExpo', delay: i * 22, onUpdate: () => { r.val.textContent = fmtN(o.v); }, onComplete: () => { r.val.textContent = fmtN(to); }});
      }
      r.y = y; r.w = w; r.v = to;
    });
    Mo.race.forEach((r, k) => { if (!seen.has(k)) { r.el.hidden = true; r.w = 0; r.v = 0; r.y = list.length * RACE_H; } });
  }

  globalThis.RNVIZ = {renderMap, renderFreq, renderDist, renderStruct, renderTagNet, renderHit, renderTone, renderSame, renderKv, renderRank, renderRace, hitContrast, hitLow, hitSlot, hitSlotName, hitStats, kvDow, kvStats, rankStats, sameKey, sameStats, tagGraph, tagMatrix, tagOdds, tagScope, tagStats};
  Object.assign(globalThis.RN, {hitSlotName, hitStats, sameStats, tagOdds, tagScope, tagStats});
  // Hlavní stránka se mohla vykreslit dřív, než se tento soubor načetl
  const tool = dash.params().tool;
  if (tool !== 'tw' && tool !== 'cb') globalThis.RN.render();
})();
