// ContentBrain: porovná vlastní data s trendy a skládá doporučení obsahu. Běží po rn.js, rn-viz.js a rn-tw.js, pomůcky má z globalThis.RN a RNTW.
(function () {
  const {$, MIN_AGE, MT, dShort, dayDiff, esc, fmtX, hitSlotName, hitStats, indexOf, median, nf, pf1, sameStats, segHtml, sideNav, tagOdds, tagScope, tagStats} = globalThis.RN;
  const {twData, twTrends} = globalThis.RNTW;
  const CB_MARKETS = [['CZ', 'Česko'], ['SK', 'Slovensko'], ['WORLD', 'Svět']];
  const CB_VIEWS = [['plan', 'Doporučení'], ['trends', 'Trendy'], ['links', 'Souvislosti'], ['gaps', 'Mezery a rezervy'], ['how', 'Jak to počítá']];
  const CB_ICON = {plan: '<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>', trends: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    links: '<circle cx="6" cy="7" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M8 7.5l8-1M7 8.8l4 7.4M17 7.8l-4 8.4"/>', gaps: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    how: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>'};
  // Pohledy, které ukazují trendy, mají přepínač trhu; ostatní trh jen uvedou u nadpisu
  const CB_MARKET_VIEWS = ['trends', 'links'];
  const CB_DAYS = 7, CB_CONF = 50, CB_MIN = 10, CB_TAG_MIN = 20, CB_SMALL = 500;
  const CB_SHORT = ['reel', 'short'];
  const CB_LIVE = ['emerging', 'breakout'];
  const CB_RISK = {jeden_autor: 'Táhne to jeden autor.', placeny_obsah: 'Hodně placeného obsahu.'};
  // Nejde plánovat nebo by doporučení nedávalo smysl; „bez výzvy“ je jen chybějící hodnota
  const CB_SKIP = new Set(['úmrtí', 'smutek', 'obava, rozhořčení', 'bez výzvy']);
  const CB_PRIZE = /soutěž/;
  const CB_DIM = {tema: 'téma', zab: 'zabarvení', spou: 'spouštěč', cta: 'výzva'};
  const CB_DIM4 = {tema: 'téma', zab: 'zabarvení', spou: 'spouštěč', cta: 'výzvu'};
  const CB_VERDICT = {go: [0, 'Zapojit teď'], prep: [1, 'Připravit nápad'], watch: [2, 'Sledovat'], wait: [3, 'Málo dat'], skip: [4, 'Nechat být']};
  const CB_STAGE = {unverified: 'neověřeno', seed: 'zárodek', emerging: 'vznikající', breakout: 'průlom', mainstream: 'mainstream', saturated: 'nasycený', declining: 'klesající'};
  const CB_TRANSFER = {potential_transfer: 'Ve vzorku tohoto trhu zatím není.', early_local_adoption: 'První místní příklady.', confirmed_local_spread: 'Doložené místní šíření.', local_origin: 'Vznikl tady.'};
  const pc = (v) => `${Math.round(v * 100)} %`;
  const ci = (v) => v.toFixed(2).replace('.', ',');
  const accWord = (n) => (n === 1 ? 'účet' : n < 5 ? 'účty' : 'účtů');

  // Verdikt je pravidlo, ne vážené skóre: priorita se řadí podle verdiktu a skóre vzniku z TrendWatcheru
  function cbVerdict(t, card) {
    const of = (k, why) => ({k, label: CB_VERDICT[k][1], order: CB_VERDICT[k][0], why});
    if (t.status !== 'scored') return of('wait', 'Trend zatím nemá skóre, chybí příspěvky nebo srovnání.');
    if (t.stage === 'saturated' || t.stage === 'declining') return of('skip', 'Tempo kleslo pod polovinu předchozího období.');
    const risk = t.flags.map((f) => CB_RISK[f]).filter(Boolean);
    if (risk.length) return of('skip', risk.join(' '));
    if (t.flags.includes('maly_vzorek')) return of('watch', 'Malý vzorek.');
    if (t.confidence == null || t.confidence < CB_CONF) return of('watch', 'Nízká důvěra v data.');
    if (!CB_LIVE.includes(t.stage)) return of('watch', `Fáze ${CB_STAGE[t.stage] || t.stage}: zatím brzy, nebo už pozdě.`);
    if (card && card.radio_concept) return of('go', 'Trend má dost dat a redaktor k němu připravil nápad pro rádia.');
    return of('prep', 'Trend má dost dat, ale nápad pro rádia zatím chybí.');
  }

  // Kde má vybraná stanice nejlepší krátká videa: medián výkonu proti obvyklému, aspoň CB_MIN hodnocených příspěvků
  function cbPlace(m) {
    const g = new Map();
    m.scoped.forEach((r) => {
      if (!CB_SHORT.includes(r.mt) || dayDiff(m.dataDay, r.date) < MIN_AGE) return;
      const i = indexOf(r, m.base);
      if (i == null) return;
      if (!g.has(r.platform)) g.set(r.platform, []);
      g.get(r.platform).push(i);
    });
    return [...g.entries()].filter(([, v]) => v.length >= CB_MIN).map(([net, v]) => ({net, med: median(v), n: v.length})).sort((a, b) => b.med - a.med);
  }

  function cbTrends(d, market) {
    const cards = new Map(d.cards.map((c) => [c.key, c]));
    return twTrends(d, market, CB_DAYS).map((t) => {
      const card = cards.get(t.key) || null;
      return {t, card, verdict: cbVerdict(t, card), transfer: d.transfers.find((x) => x.key === t.key && x.market === market) || null};
    }).sort((a, b) => a.verdict.order - b.verdict.order || (b.t.emergence || 0) - (a.t.emergence || 0));
  }

  // Tagy se spolehlivým rozdílem za výběr; když za stanici žádný není, vezme se celá skupina a řekne se to
  function cbTags(all, m) {
    const scan = (rows, group) => {
      if (rows.length < CB_TAG_MIN) return {plus: [], minus: []};
      const S = tagStats(rows), plain = S.n - S.hits, small = rows.length < CB_SMALL, out = [];
      S.dims.forEach((d) => {
        const typical = median(d.tags.map((t) => t.plain / plain));
        d.tags.forEach((t) => { if (t.sure && !CB_SKIP.has(t.v)) out.push(Object.assign({}, t, {share: t.plain / plain, rare: t.plain / plain <= typical, group, small})); });
      });
      return {plus: out.filter((t) => t.or > 1).sort((a, b) => b.or - a.or), minus: out.filter((t) => t.or < 1).sort((a, b) => a.or - b.or)};
    };
    const own = scan(tagScope(all, m), false), group = m.station ? scan(all, true) : own;
    return {plus: own.plus.length ? own.plus : group.plus, minus: own.minus.length ? own.minus : group.minus};
  }

  // Každá karta nese hlavní číslo (num, numLab) a krátký řádek (meta); celé zdůvodnění je ve why
  function cbActions(best, tags, same) {
    const out = best.slice(0, 3).map((b) => ({kind: 'Formát a čas', title: `${MT[b.mt] || b.mt} na síti ${b.net}, ${hitSlotName(b.slot)} h`,
      num: pc(b.rate), numLab: `hitů (${nf.format(b.hits)} z ${nf.format(b.n)})`, meta: `${b.accs} ${accWord(b.accs)}`, flag: '',
      why: `${pc(b.rate)} hitů (${b.hits} z ${b.n}), srovnání uvnitř účtu, typu a měsíce (${b.comparisonN} příspěvků proti ${b.referenceN}), ${b.accs} ${accWord(b.accs)}.`, tip: false, source: 'Anatomie hitu'}));
    const tagWhy = (t) => `Retrospektivní vzorek s neověřenou distribucí: hypotéza pro experiment, ne potvrzený organický přínos. Poměr šancí u hitů ${pf1.format(t.or)}× proti běžným příspěvkům stejného účtu a typu obsahu (interval ${ci(t.lo)}–${ci(t.hi)}).`
      + `${t.or > 1 && t.rare ? ` Má to jen ${pc(t.share)} běžných příspěvků.` : ''}${t.group ? ' Platí pro celou skupinu, za stanici spolehlivý výsledek není.' : ''}${CB_PRIZE.test(t.v) ? ' Komentář bývá podmínkou účasti, proto může být interakce nadhodnocená.' : ''}`;
    const tagCard = (t, kind) => ({kind, title: t.v, num: `${pf1.format(t.or)}×`, numLab: 'poměr šancí u hitů',
      meta: `interval ${ci(t.lo)}–${ci(t.hi)} · ${pc(t.share)} běžných příspěvků${t.group ? ' · celá skupina' : ''}`,
      flag: CB_PRIZE.test(t.v) ? 'Komentář bývá podmínkou soutěže, interakce mohou být nadhodnocené.' : '', why: tagWhy(t), tip: t.small, source: 'Témata a zabarvení'});
    tags.plus.slice(0, 4).forEach((t) => out.push(tagCard(t, `Přidat ${CB_DIM4[t.k]}`)));
    tags.minus.slice(0, 2).forEach((t) => out.push(tagCard(t, `Ubrat ${CB_DIM4[t.k]}`)));
    const s = same && same.all;
    if (s && s.sure) {
      const ig = s.ig > s.fb, lead = ig ? 'Instagram' : 'Facebook', top = Math.max(s.ig, s.fb);
      out.push({kind: 'Stejný text', title: `Stejný text nejdřív na ${lead}`, num: `${nf.format(top)}×`, numLab: `vedl ${lead}`, meta: `z ${nf.format(s.ig + s.fb)} případů s jasným rozdílem`, flag: '',
        why: `Ze ${nf.format(s.ig + s.fb)} případů s jasným rozdílem vedl ${lead} ${nf.format(top)}×, u ${nf.format(s.even)} případů rozdíl jasný nebyl.`, tip: false, source: 'Stejný obsah'});
    }
    return out;
  }

  // Skládá prvky doložené každý zvlášť; soutěž do receptu nejde, protože ji interakce nadhodnocují
  function cbRecipe(best, tags) {
    const pick = (k) => tags.plus.find((t) => t.k === k && !CB_PRIZE.test(t.v)) || null;
    const b = best[0] || null, parts = [];
    if (b) parts.push(`${MT[b.mt] || b.mt} na síti ${b.net} v ${hitSlotName(b.slot)} h`);
    Object.keys(CB_DIM).forEach((k) => { const t = pick(k); if (t) parts.push(`${CB_DIM[k]}: ${t.v}`); });
    return parts;
  }

  const cbSlot = (best, net) => { const b = best.find((x) => x.net === net && CB_SHORT.includes(x.mt)); return b ? `${hitSlotName(b.slot)} h` : null; };
  function cbWhere(place, best) {
    const p = place[0];
    if (!p) return 'Pro krátká videa nemá výběr dost hodnocených příspěvků.';
    const slot = cbSlot(best, p.net);
    return `Kam: ${p.net}. Krátká videa tam mají medián ${fmtX(p.med)} obvyklého výkonu účtu (${nf.format(p.n)} příspěvků)${slot ? `, nejvíc hitů v ${slot}` : ''}.`;
  }

  // ---------- Souvislosti: vazby jen z výslovných dat, nic se nedopočítává ----------

  // Síť tagů: uzel je hodnota tagu, hrana dvojice hodnot z různých dimenzí ve stejném příspěvku
  const CB_NET_DIMS = ['tema', 'zab', 'spou', 'cta'];
  const CB_NET_COL = {tema: '#ff7a1a', zab: '#22b8cf', spou: '#a78bfa', cta: '#f06fb0'};
  const CB_NET_NODE = 20, CB_NET_PAIR = 30, CB_NET_TOP = 40, CB_NET_MIN = 200;
  const CB_NET_MODES = [['sure', 'Spolehlivá spojení'], ['top', 'Nejčastější spojení']];
  const cbSure = (o) => Boolean(o) && (o.lo > 1 || o.hi < 1);
  function cbTagNet(rows) {
    const id = (k, v) => `${k}:${v}`, nodes = new Map(), pairs = new Map();
    rows.forEach((e) => {
      const vals = CB_NET_DIMS.filter((k) => e[k] && e[k] !== 'bez výzvy').map((k) => [k, e[k]]);
      vals.forEach(([k, v], i) => {
        const n = nodes.get(id(k, v)) || {id: id(k, v), k, v, n: 0, hits: 0};
        n.n++; if (e.hit) n.hits++; nodes.set(n.id, n);
        vals.slice(i + 1).forEach(([k2, v2]) => {
          const a = id(k, v), b = id(k2, v2), key = `${a}\n${b}`, p = pairs.get(key) || {a, b, n: 0, hits: 0};
          p.n++; if (e.hit) p.hits++; pairs.set(key, p);
        });
      });
    });
    const keep = [...nodes.values()].filter((n) => n.n >= CB_NET_NODE).map((n) => Object.assign(n, tagOdds(rows, (e) => e[n.k] === n.v) || {or: null, lo: null, hi: null}));
    keep.forEach((n) => { n.sure = cbSure(n); });
    const ids = new Set(keep.map((n) => n.id));
    const links = [...pairs.values()].filter((p) => p.n >= CB_NET_PAIR && ids.has(p.a) && ids.has(p.b)).map((p) => {
      const [ka, va] = p.a.split(/:(.*)/s), [kb, vb] = p.b.split(/:(.*)/s);
      const o = tagOdds(rows, (e) => e[ka] === va && e[kb] === vb);
      return Object.assign(p, o || {or: null, lo: null, hi: null}, {sure: cbSure(o)});
    }).sort((p, q) => q.n - p.n);
    const order = (n) => CB_NET_DIMS.indexOf(n.k);
    return {n: rows.length, nodes: keep.sort((p, q) => order(p) - order(q) || q.n - p.n), links};
  }

  // Kruhové rozložení: dimenze jsou oblouky, hrany vedou středem; vrátí SVG jako text (testuje se bez prohlížeče)
  function cbTagNetSvg(net, mode, W) {
    const links = mode === 'top' ? net.links.slice(0, CB_NET_TOP) : net.links.filter((l) => l.sure);
    // Popisky míří paprskovitě ven, aby se u hustých oblouků nepřekrývaly; okraj je místo pro ně
    const small = W < 600, edge = small ? 78 : 130, H = small ? 440 : 660, cx = W / 2, cy = H / 2, R = Math.max(60, Math.min(W / 2, H / 2) - edge);
    const gap = 0.22, dims = new Set(net.nodes.map((n) => n.k)).size, step = (2 * Math.PI - gap * dims) / Math.max(1, net.nodes.length);
    const pos = new Map();
    let ang = -Math.PI / 2, prev = null;
    net.nodes.forEach((n) => {
      if (prev && prev !== n.k) ang += gap;
      pos.set(n.id, {x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang), a: ang});
      ang += step; prev = n.k;
    });
    const maxN = Math.max(1, ...net.nodes.map((n) => n.n)), maxL = Math.max(1, ...links.map((l) => l.n));
    const odds = (o) => (o.or == null ? 'poměr šancí nelze spočítat' : `poměr šancí ${pf1.format(o.or)}× (interval ${ci(o.lo)}–${ci(o.hi)})${o.sure ? '' : ', nespolehlivé'}`);
    const edges = links.map((l, i) => {
      const a = pos.get(l.a), b = pos.get(l.b), tone = !l.sure ? 'mid' : l.or > 1 ? 'up' : 'down';
      const tip = `<b>${esc(l.a.split(/:(.*)/s)[1])} + ${esc(l.b.split(/:(.*)/s)[1])}</b><div>Spolu v ${nf.format(l.n)} příspěvcích, hitů ${nf.format(l.hits)}</div><div>${esc(odds(l))}</div>`;
      return `<path class="rn-cbn-e" data-tone="${tone}" data-hl="${esc(`${l.a}|${l.b}|e${i}`)}" data-key="e${i}" data-tip="${esc(tip)}" d="M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${((a.x + b.x) / 2 * 0.3 + cx * 0.7).toFixed(1)},${((a.y + b.y) / 2 * 0.3 + cy * 0.7).toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}" stroke-width="${(1 + 4 * l.n / maxL).toFixed(1)}"/>`;
    }).join('');
    const dots = net.nodes.map((n) => {
      const p = pos.get(n.id), r = 4 + 8 * Math.sqrt(n.n / maxN), right = Math.cos(p.a) >= 0;
      const lx = p.x + Math.cos(p.a) * (r + 6), ly = p.y + Math.sin(p.a) * (r + 6), deg = (p.a * 180 / Math.PI) + (right ? 0 : 180);
      const tip = `<b>${esc(n.v)}</b><div>${esc(CB_DIM[n.k])}, ${nf.format(n.n)} příspěvků, hitů ${nf.format(n.hits)}</div><div>${esc(odds(n))}</div>`;
      return `<g class="rn-cbn-n" tabindex="0" data-hl="${esc(n.id)}" data-key="${esc(n.id)}" data-tip="${esc(tip)}"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="13" class="rn-cbn-hit"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${CB_NET_COL[n.k]}"/><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" dy="0.35em" text-anchor="${right ? 'start' : 'end'}" transform="rotate(${deg.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})">${esc(small && n.v.length > 10 ? `${n.v.slice(0, 9)}…` : n.v)}</text></g>`;
    }).join('');
    return {svg: `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Síť tagů: které téma, zabarvení, spouštěč a výzva se objevují ve stejném příspěvku">${edges}${dots}</svg>`, shown: links.length};
  }

  // Přenos mezi trhy: řádek na trend, první výskyt ve světě, v Česku a na Slovensku podle řádků transfer
  function cbFlow(d) {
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
  const CB_FLOW_COL = {WORLD: 'var(--fg2)', CZ: '#ff7a1a', SK: '#22b8cf'};
  function cbFlowSvg(flows, today, W) {
    const days = flows.flatMap((f) => [f.world, f.CZ && f.CZ.first, f.SK && f.SK.first]).filter(Boolean).concat(today ? [today] : []).sort();
    if (!flows.length || !days.length) return '';
    const small = W < 600, L = small ? 120 : 210, Rp = 56, row = 30, top = 28, H = top + flows.length * row + 10;
    const t0 = Date.parse(days[0]), t1 = Math.max(t0 + 864e5, Date.parse(days[days.length - 1]));
    const x = (iso) => L + (W - L - Rp) * (Date.parse(iso) - t0) / (t1 - t0), end = W - Rp + 14;
    const ticks = [days[0], days[Math.floor(days.length / 2)], days[days.length - 1]].filter((v, i, a) => a.indexOf(v) === i)
      .map((v) => `<text class="rn-cbf-ax" x="${x(v).toFixed(1)}" y="14" text-anchor="middle">${esc(dShort(v))}</text><line class="rn-cbf-grid" x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="20" y2="${H - 6}"/>`).join('');
    const mark = (cxv, cyv, mk, f, filled, note) => `<circle class="rn-cbf-m" cx="${cxv.toFixed(1)}" cy="${cyv}" r="6" fill="${filled ? CB_FLOW_COL[mk] : 'var(--panel)'}" stroke="${CB_FLOW_COL[mk]}" stroke-width="2" data-tip="${esc(`<b>${esc(f.name)}</b><div>${esc(note)}</div>`)}"/>`;
    const name = {CZ: 'Česko', SK: 'Slovensko'};
    const rows = flows.map((f, i) => {
      const y = top + i * row + row / 2, parts = [`<text class="rn-cbf-lab" x="${L - 12}" y="${y + 4}" text-anchor="end">${esc(small && f.name.length > 15 ? `${f.name.slice(0, 14)}…` : f.name)}</text>`];
      if (f.world) parts.push(mark(x(f.world), y, 'WORLD', f, true, `Svět: první výskyt ${dShort(f.world)}`));
      ['CZ', 'SK'].forEach((mk, j) => {
        const s = f[mk];
        if (!s) return;
        const yy = y + (j ? 5 : -5);
        if (s.first) {
          if (f.world) parts.unshift(`<line class="rn-cbf-l" x1="${x(f.world).toFixed(1)}" y1="${y}" x2="${x(s.first).toFixed(1)}" y2="${yy}" stroke="${CB_FLOW_COL[mk]}"/>`);
          parts.push(mark(x(s.first), yy, mk, f, true, `${name[mk]}: ${CB_TRANSFER[s.status] || s.status} První výskyt ${dShort(s.first)}${s.lag != null ? `, ${pf1.format(s.lag)} dne po světě` : ''}.`));
        } else if (f.world) {
          parts.unshift(`<line class="rn-cbf-l rn-cbf-wait" x1="${x(f.world).toFixed(1)}" y1="${y}" x2="${end}" y2="${yy}" stroke="${CB_FLOW_COL[mk]}"/>`);
          parts.push(mark(end, yy, mk, f, false, `${name[mk]}: ${CB_TRANSFER[s.status] || s.status}`));
        }
      });
      return parts.join('');
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Přenos trendů mezi trhy: první výskyt ve světě, v Česku a na Slovensku">${ticks}${rows}</svg>`;
  }

  // Životní cyklus: fáze × skóre vzniku, velikost podle autorů, barva podle verdiktu
  const CB_LIFE = ['seed', 'emerging', 'breakout', 'mainstream', 'saturated', 'declining'];
  function cbLife(trends) {
    const pts = trends.filter((x) => CB_LIFE.includes(x.t.stage) && x.t.emergence != null).map((x) => ({key: x.t.key, name: x.t.name, stage: x.t.stage, s: CB_LIFE.indexOf(x.t.stage), e: +x.t.emergence, creators: x.t.creators == null ? null : +x.t.creators, v: x.verdict}));
    return {pts, out: trends.length - pts.length};
  }
  function cbLifeSvg(life, W) {
    const small = W < 600, H = small ? 300 : 340, L = 36, B = 40, T = 14, cw = (W - L - 8) / CB_LIFE.length;
    const y = (e) => T + (H - T - B) * (1 - Math.max(0, Math.min(100, e)) / 100);
    const maxC = Math.max(1, ...life.pts.map((p) => p.creators || 0));
    const bands = CB_LIFE.map((s, i) => `${CB_LIVE.includes(s) ? `<rect class="rn-cbl-live" x="${(L + i * cw).toFixed(1)}" y="${T}" width="${cw.toFixed(1)}" height="${H - T - B}"/>` : ''}<text class="rn-cbl-ax" x="${(L + (i + 0.5) * cw).toFixed(1)}" y="${H - B + 16}" text-anchor="middle">${esc(CB_STAGE[s])}</text>`).join('');
    const grid = [0, 50, 100].map((e) => `<line class="rn-cbf-grid" x1="${L}" x2="${W - 8}" y1="${y(e).toFixed(1)}" y2="${y(e).toFixed(1)}"/><text class="rn-cbl-ax" x="${L - 6}" y="${(y(e) + 4).toFixed(1)}" text-anchor="end">${e}</text>`).join('');
    const live = `<text class="rn-cbl-note" x="${(L + 1.5 * cw + cw).toFixed(1)}" y="${H - 6}" text-anchor="middle">okno pro zapojení</text>`;
    const per = new Map();
    const dots = life.pts.sort((a, b) => a.v.order - b.v.order).map((p) => {
      const k = per.get(p.s) || 0; per.set(p.s, k + 1);
      const cx = L + (p.s + 0.5) * cw + ((k % 3) - 1) * Math.min(18, cw / 5), r = 5 + 9 * Math.sqrt((p.creators || 0) / maxC);
      const tip = `<b>${esc(p.name)}</b><div>${esc(p.v.label)}: ${esc(p.v.why)}</div><div>Skóre vzniku ${pf1.format(p.e)}, fáze ${esc(CB_STAGE[p.stage])}${p.creators != null ? `, ${nf.format(p.creators)} autorů` : ''}</div>`;
      const label = p.v.k === 'go' || p.v.k === 'prep' ? `<text class="rn-cbl-lab" x="${(cx + r + 4).toFixed(1)}" y="${(y(p.e) + 4).toFixed(1)}">${esc(small && p.name.length > 14 ? `${p.name.slice(0, 13)}…` : p.name)}</text>` : '';
      return `<g class="rn-cbl-p" data-v="${p.v.k}" tabindex="0" data-tip="${esc(tip)}"><circle cx="${cx.toFixed(1)}" cy="${y(p.e).toFixed(1)}" r="${r.toFixed(1)}"/>${label}</g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Trendy podle fáze a skóre vzniku">${bands}${grid}${live}${dots}</svg>`;
  }

  // Trendy a autoři: dvojdílný graf z neobvyklých videí trhu; spojuje trendy, které táhnou stejní autoři
  function cbAuthors(d, market) {
    const flags = new Map(twTrends(d, market, CB_DAYS).map((t) => [t.name, t.flags || []]));
    const links = new Map(), cs = new Map(), ts = new Map();
    d.outliers.filter((o) => o.market === market && o.creator && o.trend).forEach((o) => {
      const k = `${o.creator}\n${o.trend}`;
      links.set(k, (links.get(k) || 0) + 1);
      cs.set(o.creator, (cs.get(o.creator) || 0) + 1);
      ts.set(o.trend, (ts.get(o.trend) || 0) + 1);
    });
    const list = (m) => [...m.entries()].map(([name, n]) => ({name, n})).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));
    const L = [...links.entries()].map(([k, n]) => { const [c, t] = k.split('\n'); return {c, t, n}; });
    const trends = list(ts).map((t) => Object.assign(t, {authors: new Set(L.filter((l) => l.t === t.name).map((l) => l.c)).size, single: (flags.get(t.name) || []).includes('jeden_autor')}));
    const creators = list(cs).map((c) => Object.assign(c, {trends: new Set(L.filter((l) => l.c === c.name).map((l) => l.t)).size}));
    return {creators, trends, links: L};
  }
  function cbAuthorsSvg(g, W) {
    if (!g.links.length) return '';
    const small = W < 600, row = 28, rows = Math.max(g.creators.length, g.trends.length), H = 24 + rows * row, lx = small ? 110 : 220, rx = W - (small ? 110 : 220);
    const yc = new Map(g.creators.map((c, i) => [c.name, 24 + (i + 0.5) * row * rows / g.creators.length]));
    const yt = new Map(g.trends.map((t, i) => [t.name, 24 + (i + 0.5) * row * rows / g.trends.length]));
    const maxN = Math.max(1, ...g.links.map((l) => l.n));
    const head = `<text class="rn-cbl-ax" x="${lx}" y="12" text-anchor="end">Autoři</text><text class="rn-cbl-ax" x="${rx}" y="12">Trendy</text>`;
    const edges = g.links.map((l, i) => {
      const a = yc.get(l.c), b = yt.get(l.t), mx = (lx + rx) / 2;
      return `<path class="rn-cba-e" data-hl="${esc(`c:${l.c}|t:${l.t}|e${i}`)}" data-key="e${i}" data-tip="${esc(`<b>${esc(l.c)} → ${esc(l.t)}</b><div>${nf.format(l.n)} neobvyklých videí</div>`)}" d="M${lx + 8},${a.toFixed(1)} C${mx},${a.toFixed(1)} ${mx},${b.toFixed(1)} ${rx - 8},${b.toFixed(1)}" stroke-width="${(1.5 + 4 * l.n / maxN).toFixed(1)}"/>`;
    }).join('');
    const cut = (s) => (small && s.length > 15 ? `${s.slice(0, 14)}…` : s);
    const left = g.creators.map((c) => `<g class="rn-cba-n" tabindex="0" data-hl="${esc(`c:${c.name}`)}" data-key="${esc(`c:${c.name}`)}" data-tip="${esc(`<b>${esc(c.name)}</b><div>${nf.format(c.n)} neobvyklých videí, ${nf.format(c.trends)} ${c.trends === 1 ? 'trend' : c.trends < 5 ? 'trendy' : 'trendů'}</div>`)}"><circle cx="${lx}" cy="${yc.get(c.name).toFixed(1)}" r="6"/><text x="${lx - 12}" y="${(yc.get(c.name) + 4).toFixed(1)}" text-anchor="end">${esc(cut(c.name))}</text></g>`).join('');
    const right = g.trends.map((t) => `<g class="rn-cba-n rn-cba-t" data-single="${t.single}" tabindex="0" data-hl="${esc(`t:${t.name}`)}" data-key="${esc(`t:${t.name}`)}" data-tip="${esc(`<b>${esc(t.name)}</b><div>${nf.format(t.n)} neobvyklých videí od ${nf.format(t.authors)} ${t.authors === 1 ? 'autora' : 'autorů'}</div>${t.single ? '<div>TrendWatcher: táhne to jeden autor</div>' : ''}`)}"><rect x="${rx - 6}" y="${(yt.get(t.name) - 6).toFixed(1)}" width="12" height="12" rx="3"/><text x="${rx + 12}" y="${(yt.get(t.name) + 4).toFixed(1)}">${esc(cut(t.name))}${t.single ? ' !' : ''}</text></g>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Trendy a autoři neobvyklých videí">${head}${edges}${left}${right}</svg>`;
  }

  // Společný popisek a zvýraznění sousedů: prvek s data-key zvýrazní prvky, jejichž data-hl (klíče oddělené „|“) ho obsahuje
  function cbHover(box) {
    if (!box || !box.querySelector) return;
    const tip = box.querySelector('.rn-tip'), svg = box.querySelector('svg');
    if (!tip || !svg) return;
    // Najetí na uzel zvýrazní jeho hrany a sousední uzly, najetí na hranu jen ji a její dva uzly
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
    };
    box.onpointerleave = () => { tip.hidden = true; focus(''); };
    box.onpointermove = (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el) { tip.hidden = true; focus(''); return; }
      show(el, e.clientX, e.clientY);
      focus(el.dataset.key || '');
    };
    box.onfocusin = (e) => { const el = e.target.closest('[data-tip]'); if (!el) return; const r = el.getBoundingClientRect(); show(el, r.right, r.top); focus(el.dataset.key || ''); };
    box.onfocusout = () => { tip.hidden = true; focus(''); };
  }

  // ---------- Vykreslení ----------
  const empty = (t) => `<div class="rn-tw-card"><p>${esc(t)}</p></div>`;
  const head = (t, n) => `<h2 class="rn-cb-h">${esc(t)}${n != null ? ` <span>${nf.format(n)}</span>` : ''}</h2>`;
  const demoFlag = '<p class="rn-tw-flag">Modelová data (SYNTHETIC DEMO), nejde o skutečné trendy.</p>';
  const actCard = (a) => `<article class="rn-tw-card rn-cb-act"><div class="rn-cb-kind"><span class="rn-tagc">${esc(a.kind)}</span>${a.tip ? '<span class="rn-cb-tip">tip, malý vzorek</span>' : ''}</div>
    <h3>${esc(a.title)}</h3><div class="rn-cb-num"><b>${esc(a.num)}</b><span>${esc(a.numLab)}</span></div><p class="rn-cb-meta">${esc(a.meta)}</p>
    ${a.flag ? `<p class="rn-tw-flag">${esc(a.flag)}</p>` : ''}<details class="rn-tw-more"><summary>Proč</summary><p>${esc(a.why)}</p><p class="rn-tw-cap">Zdroj: ${esc(a.source)}.</p></details></article>`;
  // Modelové trendy (SYNTHETIC DEMO) se ukazují jen v pohledech Trendy a Souvislosti, do doporučení a mezer se nepočítají
  const CB_NO_REAL = 'Ostré trendy zatím nejsou, modelové se do doporučení nepočítají. Ostré přijdou z tabulky, kterou vyplní redakce pro TrendWatcher.';
  function trendCard(x, place, best, demo) {
    const {t, card, verdict, transfer} = x;
    const nums = [['skóre vzniku', t.emergence == null ? '—' : pf1.format(t.emergence)], ['důvěra', t.confidence == null ? '—' : pf1.format(t.confidence)], ['autorů', t.creators == null ? '—' : nf.format(t.creators)], ['fáze', CB_STAGE[t.stage] || t.stage || '—']];
    const useful = verdict.k === 'go' || verdict.k === 'prep';
    return `<article class="rn-tw-card"><h2>${esc(t.name)}<span class="rn-cb-v" data-v="${verdict.k}">${verdict.label}</span></h2>
      <div class="rn-tw-nums">${nums.map(([l, v]) => `<div><b>${esc(v)}</b>${l}</div>`).join('')}</div>
      <p>${esc(verdict.why)}${transfer && CB_TRANSFER[transfer.status] ? ` ${CB_TRANSFER[transfer.status]}` : ''}</p>
      ${card && card.radio_concept ? `<p><b>Nápad:</b> ${esc(card.radio_concept)}</p>` : ''}${useful ? `<p>${esc(cbWhere(place, best))}</p>` : ''}
      ${useful && card && card.rights_check_required ? '<p class="rn-tw-flag">Před použitím ověřit práva k hudbě, záběrům i nápadu.</p>' : ''}${demo ? demoFlag : ''}</article>`;
  }
  const vizBox = (id, h) => `<div class="rn-cb-viz" id="${id}" style="min-height:${h}px"></div>`;
  const legend = (items) => `<div class="rn-legend">${items.map(([col, label, cls]) => `<span>${col ? `<i class="rn-dot${cls ? ` ${cls}` : ''}" style="background:${col}"></i>` : ''}${esc(label)}</span>`).join('')}</div>`;
  const vizWidth = (id) => { const el = $(id); return Math.max(320, (el && el.clientWidth) || 900); };
  // SVG se kreslí až po vložení karty, aby znalo šířku; popisek je společný pro všechny vizualizace
  const fill = (id, svg) => { const el = $(id); if (!el) return; el.innerHTML = svg ? `${svg}<div class="rn-tip" hidden></div>` : '<p class="rn-empty">Pro tento výběr nejsou data.</p>'; el.style.minHeight = ''; cbHover(el); };

  function renderHow() {
    return `<div class="rn-tw-card"><h2>Co je podklad</h2><ul>
      <li>Vlastní příspěvky: stejné výpočty jako v Rádiích na sítích, celá historie výběru, hodnotí se příspěvky starší než 2 dny bez prokázané placené podpory. U neznámé distribuce není organika ověřená.</li>
      <li>Otagovaný retrospektivní vzorek s neověřenou distribucí: 2 002 příspěvků z 3. 11. 2026, poměr šancí uvnitř stejného účtu, sítě a typu obsahu.</li>
      <li>Trendy: TrendWatcher, období ${CB_DAYS} dní, vybraný trh. Modelová data (SYNTHETIC DEMO) jsou jen ukázkou v pohledech Trendy a Souvislosti, do Doporučení ani do Mezer a rezerv se nepočítají.</li></ul></div>
      <div class="rn-tw-card"><h2>Verdikt trendu</h2><ul>
      <li>Málo dat: trend nemá skóre.</li><li>Nechat být: fáze nasycený nebo klesající, případně táhne jeden autor nebo placený obsah.</li>
      <li>Sledovat: malý vzorek, důvěra pod ${CB_CONF}, nebo jiná fáze než vznikající a průlom.</li>
      <li>Připravit nápad: splňuje vše, ale redaktor nedoplnil nápad pro rádia.</li><li>Zapojit teď: splňuje vše a nápad existuje.</li></ul></div>
      <div class="rn-tw-card"><h2>Souvislosti</h2><ul>
      <li>Síť tagů: uzel je hodnota tagu s aspoň ${CB_NET_NODE} příspěvky, čára dvojice ze stejného příspěvku s aspoň ${CB_NET_PAIR} příspěvky. Zelená a červená jen tam, kde interval poměru šancí neobsahuje 1.</li>
      <li>Přenos mezi trhy: první výskyt trendu ve vzorku světa, Česka a Slovenska z TrendWatcheru. Prázdné kolečko znamená, že ve vzorku trhu zatím není.</li>
      <li>Životní cyklus: fáze a skóre vzniku z TrendWatcheru, velikost podle počtu autorů. Trendy bez fáze nebo skóre se nekreslí.</li>
      <li>Trendy a autoři: jen neobvyklá videa, kde TrendWatcher uvádí autora i trend.</li></ul></div>
      <div class="rn-tw-card"><h2>Co doporučení neumí</h2><ul>
      <li>Trendy jsou kreativní postupy, ne témata, proto se s vlastními daty porovnávají přes krátká videa, ne přes obsah.</li>
      <li>Výkon krátkých videí je proti obvyklému příspěvku téhož účtu na téže síti. Ukazuje, kde krátké video předčí zbytek účtu, ne kde má nejvíc diváků.</li>
      <li>Recept skládá prvky doložené každý zvlášť, kombinace jako celek ověřená není.</li>
      <li>Cílové skupiny stanic v datech nejsou. Zjištění ukazují souvislost, ne příčinu.</li>
      <li>Témata jako úmrtí, smutek nebo rozhořčení se nedoporučují, i když u hitů vycházejí častěji.</li></ul></div>`;
  }

  function renderLinks(m, p, d, demo, all, market) {
    const own = tagScope(all, m), useGroup = Boolean(m.station) && own.length < CB_NET_MIN, rows = useGroup ? all : own;
    const net = rows.length >= CB_NET_MIN ? cbTagNet(rows) : null, mode = CB_NET_MODES.some(([k]) => k === p.cbn) ? p.cbn : 'sure';
    const mk = CB_MARKETS.find(([k]) => k === market)[1];
    const plus = net ? net.links.filter((l) => l.sure && l.or > 1).sort((a, b) => b.or - a.or).slice(0, 6) : [];
    const minus = net ? net.links.filter((l) => l.sure && l.or < 1).sort((a, b) => a.or - b.or).slice(0, 4) : [];
    const pairName = (l) => `${l.a.split(/:(.*)/s)[1]} + ${l.b.split(/:(.*)/s)[1]}`;
    const table = (list, title) => (list.length ? `<table class="rn-table"><thead><tr><th>${esc(title)}</th><th>Příspěvků</th><th>Hitů</th><th>Poměr šancí</th></tr></thead><tbody>${list.map((l) => `<tr><td>${esc(pairName(l))}</td><td>${nf.format(l.n)}</td><td>${nf.format(l.hits)}</td><td>${pf1.format(l.or)}× (${ci(l.lo)}–${ci(l.hi)})</td></tr>`).join('')}</tbody></table>` : '');
    const tagPart = net ? `<article class="rn-tw-card rn-cb-wide"><h2>Co se v našich příspěvcích spojuje<span class="rn-cb-seg rn-seg">${segHtml('cbn', CB_NET_MODES, mode)}</span></h2>
      <p>Téma, zabarvení, spouštěč a výzva, které se objevují ve stejném příspěvku. ${nf.format(net.n)} otagovaných příspěvků ${useGroup ? 'celé skupiny (za stanici jich je málo)' : m.station ? `stanice ${esc(m.station)}` : 'celé skupiny'}, polovina z nich hity. Najetím na uzel uvidíte jeho spojení.</p>
      ${legend(Object.keys(CB_NET_COL).map((k) => [CB_NET_COL[k], CB_DIM[k]]).concat([['var(--ok)', 'spojení častější u hitů'], ['var(--bad)', 'spojení vzácnější u hitů'], [null, 'šedá: rozdíl není spolehlivý; tloušťka: počet příspěvků']]))}
      ${vizBox('rn-cb-net', 460)}
      <div class="rn-cb-tables">${table(plus, 'Spojení častější u hitů')}${table(minus, 'Spojení vzácnější u hitů')}</div>
      <p class="rn-tw-cap">Retrospektivní vzorek s neověřenou distribucí, poměr šancí uvnitř stejného účtu, sítě a typu obsahu. Ukazuje souvislost, ne příčinu. „Bez výzvy“ je chybějící hodnota, v síti není.</p></article>`
      : empty(`Síť tagů potřebuje aspoň ${CB_NET_MIN} otagovaných příspěvků, výběr jich má ${nf.format(rows.length)}.`);
    const flows = cbFlow(d), life = cbLife(cbTrends(d, market)), auth = cbAuthors(d, market);
    const flowPart = `<article class="rn-tw-card rn-cb-wide"><h2>Jak trendy přecházejí mezi trhy</h2><p>První výskyt každého trendu ve vzorku světa, Česka a Slovenska. Čára vede od světa k místnímu trhu, čárkovaná k trhu, kde trend zatím není.</p>
      ${legend([['var(--fg2)', 'Svět'], ['#ff7a1a', 'Česko'], ['#22b8cf', 'Slovensko'], [null, 'plné kolečko: doložený výskyt, prázdné: zatím ne']])}${vizBox('rn-cb-flow', 200)}${demo ? demoFlag : ''}</article>`;
    const lifePart = `<article class="rn-tw-card rn-cb-wide"><h2>Kde jsou trendy v životním cyklu: ${esc(mk)}</h2><p>Fáze a skóre vzniku trendů za ${CB_DAYS} dní. Zvýrazněné pásmo je okno pro zapojení, velikost kolečka je počet autorů.${life.out ? ` ${nf.format(life.out)} trendů bez fáze nebo skóre se nekreslí.` : ''}</p>
      ${legend([['var(--ok)', 'Zapojit teď'], ['var(--warn)', 'Připravit nápad'], ['var(--info)', 'Sledovat'], ['var(--muted)', 'Nechat být nebo málo dat']])}${vizBox('rn-cb-life', 300)}${demo ? demoFlag : ''}</article>`;
    const authPart = `<article class="rn-tw-card rn-cb-wide"><h2>Kdo trendy táhne: ${esc(mk)}</h2><p>Autoři neobvyklých videí a trendy, ke kterým videa patří. Tloušťka čáry je počet videí.</p>${legend([['var(--cyan)', 'autor'], ['var(--accent)', 'trend'], ['var(--bad)', 'trend, který podle TrendWatcheru táhne jeden autor (!)']])}${vizBox('rn-cb-auth', 160)}${demo ? demoFlag : ''}</article>`;
    return {html: tagPart + (flows.length ? flowPart : empty('Přenos mezi trhy zatím v datech není.')) + (life.pts.length ? lifePart : empty('V tomto trhu nejsou trendy s fází a skóre.')) + (auth.links.length ? authPart : empty('V tomto trhu nejsou neobvyklá videa s autorem a trendem.')),
      draw: () => {
        if (net) { const r = cbTagNetSvg(net, mode, vizWidth('rn-cb-net')); fill('rn-cb-net', r.shown ? r.svg : ''); }
        if (flows.length) fill('rn-cb-flow', cbFlowSvg(flows, d.meta ? String(d.meta.at).slice(0, 10) : null, vizWidth('rn-cb-flow')));
        if (life.pts.length) fill('rn-cb-life', cbLifeSvg(life, vizWidth('rn-cb-life')));
        if (auth.links.length) fill('rn-cb-auth', cbAuthorsSvg(auth, vizWidth('rn-cb-auth')));
      }};
  }

  function renderCB(m, p) {
    const d = twData(), market = CB_MARKETS.some(([k]) => k === p.cbm) ? p.cbm : 'CZ', view = CB_VIEWS.some(([k]) => k === p.cbv) ? p.cbv : 'plan';
    const body = $('rn-cb-body'), demo = Boolean(d.meta && d.meta.demo), mk = CB_MARKETS.find(([k]) => k === market)[1];
    $('rn-cb-demo').hidden = !demo || !CB_MARKET_VIEWS.includes(view);
    $('rn-cb-views').innerHTML = sideNav('cbv', CB_VIEWS, view, CB_ICON);
    $('rn-cb-markets').innerHTML = CB_MARKET_VIEWS.includes(view) ? sideNav('cbm', CB_MARKETS, market) : '';
    $('rn-cb-mbox').hidden = !CB_MARKET_VIEWS.includes(view);
    let res = null;
    try { res = dash.data('tagy'); } catch (e) { res = null; }
    const all = res && res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    $('rn-cb-databox').innerHTML = `<b>Stav dat</b><span>${m ? `Vlastní příspěvky do ${dShort(m.dataDay)}` : 'Načítám data…'}</span><span>${d.meta ? `Trendy k ${dShort(String(d.meta.at).slice(0, 10))}${demo ? ', modelová data' : ''}` : 'Trendy zatím nejsou'}</span>`
      + (all.length ? `<span>Otagovaný vzorek</span><big>${nf.format(all.length)}</big><span>příspěvků</span>` : '');
    if (!m) { $('rn-cb-sub').textContent = 'Načítám data…'; $('rn-cb-stations').innerHTML = ''; body.innerHTML = ''; return; }
    $('rn-cb-stations').innerHTML = sideNav('cbs', [['', 'Celá skupina']].concat(m.stations.map((s) => [s, s])), m.station);
    $('rn-cb-sub').textContent = `${m.station || 'Celá skupina'}: vlastní příspěvky do ${dShort(m.dataDay)}, trendy ${d.meta ? `k ${dShort(String(d.meta.at).slice(0, 10))}` : 'zatím nejsou'}`;
    if (view === 'how') { body.innerHTML = renderHow(); return; }
    if (view === 'links') {
      const r = renderLinks(m, p, d, demo, all, market);
      body.innerHTML = r.html;
      if (typeof window !== 'undefined') r.draw();
      return;
    }
    const best = hitStats(m.scoped, m.base, m.dataDay).best, tags = cbTags(all, m), place = cbPlace(m), trends = cbTrends(d, market);
    if (view === 'trends') {
      if (!trends.length) { body.innerHTML = empty(d.meta ? `V trhu ${mk} nejsou za ${CB_DAYS} dní žádné trendy ve vzorku.` : 'Trendy zatím nejsou. Přibudou s exportem z TrendWatcheru.'); return; }
      const life = cbLife(trends), groups = Object.keys(CB_VERDICT).map((k) => [k, trends.filter((x) => x.verdict.k === k)]).filter(([, xs]) => xs.length);
      body.innerHTML = (life.pts.length ? `<article class="rn-tw-card rn-cb-wide"><h2>Kde jsou trendy v životním cyklu</h2>${legend([['var(--ok)', 'Zapojit teď'], ['var(--warn)', 'Připravit nápad'], ['var(--info)', 'Sledovat'], ['var(--muted)', 'Nechat být nebo málo dat']])}${vizBox('rn-cb-life', 300)}${demo ? demoFlag : ''}</article>` : '')
        + groups.map(([k, xs]) => head(CB_VERDICT[k][1], xs.length) + `<div class="rn-cb-grid">${xs.map((x) => trendCard(x, place, best, demo)).join('')}</div>`).join('');
      if (typeof window !== 'undefined' && life.pts.length) fill('rn-cb-life', cbLifeSvg(life, vizWidth('rn-cb-life')));
      return;
    }
    if (view === 'gaps') {
      const rare = tags.plus.filter((t) => t.rare), over = tags.minus.filter((t) => !t.rare), noIdea = demo ? [] : trends.filter((x) => x.verdict.k === 'prep');
      const line = (t) => `<article class="rn-tw-card rn-cb-act"><div class="rn-cb-kind"><span class="rn-tagc">${esc(CB_DIM[t.k])}</span>${t.small ? '<span class="rn-cb-tip">tip, malý vzorek</span>' : ''}</div><h3>${esc(t.v)}</h3>
        <div class="rn-cb-num"><b>${pf1.format(t.or)}×</b><span>poměr šancí u hitů</span></div><p class="rn-cb-meta">${pc(t.share)} běžných příspěvků${t.group ? ' · celá skupina' : ''}</p></article>`;
      body.innerHTML = head('Funguje, ale děláme to málo', rare.length) + (rare.length ? `<div class="rn-cb-grid">${rare.map(line).join('')}</div>` : empty('Žádný spolehlivě silný tag není málo využitý.'))
        + head('Děláme to často, u hitů je to vzácnější', over.length) + (over.length ? `<div class="rn-cb-grid">${over.map(line).join('')}</div>` : empty('Nic takového data neukazují.'))
        + head(`Trendy bez nápadu pro rádia: ${mk}`, noIdea.length) + (noIdea.length ? `<div class="rn-cb-grid">${noIdea.map((x) => trendCard(x, place, best, demo)).join('')}</div>` : empty(demo ? CB_NO_REAL : 'Žádný použitelný trend nečeká na nápad.'));
      return;
    }
    const same = m.net ? null : sameStats(m.scoped, m.base, m.dataDay), acts = cbActions(best, tags, same), recipe = cbRecipe(best, tags), go = demo ? [] : trends.filter((x) => x.verdict.k === 'go').slice(0, 3);
    const note = `<details class="rn-tw-more rn-cb-note"><summary>Jak číst doporučení</summary><p>Ve výběru: organických ${nf.format(m.counts.organic)}, placených ${nf.format(m.counts.paid)}, distribuce neznámá ${nf.format(m.counts.distributionUnknown)}. Výkonová srovnání vynechávají jen prokazatelně placené příspěvky, u neznámé distribuce není organika ověřená; měřítko je z celého aktuálního výřezu, ne historický stav.</p>
      <p>Všechna doporučení jsou observační screening po zohlednění složení dat: hypotézy k ověření experimentem, ne příčiny. Tagy pocházejí z retrospektivního vzorku s neověřenou distribucí. Karta „tip“ stojí na výběru pod ${nf.format(CB_SMALL)} otagovaných příspěvků.</p></details>`;
    body.innerHTML = note + (recipe.length ? `<article class="rn-tw-card rn-cb-recipe"><h2>Recept na příští příspěvek</h2><div class="rn-cb-chips">${recipe.map((x) => `<span>${esc(x)}</span>`).join('')}</div><p class="rn-tw-cap">Každý prvek je doložený zvlášť, kombinace jako celek ověřená není. Soutěže v receptu nejsou, jejich interakce bývají nadhodnocené.</p></article>` : '')
      + head('Z vlastních dat', acts.length) + (acts.length ? `<div class="rn-cb-grid">${acts.map(actCard).join('')}</div>` : empty('Výběr nemá dost dat na spolehlivé doporučení.'))
      + head(`Trendy, které jde zapojit: ${mk}`, go.length) + (go.length ? `<div class="rn-cb-grid">${go.map((x) => trendCard(x, place, best, demo)).join('')}</div>` : empty(demo ? CB_NO_REAL : d.meta ? 'V tomto trhu teď žádný trend nesplňuje podmínky pro zapojení.' : 'Trendy zatím nejsou. Přibudou s exportem z TrendWatcheru.'));
  }

  globalThis.RNCB = {renderCB, cbVerdict, cbPlace, cbTrends, cbTags, cbActions, cbRecipe, cbTagNet, cbTagNetSvg, cbFlow, cbFlowSvg, cbLife, cbLifeSvg, cbAuthors, cbAuthorsSvg};
  if (dash.params().tool === 'cb') globalThis.RN.render();
})();
