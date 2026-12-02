// TrendWatcher: samostatný soubor, aby se rn.js vešel do limitu 256 kB na soubor. Běží po rn.js, pomůcky má z globalThis.RN.
(function () {
  const {$, NET_COL, dShort, esc, fmtN, jsonCell, jsonList, median, nf, pf1, segHtml, sideNav} = globalThis.RN;
  // ---------- TrendWatcher: jediná sada `trendwatcher`, řádky rozlišuje pole t (meta, trend, transfer, source, discovery) ----------
  const TW_MARKETS = [['WORLD', 'Svět'], ['CZ', 'Česko'], ['SK', 'Slovensko']];
  const TW_VIEWS = [['trends', 'Trendy'], ['outliers', 'Neobvyklá videa'], ['creators', 'Sledovaní autoři'], ['transfer', 'Přenos mezi trhy'], ['ideas', 'Nápady pro rádia'], ['youtube', 'YouTube: objevování'], ['sources', 'Zdroje a pokrytí']];
  // Ikony pohledů v postranním menu, stejný styl jako pohledy Rádií na sítích
  const TW_ICON = {trends: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>', outliers: '<path d="M13 3L4 14h7l-1 7 9-11h-7z"/>', creators: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    transfer: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>', ideas: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z"/>',
    youtube: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M10.5 9.5v5l4-2.5z"/>', sources: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>'};
  const TW_WINDOWS = [['3', '3 dny'], ['7', '7 dní'], ['30', '30 dní'], ['90', '90 dní']];
  const TW_SORT = [['ratio', 'Nad normálem'], ['vph', 'Za hodinu'], ['new', 'Nejnovější']];
  const TW_CONF = {low: 'nízká', medium: 'střední', high: 'vysoká'};
  const TW_ORIGIN = {original: 'originál', adaptation: 'adaptace', copy: 'kopie', unknown: 'neurčeno'};
  const TW_MARKET_NAME = {WORLD: 'svět', CZ: 'Česko', SK: 'Slovensko'};
  const TW_STAGE = {unverified: 'Neověřeno', seed: 'Zárodek', emerging: 'Vznikající', breakout: 'Průlom', mainstream: 'Mainstream', saturated: 'Nasycený', declining: 'Klesající'};
  // Pořadí fází v pruhu a jejich barvy; neověřené na konec, protože do cyklu ještě nepatří
  const TW_STAGES = ['seed', 'emerging', 'breakout', 'mainstream', 'saturated', 'declining', 'unverified'];
  // Barvy fází: odlišitelné i při barvosleposti (protanopie, deuteranopie, tritanopie) a s kontrastem aspoň 3,5 : 1 proti pozadí karty
  const TW_STAGE_COL = {seed: 'var(--st-seed)', emerging: 'var(--st-emerging)', breakout: 'var(--accent)', mainstream: 'var(--ok)', saturated: 'var(--st-saturated)', declining: 'var(--st-declining)', unverified: 'var(--st-unverified)'};
  const TW_FLAG = {jeden_autor: 'Táhne to jeden autor', maly_vzorek: 'Malý vzorek', placeny_obsah: 'Hodně placeného obsahu', pokles_pokryti: 'Výpadek zdroje v období', bez_predchoziho_okna: 'Není s čím srovnat', bez_prispevku_v_okne: 'Bez příspěvků v období'};
  const TW_TRANSFER = {potential_transfer: 'Možný přenos', early_local_adoption: 'První místní příklady', confirmed_local_spread: 'Doložené místní šíření', local_origin: 'Místní vznik'};
  const TW_TRANSFER_NOTE = {potential_transfer: 'Ve vzorku tohoto trhu zatím není.', early_local_adoption: 'První místní příklady.', confirmed_local_spread: 'Doložené místní šíření.', local_origin: 'Vznikl tady.'};
  const TW_SRC = {ACTIVE: 'Aktivní', MANUAL: 'Ručně', PENDING_ACCESS: 'Čeká na přístup', BLOCKED: 'Nedostupné', POLICY_LIMITED: 'Omezeno pravidly', NOT_CONFIGURED: 'Nenastaveno'};
  const TW_CONF_LINE = 50;
  const httpUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : null);
  const twLink = (u, text) => (httpUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(text || u)}</a>` : esc(text || ''));
  const twObject = (v) => { const x = jsonCell(v); return x && typeof x === 'object' && !Array.isArray(x) ? x : null; };
  function twCells(r) {
    if (r.t === 'meta') return {...r, coverage: jsonList(r.coverage), windows: jsonList(r.windows)};
    if (r.t === 'trend') return {...r, flags: jsonList(r.flags), countries: jsonList(r.countries), series: jsonList(r.series), examples: jsonList(r.examples), origins: twObject(r.origins), analysis: twObject(r.analysis)};
    if (r.t === 'source') return {...r, records: twObject(r.records)};
    return r;
  }
  // Řádky sady; neohlášená sada nebo chyba znamená prázdno, ne pád
  function twData() {
    let res = null;
    try { res = dash.data('trendwatcher'); } catch (e) { res = null; }
    const rows = res && res.status === 'ok' && Array.isArray(res.data) ? res.data.map(twCells) : [];
    const of = (t) => rows.filter((r) => r.t === t);
    return {meta: of('meta')[0] || null, trends: of('trend'), cards: of('card'), outliers: of('outlier'), creators: of('creator'), transfers: of('transfer'), sources: of('source'), discovery: of('discovery')};
  }
  function twTrends(d, market, days) {
    return d.trends.filter((r) => r.market === market && (days == null || r.days === days)).sort((a, b) => (b.status === 'scored') - (a.status === 'scored') || (b.emergence || 0) - (a.emergence || 0));
  }
  const twNum = (label, v) => `<div><b>${v == null ? '—' : v}</b>${label}</div>`;
  const twDate = (iso) => dShort(String(iso || '').slice(0, 10));
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  // Sloupce nových příspěvků po dnech; začínají prvním doloženým příspěvkem
  function twSpark(series) {
    if (!series || !series.length) return '';
    const max = Math.max(1, ...series.map((x) => x[1])), w = 6;
    const bars = series.map(([day, n], i) => (n ? `<rect x="${i * w + 1}" y="${36 - Math.max(2, (n / max) * 34)}" width="${w - 2}" height="${Math.max(2, (n / max) * 34)}" rx="1"><title>${twDate(day)}: ${n}</title></rect>` : '')).join('');
    return `<svg class="rn-tw-spark" style="max-width:${series.length * 12}px" viewBox="0 0 ${series.length * w} 36" preserveAspectRatio="none" role="img" aria-label="Nové příspěvky za den, nejvíc ${max}">${bars}</svg><div class="rn-tw-cap">Nové příspěvky za den, od ${twDate(series[0][0])}, nejvíc ${max}</div>`;
  }
  function twOrigins(o) {
    const parts = Object.keys(TW_ORIGIN).filter((k) => k !== 'unknown' && o && o[k]).map((k) => `${TW_ORIGIN[k]} ${o[k]}`);
    return parts.length ? `<p>Původ příkladů: ${parts.join(', ')}.</p>` : '';
  }
  const twRow = (label, v) => `<dt>${label}</dt><dd>${v ? esc(v) : 'Nevyplněno'}</dd>`;
  function twDetail(c) {
    if (!c) return '';
    return `<dl>${twRow('Hook', c.hook)}${twRow('Struktura', c.structure)}${twRow('Obraz', c.visual_pattern)}${twRow('Zvuk', c.audio_pattern)}${twRow('Zapojení publika', c.interaction_mechanic)}
      ${twRow('Výchozí trh', TW_MARKET_NAME[c.origin_market])}${twRow('Nejdřív ve vzorku', TW_MARKET_NAME[c.first_seen_market])}${twRow('Naposledy ověřeno', c.last_verified_at ? twDate(c.last_verified_at) : '')}${twRow('Pokrytí', c.coverage_notes)}</dl>`;
  }
  const twStage = (s) => `<span class="rn-tw-stage" style="--c:${TW_STAGE_COL[s] || 'var(--muted)'}">${esc(TW_STAGE[s] || s || 'bez fáze')}</span>`;
  // Kompaktní karta trendu: hlavní čísla a průběh, příklady a kreativní rozbor po rozbalení
  function twCard(t, c, i) {
    const acc = t.acceleration == null ? null : (t.acceleration > 0 ? '+' : t.acceleration < 0 ? '−' : '') + pf1.format(Math.abs(t.acceleration) * 100) + ' %';
    const conf = t.confidence_label ? `důvěra ${TW_CONF[t.confidence_label]}` : 'důvěra';
    const flags = t.flags || [], examples = t.examples || [];
    const more = `<p>První pozorování ve vzorku: ${twDate(t.first_observed)}${t.countries && t.countries.length ? ' · ' + esc(t.countries.join(', ')) : ''}. Příspěvků ${t.volume == null ? '—' : nf.format(t.volume)}.</p>${twOrigins(t.origins)}`
      + (examples.length ? `<ul>${examples.map((x) => `<li>${esc(x.platform)}: ${twLink(x.url, x.title || x.url)}</li>`).join('')}</ul>` : '') + twDetail(c);
    return `<article class="rn-tw-card rn-tw-tc"${i == null ? '' : ` id="rn-tw-c${i}"`}><h2>${esc(t.name)}${twStage(t.stage)}</h2>
      <div class="rn-tw-nums">${twNum('skóre vzniku', t.emergence == null ? null : pf1.format(t.emergence))}${twNum(conf, t.confidence == null ? null : pf1.format(t.confidence))}${twNum('autorů', t.creators)}${twNum('zrychlení', acc)}</div>
      ${twSpark(t.series)}${t.status !== 'scored' ? '<p>Málo dat na skóre.</p>' : ''}
      ${flags.length ? `<p class="rn-tw-flag">${flags.map((f) => esc(TW_FLAG[f] || f)).join(' · ')}</p>` : ''}
      <details class="rn-tw-more"><summary>${c ? 'Příklady a kreativní rozbor' : 'Příklady'}</summary>${more}</details></article>`;
  }
  const twEmpty = (t) => `<div class="rn-tw-card"><p>${t}</p></div>`;
  const twNote = (t) => `<p class="rn-tw-note">${t}</p>`;
  const twHead = (t, n) => `<h2 class="rn-cb-h">${esc(t)}${n != null ? ` <span>${nf.format(n)}</span>` : ''}</h2>`;
  // Souhrnná řada čísel nad pohledem
  const twSum = (items) => `<div class="rn-tw-sum">${items.map(([v, l]) => `<div><b>${v == null ? '—' : esc(String(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
  function twOutliers(d, market, days, sort) {
    const key = {ratio: (x) => x.ratio, vph: (x) => x.viewsPerHour || 0, new: (x) => -x.ageDays}[sort] || ((x) => x.ratio);
    return d.outliers.filter((x) => x.market === market && x.ageDays <= days).sort((a, b) => key(b) - key(a));
  }
  function twPeer(t) {
    if (t.peerLagDays == null) return '';
    const peer = TW_MARKET_NAME[t.market === 'CZ' ? 'SK' : 'CZ'];
    return t.peerLagDays === 0 ? ` ${peer} ve stejnou dobu.` : ` ${peer} o ${pf1.format(Math.abs(t.peerLagDays))} dne ${t.peerLagDays > 0 ? 'dříve' : 'později'}.`;
  }
  const twSize = (n) => (n == null ? 'velikost neznámá' : n < 10000 ? 'malý účet' : n < 100000 ? 'střední účet' : n < 1000000 ? 'velký účet' : 'obří účet');

  // ---------- Vizualizace ----------
  // Počty trendů ve fázích; pruh je zároveň filtr fáze
  function twStageCounts(list) {
    const n = Object.fromEntries(TW_STAGES.map((s) => [s, 0]));
    list.forEach((t) => { if (n[t.stage] != null) n[t.stage] += 1; });
    return TW_STAGES.map((s) => ({s, n: n[s]})).filter((x) => x.n);
  }
  function twStageBar(counts, cur) {
    const all = counts.reduce((a, x) => a + x.n, 0);
    if (!all) return '';
    const bar = counts.map((x) => `<i style="flex-grow:${x.n};background:${TW_STAGE_COL[x.s]}" title="${esc(TW_STAGE[x.s])}: ${x.n}"></i>`).join('');
    const chip = (v, label, n, col) => `<button type="button" class="rn-tw-chip" data-set="twst" data-v="${v === cur ? '' : v}"${v === cur ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${col ? `<i class="rn-dot" style="background:${col}"></i>` : ''}${esc(label)} <b>${nf.format(n)}</b></button>`;
    return `<div class="rn-tw-stages"><div class="rn-tw-stbar" role="img" aria-label="Trendy podle fáze: ${counts.map((x) => `${TW_STAGE[x.s]} ${x.n}`).join(', ')}">${bar}</div>
      <div class="rn-tw-chips">${chip('', 'Všechny fáze', all, '')}${counts.map((x) => chip(x.s, TW_STAGE[x.s], x.n, TW_STAGE_COL[x.s])).join('')}</div></div>`;
  }
  // Popisky bodů bez překryvu: podle priority zkusí vpravo, vlevo, nad a pod bodem; co se nevejde, zůstane jen v popisku při najetí
  function twLabels(items, W, max, top) {
    // Kolečka bodů jsou překážky od začátku, popisky přibývají podle priority
    const boxes = items.map((p) => ({x: p.cx - p.r, y: p.cy - p.r, w: 2 * p.r, h: 2 * p.r})), out = [];
    items.map((p, k) => [p, k]).sort((a, b) => b[0].pri - a[0].pri).forEach(([p, k]) => {
      if (out.length >= max) return;
      const w = p.text.length * 6.2 + 4, h = 13;
      const tries = [[p.cx + p.r + 4, p.cy - h / 2, 'start'], [p.cx - p.r - 4 - w, p.cy - h / 2, 'end'], [p.cx - w / 2, p.cy - p.r - h - 2, 'middle'], [p.cx - w / 2, p.cy + p.r + 2, 'middle']];
      const others = boxes.filter((_, j) => j !== k);
      const ok = tries.find(([bx, by]) => bx >= 2 && bx + w <= W - 2 && by >= (top || 0) && !others.some((o) => bx < o.x + o.w && o.x < bx + w && by < o.y + o.h && o.y < by + h));
      if (!ok) return;
      const [bx, by, anchor] = ok;
      boxes.push({x: bx, y: by, w, h});
      const tx = anchor === 'start' ? bx : anchor === 'end' ? bx + w : bx + w / 2;
      out.push(`<text class="rn-cbl-lab rn-tw-lab" x="${tx.toFixed(1)}" y="${(by + h - 3).toFixed(1)}" text-anchor="${anchor}">${esc(p.text)}</text>`);
    });
    return out.join('');
  }
  // Mapa trendů: skóre vzniku × důvěra, velikost podle autorů, barva podle fáze; bod odkazuje na kartu
  function twMapSvg(list, W) {
    const pts = list.map((t, i) => ({t, i})).filter((p) => p.t.emergence != null && p.t.confidence != null);
    if (!pts.length) return '';
    const small = W < 600, H = small ? 290 : 350, L = 40, R = 14, T = 26, B = 36;
    // Důvěra bývá nahoře u sebe: osa začíná pod nejnižší hodnotou (po desítkách), skóre vzniku má celou škálu
    const ylo = Math.max(0, Math.min(TW_CONF_LINE, Math.floor((Math.min(...pts.map((p) => p.t.confidence)) - 10) / 10) * 10));
    const x = (v) => L + (W - L - R) * Math.max(0, Math.min(100, v)) / 100, y = (v) => T + (H - T - B) * (1 - (Math.max(ylo, Math.min(100, v)) - ylo) / (100 - ylo));
    const maxC = Math.max(1, ...pts.map((p) => p.t.creators || 0));
    const step = 100 - ylo <= 50 ? 10 : 25, yt = [];
    for (let v = ylo; v <= 100; v += step) yt.push(v);
    const grid = yt.map((v) => `<line class="rn-cbf-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="rn-cbl-ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join('')
      + [0, 25, 50, 75, 100].map((v) => `<text class="rn-cbl-ax" x="${x(v).toFixed(1)}" y="${H - B + 16}" text-anchor="middle">${v}</text>`).join('');
    const axes = `<text class="rn-cbl-ax" x="${W - R}" y="${H - 4}" text-anchor="end">skóre vzniku →</text><text class="rn-cbl-ax" x="${L - 6}" y="12">↑ důvěra</text>`
      + `<line class="rn-tw-guide" x1="${L}" x2="${W - R}" y1="${y(TW_CONF_LINE).toFixed(1)}" y2="${y(TW_CONF_LINE).toFixed(1)}"/><text class="rn-cbl-note rn-tw-gl" x="${W - R}" y="${(y(TW_CONF_LINE) - 5).toFixed(1)}" text-anchor="end">pod ${TW_CONF_LINE} jen sledovat</text>`;
    const labs = twLabels(pts.map(({t, i}) => ({i, cx: x(t.emergence), cy: y(t.confidence), r: 5 + 9 * Math.sqrt((t.creators || 0) / maxC), text: cut(t.name, small ? 14 : 24), pri: t.emergence})), W, small ? 3 : 6, T - 4);
    const dots = pts.slice().sort((a, b) => (b.t.creators || 0) - (a.t.creators || 0)).map(({t, i}) => {
      const cx = x(t.emergence), cy = y(t.confidence), r = 5 + 9 * Math.sqrt((t.creators || 0) / maxC);
      const tip = `<b>${esc(t.name)}</b><div>${esc(TW_STAGE[t.stage] || t.stage)}, skóre vzniku ${pf1.format(t.emergence)}, důvěra ${pf1.format(t.confidence)}</div><div>${t.creators == null ? 'autoři neuvedeni' : `${nf.format(t.creators)} autorů`}${t.volume != null ? `, ${nf.format(t.volume)} příspěvků` : ''}</div>`;
      return `<g class="rn-tw-pt" tabindex="0" data-card="${i}" data-tip="${esc(tip)}"${twAria(tip, 'button')}><circle class="rn-tw-hit" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.max(12, r).toFixed(1)}"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${TW_STAGE_COL[t.stage] || 'var(--muted)'}"/></g>`;
    }).join('') + labs;
    return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Mapa trendů: skóre vzniku proti důvěře, velikost podle počtu autorů">${grid}${axes}${dots}</svg>`;
  }
  // Bodový graf s logaritmickou osou: neobvyklá videa (stáří × násobek normálu) i autoři (velikost účtu × nejlepší video)
  const logTicks = (lo, hi) => [1, 2, 5].flatMap((m) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((e) => m * 10 ** e)).filter((v) => v >= lo && v <= hi).sort((a, b) => a - b);
  function twScatterSvg(pts, o, W) {
    if (!pts.length) return '';
    const small = W < 600, H = small ? 270 : 330, L = 48, R = 14, T = 26, B = 36;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const xlo = o.xLog ? Math.min(...xs) / 1.5 : 0, xhi = o.xLog ? Math.max(...xs) * 1.5 : Math.max(1, o.xMax || Math.max(...xs));
    const ylo = Math.max(1, Math.min(...ys) / 1.3), yhi = Math.max(ylo * 2, Math.max(...ys) * 1.3);
    const ln = Math.log10, x = o.xLog ? (v) => L + (W - L - R) * (ln(v) - ln(xlo)) / (ln(xhi) - ln(xlo)) : (v) => L + (W - L - R) * v / xhi;
    const y = (v) => T + (H - T - B) * (1 - (ln(v) - ln(ylo)) / (ln(yhi) - ln(ylo)));
    // Úzký rozsah nemusí obsahovat žádné z čísel 1, 2, 5 × 10^n; pak se popíšou okraje osy
    const edges = (lo, hi) => [Math.ceil(lo * 10) / 10, Math.floor(hi * 10) / 10];
    const yt = logTicks(ylo, yhi).length >= 2 ? logTicks(ylo, yhi) : edges(ylo, yhi), xt = o.xLog ? (logTicks(xlo, xhi).length >= 2 ? logTicks(xlo, xhi) : edges(xlo, xhi)) : [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * xhi * 10) / 10);
    const thin = (a) => (a.length > (small ? 4 : 7) ? a.filter((v, i) => i % 2 === 0) : a);
    const grid = thin(yt).map((v) => `<line class="rn-cbf-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="rn-cbl-ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(o.yFmt(v))}</text>`).join('')
      + thin(xt).map((v) => `<text class="rn-cbl-ax" x="${x(v).toFixed(1)}" y="${H - B + 16}" text-anchor="middle">${esc(o.xFmt(v))}</text>`).join('');
    const axes = `<text class="rn-cbl-ax" x="${W - R}" y="${H - 4}" text-anchor="end">${esc(o.xLab)} →</text><text class="rn-cbl-ax" x="${L - 6}" y="12">↑ ${esc(o.yLab)}</text>`
      + (o.yGuide && o.yGuide >= ylo && o.yGuide <= yhi ? `<line class="rn-tw-guide" x1="${L}" x2="${W - R}" y1="${y(o.yGuide).toFixed(1)}" y2="${y(o.yGuide).toFixed(1)}"/>` : '');
    const maxR = Math.max(1, ...pts.map((p) => p.r || 0)), rad = (p) => 4 + 8 * Math.sqrt((p.r || 0) / maxR);
    const labs = twLabels(pts.map((p) => ({i: p.i, cx: x(p.x), cy: y(p.y), r: rad(p), text: cut(p.label, small ? 14 : 24), pri: p.y})), W, small ? 2 : 5, T - 4);
    const dots = pts.slice().sort((a, b) => (b.r || 0) - (a.r || 0)).map((p) => `<g class="rn-tw-pt" tabindex="0" data-card="${p.i}" data-tip="${esc(p.tip)}"${twAria(p.tip, 'button')}><circle class="rn-tw-hit" cx="${x(p.x).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="${Math.max(12, rad(p)).toFixed(1)}"/><circle cx="${x(p.x).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="${rad(p).toFixed(1)}" fill="${p.col}"/></g>`).join('') + labs;
    return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.aria)}">${grid}${axes}${dots}</svg>`;
  }
  const netCol = (p) => (NET_COL && NET_COL[p]) || 'var(--cyan)';
  function twOutlierPts(list) {
    return list.map((v, i) => ({v, i})).filter(({v}) => v.ratio > 0 && v.ageDays != null).map(({v, i}) => ({i, x: Math.max(0, +v.ageDays), y: +v.ratio, r: v.views || 0, col: netCol(v.platform), label: v.title || v.creator || '',
      tip: `<b>${esc(cut(v.title || v.url || '', 60))}</b><div>${esc(v.creator || '')} · ${esc(v.platform || '')}</div><div>${pf1.format(v.ratio)}× normál, stáří ${pf1.format(v.ageDays)} dne${v.views != null ? `, ${fmtN(v.views)} zhlédnutí` : ''}</div>`}));
  }
  function twCreatorPts(list) {
    return list.map((c, i) => ({c, i})).filter(({c}) => c.followers > 0 && c.bestRatio > 0).map(({c, i}) => ({i, x: +c.followers, y: +c.bestRatio, r: c.posts || 0, col: netCol(c.platform), label: c.name,
      tip: `<b>${esc(c.name)}</b><div>${esc(c.platform || '')} · ${fmtN(c.followers)} sledujících</div><div>Nejlepší video ${pf1.format(c.bestRatio)}× normál, ${nf.format(c.posts || 0)} příspěvků ve vzorku</div>`}));
  }
  const netLegend = (list) => { const nets = [...new Set(list.map((x) => x.platform).filter(Boolean))]; return nets.length ? `<div class="rn-legend">${nets.map((n) => `<span><i class="rn-dot" style="background:${netCol(n)}"></i>${esc(n)}</span>`).join('')}</div>` : ''; };

  // Přenos mezi trhy: řádek na trend, první výskyt ve světě, v Česku a na Slovensku podle řádků transfer
  function twFlow(d) {
    const by = new Map();
    d.transfers.forEach((x) => {
      const f = by.get(x.key) || {key: x.key, name: x.name || x.key, world: null, CZ: null, SK: null};
      if (x.worldFirst) f.world = String(x.worldFirst).slice(0, 10);
      if (x.market === 'CZ' || x.market === 'SK') f[x.market] = {status: x.status, first: x.localFirst ? String(x.localFirst).slice(0, 10) : null, lag: x.lagDays == null ? null : +x.lagDays};
      by.set(x.key, f);
    });
    const first = (f) => [f.world, f.CZ && f.CZ.first, f.SK && f.SK.first].filter(Boolean).sort()[0] || '9999';
    return [...by.values()].sort((a, b) => (first(a) < first(b) ? -1 : first(a) > first(b) ? 1 : 0));
  }
  const TW_FLOW_COL = {WORLD: 'var(--fg2)', CZ: 'var(--accent)', SK: 'var(--cyan)'};
  function twFlowSvg(flows, today, W) {
    const days = flows.flatMap((f) => [f.world, f.CZ && f.CZ.first, f.SK && f.SK.first]).filter(Boolean).concat(today ? [today] : []).sort();
    if (!flows.length || !days.length) return '';
    const small = W < 600, L = small ? 120 : 210, Rp = 56, row = 30, top = 28, H = top + flows.length * row + 10;
    const t0 = Date.parse(days[0]), t1 = Math.max(t0 + 864e5, Date.parse(days[days.length - 1]));
    const x = (iso) => L + (W - L - Rp) * (Date.parse(iso) - t0) / (t1 - t0), end = W - Rp + 14;
    const ticks = [days[0], days[Math.floor(days.length / 2)], days[days.length - 1]].filter((v, i, a) => a.indexOf(v) === i)
      .map((v) => `<text class="rn-cbf-ax" x="${x(v).toFixed(1)}" y="14" text-anchor="middle">${esc(dShort(v))}</text><line class="rn-cbf-grid" x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="20" y2="${H - 6}"/>`).join('');
    const mark = (cxv, cyv, mk, f, filled, note) => `<circle class="rn-cbf-m" tabindex="0" cx="${cxv.toFixed(1)}" cy="${cyv}" r="6" fill="${filled ? TW_FLOW_COL[mk] : 'var(--panel)'}" stroke="${TW_FLOW_COL[mk]}" stroke-width="2" data-tip="${esc(`<b>${esc(f.name)}</b><div>${esc(note)}</div>`)}"${twAria(`<b>${esc(f.name)}</b><div>${esc(note)}</div>`)}/>`;
    const name = {CZ: 'Česko', SK: 'Slovensko'};
    const rows = flows.map((f, i) => {
      const y = top + i * row + row / 2, parts = [`<text class="rn-cbf-lab" x="${L - 12}" y="${y + 4}" text-anchor="end">${esc(small ? cut(f.name, 15) : f.name)}</text>`];
      if (f.world) parts.push(mark(x(f.world), y, 'WORLD', f, true, `Svět: první výskyt ${dShort(f.world)}`));
      ['CZ', 'SK'].forEach((mk, j) => {
        const s = f[mk];
        if (!s) return;
        const yy = y + (j ? 5 : -5);
        if (s.first) {
          if (f.world) parts.unshift(`<line class="rn-cbf-l" x1="${x(f.world).toFixed(1)}" y1="${y}" x2="${x(s.first).toFixed(1)}" y2="${yy}" stroke="${TW_FLOW_COL[mk]}"/>`);
          parts.push(mark(x(s.first), yy, mk, f, true, `${name[mk]}: ${TW_TRANSFER_NOTE[s.status] || s.status} První výskyt ${dShort(s.first)}${s.lag != null ? `, ${pf1.format(s.lag)} dne po světě` : ''}.`));
        } else if (f.world) {
          parts.unshift(`<line class="rn-cbf-l rn-cbf-wait" x1="${x(f.world).toFixed(1)}" y1="${y}" x2="${end}" y2="${yy}" stroke="${TW_FLOW_COL[mk]}"/>`);
          parts.push(mark(end, yy, mk, f, false, `${name[mk]}: ${TW_TRANSFER_NOTE[s.status] || s.status}`));
        }
      });
      return parts.join('');
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Přenos trendů mezi trhy: první výskyt ve světě, v Česku a na Slovensku">${ticks}${rows}</svg>`;
  }
  const flowLegend = () => `<div class="rn-legend"><span><i class="rn-dot" style="background:${TW_FLOW_COL.WORLD}"></i>Svět</span><span><i class="rn-dot" style="background:${TW_FLOW_COL.CZ}"></i>Česko</span><span><i class="rn-dot" style="background:${TW_FLOW_COL.SK}"></i>Slovensko</span><span><i class="rn-dot rn-dot-o" style="border-color:var(--fg2)"></i>ve vzorku trhu zatím není</span></div>`;

  // Rozbalovací tabulka pod grafem: stejná čísla jako body grafu, pro čtečky obrazovky a kopírování
  const dash_ = '—', num = (v, f) => (v == null || v === '' || Number.isNaN(+v) ? dash_ : f(+v));
  function twTable(head, rows) {
    if (!rows.length) return '';
    return `<details class="rn-tw-tbl"><summary>Čísla v tabulce (${nf.format(rows.length)})</summary><div class="rn-tw-tblw"><table class="rn-table"><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  }
  // Mapa trendů: všechny trendy výběru, i ty bez skóre (graf je nekreslí), seřazené podle skóre vzniku
  const twMapTable = (list) => twTable(['Trend', 'Fáze', 'Skóre vzniku', 'Důvěra', 'Autorů'],
    list.slice().sort((a, b) => (b.emergence == null ? -1 : b.emergence) - (a.emergence == null ? -1 : a.emergence))
      .map((t) => [esc(t.name), esc(TW_STAGE[t.stage] || t.stage || 'bez fáze'), num(t.emergence, pf1.format), num(t.confidence, pf1.format), num(t.creators, nf.format)]));
  const twOutlierTable = (list) => twTable(['Video', 'Autor', 'Síť', 'Stáří (dny)', 'Nad normálem', 'Zhlédnutí'],
    list.map((v) => [esc(v.title || v.url || ''), esc(v.creator || ''), esc(v.platform || ''), num(v.ageDays, pf1.format), num(v.ratio, (x) => `${pf1.format(x)}×`), num(v.views, fmtN)]));
  const twCreatorTable = (list) => twTable(['Autor', 'Síť', 'Sledující', 'Nejlepší video', 'Příspěvků'],
    list.map((c) => [esc(c.name), esc(c.platform || ''), num(c.followers, fmtN), num(c.bestRatio, (x) => `${pf1.format(x)}× normál`), num(c.posts, nf.format)]));
  const flowCell = (m) => (!m ? dash_ : m.first ? `${esc(dShort(m.first))}${m.lag != null ? ` (+${pf1.format(m.lag)} d)` : ''}` : 'zatím ne');
  const twFlowTable = (flows) => twTable(['Trend', 'Svět', 'Česko', 'Slovensko'], flows.map((f) => [esc(f.name), f.world ? esc(dShort(f.world)) : dash_, flowCell(f.CZ), flowCell(f.SK)]));

  // Společný popisek a zvýraznění sousedů: prvek s data-key zvýrazní prvky, jejichž data-hl (klíče oddělené „|“) ho obsahuje.
  // Graf si jen uloží stav (box.twViz); události zachytávají posluchače dokumentu, protože posluchače na prvcích tu nespolehlivě fungují.
  // Popis pro čtečky z HTML popisku grafu: značky pryč, entity zpět, části oddělené tečkou.
  const tipText = (h) => String(h).replace(/<\/(b|div)>(?=.)/g, '. ').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const twAria = (tip, role = 'img') => ` role="${role}" aria-label="${esc(tipText(tip) + (role === 'button' ? '. Přejít na kartu níže' : ''))}"`;
  function twHover(box) {
    if (!box || !box.querySelector) return;
    const tip = box.querySelector('.rn-tip'), svg = box.querySelector('svg');
    if (!tip || !svg) { box.twViz = null; return; }
    const els = [...box.querySelectorAll('[data-hl]')], toks = (el) => el.dataset.hl.split('|'), isEdge = (el) => /^e\d+$/.test(el.dataset.key || '');
    const focus = (key) => {
      svg.classList.toggle('rn-cb-focus', Boolean(key));
      if (!key) { els.forEach((el) => el.classList.remove('rn-cb-on')); return; }
      const one = els.filter((el) => toks(el).includes(key)), near = new Set(one.flatMap(toks));
      els.forEach((el) => el.classList.toggle('rn-cb-on', one.includes(el) || (!isEdge(el) && toks(el).some((t) => near.has(t)))));
    };
    const show = (el, cx, cy) => {
      tip.innerHTML = el.dataset.tip; tip.hidden = false;
      const b = box.getBoundingClientRect();
      tip.style.left = `${Math.max(4, Math.min(cx - b.left + 14, b.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.max(4, Math.min(cy - b.top + 14, b.height - tip.offsetHeight - 4))}px`;
      focus(el.dataset.key || '');
    };
    box.twViz = {show, hide: () => { tip.hidden = true; focus(''); }, pick: false};
    twListen();
  }
  // Klik nebo Enter na bod otevře a zvýrazní odpovídající kartu pod grafem
  function twGo(el) {
    const card = el && $(`rn-tw-c${el.dataset.card}`);
    if (!card) return;
    const det = card.querySelector('details'); if (det) det.open = true;
    card.classList.remove('rn-tw-hl'); void card.offsetWidth; card.classList.add('rn-tw-hl');
    card.scrollIntoView({behavior: 'smooth', block: 'center'});
  }
  function twPick(box) { if (box && box.twViz) box.twViz.pick = true; }
  // Prvek grafu pod událostí: obal s uloženým stavem a nejbližší prvek s daným atributem uvnitř něj
  const twAt = (t, attr) => {
    const box = t && t.closest ? t.closest('.rn-cb-viz') : null, viz = box && box.twViz;
    return viz ? {box, viz, el: t.closest(`[${attr}]`)} : null;
  };
  // Posluchače dokumentu se přidají jen jednou pro TrendWatcher i ContentBrain; aktivní je vždy nejvýš jeden graf
  function twListen() {
    if (typeof document === 'undefined' || globalThis.RNTW_LISTEN) return;
    globalThis.RNTW_LISTEN = true;
    let cur = null;
    const off = () => { if (cur && cur.twViz) cur.twViz.hide(); cur = null; };
    document.addEventListener('pointermove', (e) => {
      const at = twAt(e.target, 'data-tip');
      if (!at || !at.el) { off(); return; }
      if (cur !== at.box) off();
      cur = at.box; at.viz.show(at.el, e.clientX, e.clientY);
    });
    document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) off(); });
    document.addEventListener('focusin', (e) => {
      const at = twAt(e.target, 'data-tip');
      off();
      if (!at || !at.el) return;
      const r = at.el.getBoundingClientRect();
      cur = at.box; at.viz.show(at.el, r.right, r.top);
    });
    document.addEventListener('focusout', off);
    document.addEventListener('click', (e) => { const at = twAt(e.target, 'data-card'); if (at && at.el && at.viz.pick) twGo(at.el); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const at = twAt(e.target, 'data-card');
      if (at && at.el && at.viz.pick) { e.preventDefault(); twGo(at.el); }
    });
  }
  const vizBox = (id, h) => `<div class="rn-cb-viz" id="${id}" style="min-height:${h}px"></div>`;
  // Spodní mez 280 px: na telefonu (obal kolem 309 px) se graf kreslí ve skutečné šířce a písmo se nezmenší
  const vizWidth = (id) => { const el = $(id); return Math.max(280, (el && el.clientWidth) || 900); };
  // SVG se kreslí až po vložení do stránky, aby znalo šířku
  const fill = (id, make) => {
    const el = $(id); if (!el) return;
    const svg = make(vizWidth(id));
    el.innerHTML = svg ? `${svg}<div class="rn-tip" hidden></div>` : '<p class="rn-empty">Pro tento výběr nejsou data.</p>';
    el.style.minHeight = ''; twHover(el); twPick(el);
  };

  function renderTW(p) {
    const d = twData(), market = TW_MARKETS.some(([k]) => k === p.twm) ? p.twm : 'WORLD', view = TW_VIEWS.some(([k]) => k === p.twv) ? p.twv : 'trends';
    const win = TW_WINDOWS.some(([k]) => k === p.twd) ? p.twd : '7', days = Number(win), sort = TW_SORT.some(([k]) => k === p.twos) ? p.twos : 'ratio';
    const cov = d.meta && d.meta.coverage.find((c) => c.market === market), cards = Object.fromEntries(d.cards.map((c) => [c.key, c]));
    const useWin = view === 'trends' || view === 'outliers', demo = Boolean(d.meta && d.meta.demo);
    $('rn-tw-demo').hidden = !demo;
    $('rn-tw-markets').innerHTML = sideNav('twm', TW_MARKETS, market);
    $('rn-tw-views').innerHTML = sideNav('twv', TW_VIEWS, view, TW_ICON);
    $('rn-tw-databox').innerHTML = `<b>Stav dat</b><span>${d.meta ? `Trendy k ${twDate(d.meta.at)}` : 'Trendy zatím nejsou'}</span><span>${demo ? 'Modelová data (SYNTHETIC DEMO)' : d.meta ? 'Ruční vzorek redakce' : 'Čeká na import z tabulky redakce'}</span>`
      + (cov ? `<span>Vzorek trhu ${esc(TW_MARKET_NAME[market])}</span><big>${nf.format(cov.posts)}</big><span>příspěvků</span>` : '');
    $('rn-tw-wins').hidden = !useWin;
    $('rn-tw-wins').innerHTML = useWin ? segHtml('twd', TW_WINDOWS, win) : '';
    $('rn-tw-sort').hidden = view !== 'outliers';
    $('rn-tw-sort').innerHTML = view === 'outliers' ? segHtml('twos', TW_SORT, sort) : '';
    $('rn-tw-sub').textContent = !d.meta ? 'Vznikající kreativní trendy, odděleně pro svět, Česko a Slovensko.'
      : `Stav k ${twDate(d.meta.at)} Vzorek: ${cov ? nf.format(cov.posts) : 0} příspěvků${cov && market === 'WORLD' ? `, země ${cov.countries.join(', ')}` : ''}. Není to úplný obraz trhu.`;
    const draw = [];
    let h = '';
    if (view === 'trends') {
      const all = twTrends(d, market, days), counts = twStageCounts(all), stage = counts.some((x) => x.s === p.twst) ? p.twst : '';
      const list = stage ? all.filter((t) => t.stage === stage) : all, scored = all.filter((t) => t.status === 'scored');
      const live = all.filter((t) => t.stage === 'emerging' || t.stage === 'breakout').length, out = list.filter((t) => t.emergence == null || t.confidence == null).length;
      if (!all.length) h = twEmpty(!d.meta ? 'Zatím tu nejsou žádná data. Přibudou po ručním importu odkazů (trendwatcher/examples/import_template.csv).' : 'V tomto období nejsou v trhu ve vzorku žádné trendy. Neznamená to, že tam žádné nejsou.');
      else {
        h = twSum([[nf.format(all.length), 'trendů ve vzorku'], [nf.format(scored.length), 'se skóre'], [nf.format(live), 'vznikající a průlom'], [scored.length ? pf1.format(Math.max(...scored.map((t) => t.emergence || 0))) : null, 'nejvyšší skóre vzniku']])
          + twStageBar(counts, stage)
          + `<div class="rn-tw-card rn-cb-wide">${twHead('Mapa trendů', null)}${twNote(`Vpravo nahoře jsou trendy, které rostou a mají dost dokladů. Velikost bodu je počet autorů, barva fáze. Klik na bod otevře kartu.${out ? ` ${nf.format(out)} ${out === 1 ? 'trend' : out < 5 ? 'trendy' : 'trendů'} bez skóre nebo důvěry se nekreslí.` : ''}`)}${vizBox('rn-tw-map', 300)}${twMapTable(list)}</div>`
          + twNote('Vizuální rozbor videí není k dispozici, zvuk je jen z metadat.')
          + `<div class="rn-cb-grid">${list.map((t, i) => twCard(t, cards[t.key], i)).join('')}</div>`;
        draw.push(['rn-tw-map', (W) => twMapSvg(list, W)]);
      }
    } else if (view === 'outliers') {
      const list = twOutliers(d, market, days, sort), pts = twOutlierPts(list), ratios = list.map((x) => x.ratio).filter((v) => v != null);
      h = twNote('Videa aspoň dvakrát nad normálem autora. Srovnání je se stejně starými videi téhož autora, aspoň pěti. Video bez této historie se tu neobjeví.');
      if (list.length) {
        h += twSum([[nf.format(list.length), 'neobvyklých videí'], [nf.format(new Set(list.map((x) => x.creator)).size), 'autorů'], [ratios.length ? `${pf1.format(median(ratios))}×` : null, 'medián nad normálem'], [ratios.length ? `${pf1.format(Math.max(...ratios))}×` : null, 'nejvíc nad normálem']])
          + `<div class="rn-tw-card rn-cb-wide">${twHead('Stáří a síla videí', null)}${twNote('Čím výš, tím víc nad normálem autora (logaritmická osa). Velikost bodu jsou zhlédnutí, barva síť. Klik na bod otevře kartu.')}${netLegend(list)}${vizBox('rn-tw-osc', 280)}${twOutlierTable(list)}</div>`
          + `<div class="rn-cb-grid">${list.map((x, i) => `<article class="rn-tw-card rn-tw-tc" id="rn-tw-c${i}"><h2>${twLink(x.url, x.title || x.url)}<span class="rn-tw-big">${pf1.format(x.ratio)}× normál</span></h2><p>${esc(x.creator)} · ${esc(x.platform)} · stáří ${pf1.format(x.ageDays)} dne · ${fmtN(x.views)} zhlédnutí${x.viewsPerHour != null ? ` · ${fmtN(x.viewsPerHour)} za hodinu` : ''}</p><p>${x.trend ? `Trend: ${esc(x.trend)}. ` : ''}Původ: ${esc(TW_ORIGIN[x.origin] || x.origin)}. Srovnání s ${x.baseline} videi.</p></article>`).join('')}</div>`;
        draw.push(['rn-tw-osc', (W) => twScatterSvg(pts, {xMax: days, xLab: 'stáří (dny)', yLab: 'násobek normálu', xFmt: (v) => pf1.format(v), yFmt: (v) => `${nf.format(v)}×`, yGuide: 2, aria: 'Neobvyklá videa: stáří proti násobku normálu autora'}, W)]);
      } else h += twEmpty('V tomto období tu není žádné video s dost dlouhou historií autora.');
    } else if (view === 'creators') {
      const list = d.creators.filter((c) => c.market === market), pts = twCreatorPts(list);
      h = twNote(`Pilot počítá se 100 až 300 účty na trh. Historie začíná dnem zařazení, dřívější data tu nejsou.`);
      if (list.length) {
        const best = list.filter((c) => c.bestRatio != null);
        h += twSum([[nf.format(list.length), 'sledovaných autorů'], [nf.format(new Set(list.map((c) => c.platform)).size), 'sítí'], [nf.format(best.filter((c) => c.bestRatio >= 2).length), 's videem aspoň 2× nad normálem'], [nf.format(list.reduce((a, c) => a + (c.posts || 0), 0)), 'příspěvků ve vzorku']])
          + (pts.length ? `<div class="rn-tw-card rn-cb-wide">${twHead('Velikost účtu a nejlepší video', null)}${twNote(`Vlevo nahoře jsou malé účty, kterým se video povedlo nad jejich normál; tam trendy často začínají. Obě osy jsou logaritmické, velikost bodu je počet příspěvků.${list.length - pts.length ? ` ${nf.format(list.length - pts.length)} autorů bez velikosti účtu nebo neobvyklého videa se nekreslí.` : ''}`)}${netLegend(list)}${vizBox('rn-tw-csc', 280)}${twCreatorTable(list)}</div>` : '')
          + `<div class="rn-cb-grid">${list.map((c, i) => `<article class="rn-tw-card rn-tw-tc" id="rn-tw-c${i}"><h2>${c.url ? twLink(c.url, c.name) : esc(c.name)}<span class="rn-tagc">${esc(c.platform)}</span></h2><p>${[c.topic, c.language, twSize(c.followers)].filter(Boolean).map(esc).join(' · ')}. Sledováno od ${twDate(c.since)}</p><p>Příspěvků ve vzorku: ${nf.format(c.posts)}${c.bestRatio != null ? `. Nejlepší video: ${pf1.format(c.bestRatio)}× normál` : ''}${c.lastPost ? `. Poslední: ${twDate(c.lastPost)}` : '.'}</p>${c.note ? `<p>${esc(c.note)}</p>` : ''}</article>`).join('')}</div>`;
        if (pts.length) draw.push(['rn-tw-csc', (W) => twScatterSvg(pts, {xLog: true, xLab: 'sledující', yLab: 'nejlepší video × normál', xFmt: fmtN, yFmt: (v) => `${nf.format(v)}×`, yGuide: 2, aria: 'Sledovaní autoři: velikost účtu proti nejlepšímu videu'}, W)]);
      } else h += twEmpty('Watchlist tohoto trhu je prázdný. Přidává se přes trendwatcher/examples/watchlist_template.csv.');
    } else if (view === 'transfer') {
      const keys = new Set(d.transfers.filter((t) => market === 'WORLD' || t.market === market).map((t) => t.key));
      const flows = twFlow(d).filter((f) => keys.has(f.key)), list = d.transfers.filter((t) => t.market === market);
      const of = (s) => list.filter((t) => t.status === s).length, lags = list.map((t) => t.lagDays).filter((v) => v != null);
      h = market === 'WORLD' ? twNote('Časová osa ukazuje oba trhy. Karty s podrobnostmi jsou u Česka a Slovenska.')
        : twSum([[nf.format(list.length), 'sledovaných trendů'], [nf.format(of('early_local_adoption') + of('confirmed_local_spread')), 'už ve vzorku trhu'], [nf.format(of('potential_transfer')), 'zatím jen ve světě'], [lags.length ? `${pf1.format(median(lags))} dne` : null, 'medián odstupu za světem']]);
      if (flows.length) {
        h += `<div class="rn-tw-card rn-cb-wide">${twHead('Časová osa přenosu', flows.length)}${twNote('První zachycení ve vzorku, ne skutečný vznik. Čárkovaná čára vede k trhu, kde trend ve vzorku zatím není.')}${flowLegend()}${vizBox('rn-tw-flow', 200)}${twFlowTable(flows)}</div>`;
        draw.push(['rn-tw-flow', (W) => twFlowSvg(flows, d.meta ? String(d.meta.at).slice(0, 10) : null, W)]);
      }
      if (market !== 'WORLD') h += list.length ? `<div class="rn-cb-grid">${list.map((t) => `<article class="rn-tw-card"><h2>${esc(t.name)}<span class="rn-tagc">${esc(TW_TRANSFER[t.status] || t.status)}</span></h2><p>${esc(t.note)}${t.lagDays != null ? ` Rozestup prvních pozorování proti světu: ${pf1.format(t.lagDays)} dne.` : ''}${twPeer(t)}</p></article>`).join('')}</div>` : twEmpty('Zatím není co porovnat.');
      else if (!flows.length) h += twEmpty('Zatím není co porovnat.');
    } else if (view === 'ideas') {
      const here = new Set(twTrends(d, market).map((t) => t.key)), list = d.cards.filter((c) => c.radio_concept && here.has(c.key));
      h = list.length ? twNote('Před použitím ověřit práva k hudbě, záběrům i nápadu. Trend se má adaptovat, ne opsat.') + `<div class="rn-cb-grid">${list.map((c) => `<article class="rn-tw-card"><h2>${esc(c.name)}<span class="rn-tagc">Náročnost: ${esc(TW_CONF[c.radio_complexity] || 'neuvedena')}</span></h2><p>${esc(c.radio_concept)}</p>${c.radio_why ? `<p>Proč: ${esc(c.radio_why)}</p>` : ''}</article>`).join('')}</div>`
        : twEmpty('K trendům tohoto trhu zatím redakce nepřidala žádný nápad (trendwatcher/examples/trend_card_template.csv).');
    } else if (view === 'youtube') {
      const list = d.discovery.filter((x) => x.market === market).slice(0, 50);
      h = twNote('Oficiální žebříček YouTube podle země. Čísla jsou od YouTube a nevstupují do skóre, data se po 30 dnech mažou. Shorts z žebříčku nerozlišíme.')
        + (list.length ? `<div class="rn-cb-grid">${list.map((x) => `<article class="rn-tw-card"><p>${esc(x.country)} · ${esc(x.channel)}${x.views != null ? ` · ${fmtN(x.views)} zhlédnutí` : ''}</p><ul><li>${twLink(x.url, x.title || x.url)}</li></ul></article>`).join('')}</div>` : twEmpty('Bez klíče YouTube tu nic není.'));
    } else {
      h = d.sources.length ? `<div class="rn-cb-grid">${d.sources.map((s) => `<article class="rn-tw-card"><h2>${esc(s.label)}<span class="rn-tagc">${esc(TW_SRC[s.status] || s.status)}</span></h2><p>${esc(s.note)}</p><p>Způsob: ${esc(s.method)}. ${s.scoring ? 'Vstupuje do skóre.' : 'Do skóre nevstupuje.'} Poslední úspěšný běh: ${s.lastOk ? twDate(s.lastOk) : 'žádný.'} Příspěvků: svět ${s.records.WORLD}, Česko ${s.records.CZ}, Slovensko ${s.records.SK}.${s.lastRun && s.lastRun !== 'ok' ? ` Poslední běh skončil chybou: ${esc(s.lastNote || '')}` : ''}</p></article>`).join('')}</div>`
        : twEmpty('Stav zdrojů se objeví po prvním exportu dat.');
    }
    $('rn-tw-body').innerHTML = h;
    if (typeof window !== 'undefined') draw.forEach(([id, make]) => fill(id, make));
  }

  // Horní menu přepíná nástroje.
  globalThis.RNTW = {renderTW, tipText, twAria, httpUrl, twData, twTrends, twCard, twOutliers, twSpark, twDetail, twPeer, twSize, twOrigins, twStageCounts, twStageBar, twMapSvg, twScatterSvg, twOutlierPts, twCreatorPts, twFlow, twFlowSvg, twHover, twTable, twMapTable, twOutlierTable, twCreatorTable, twFlowTable, TW_TRANSFER_NOTE};
  if (dash.params().tool === 'tw') globalThis.RN.render();
})();
