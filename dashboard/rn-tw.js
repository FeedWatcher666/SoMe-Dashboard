// TrendWatcher: samostatný soubor, aby se rn.js vešel do limitu 256 kB na soubor. Běží po rn.js, pomůcky má z globalThis.RN.
(function () {
  const {$, dShort, esc, fmtN, jsonCell, jsonList, nf, pf1, rel, segHtml, sideNav} = globalThis.RN;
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
  const TW_FLAG = {jeden_autor: 'Táhne to jeden autor', maly_vzorek: 'Malý vzorek', placeny_obsah: 'Hodně placeného obsahu', pokles_pokryti: 'Výpadek zdroje v období', bez_predchoziho_okna: 'Není s čím srovnat', bez_prispevku_v_okne: 'Bez příspěvků v období'};
  const TW_TRANSFER = {potential_transfer: 'Možný přenos', early_local_adoption: 'První místní příklady', confirmed_local_spread: 'Doložené místní šíření', local_origin: 'Místní vznik'};
  const TW_SRC = {ACTIVE: 'Aktivní', MANUAL: 'Ručně', PENDING_ACCESS: 'Čeká na přístup', BLOCKED: 'Nedostupné', POLICY_LIMITED: 'Omezeno pravidly', NOT_CONFIGURED: 'Nenastaveno'};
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
    return `<details class="rn-tw-more"><summary>Kreativní rozbor</summary><dl>${twRow('Hook', c.hook)}${twRow('Struktura', c.structure)}${twRow('Obraz', c.visual_pattern)}${twRow('Zvuk', c.audio_pattern)}${twRow('Zapojení publika', c.interaction_mechanic)}
      ${twRow('Výchozí trh', TW_MARKET_NAME[c.origin_market])}${twRow('Nejdřív ve vzorku', TW_MARKET_NAME[c.first_seen_market])}${twRow('Naposledy ověřeno', c.last_verified_at ? twDate(c.last_verified_at) : '')}${twRow('Pokrytí', c.coverage_notes)}</dl></details>`;
  }
  function twCard(t, c) {
    const acc = t.acceleration == null ? null : (t.acceleration > 0 ? '+' : t.acceleration < 0 ? '−' : '') + pf1.format(Math.abs(t.acceleration) * 100) + ' %';
    const conf = t.confidence_label ? `důvěra ${TW_CONF[t.confidence_label]}` : 'důvěra';
    return `<article class="rn-tw-card"><h2>${esc(t.name)}<span class="rn-tagc">${esc(TW_STAGE[t.stage] || t.stage)}</span></h2>
      <div class="rn-tw-nums">${twNum('skóre vzniku', t.emergence == null ? null : pf1.format(t.emergence))}${twNum(conf, t.confidence == null ? null : pf1.format(t.confidence))}${twNum('příspěvků', t.volume)}${twNum('autorů', t.creators)}${twNum('zrychlení', acc)}</div>
      ${twSpark(t.series)}
      <p>První pozorování ve vzorku: ${twDate(t.first_observed)}${t.countries && t.countries.length ? ' · ' + esc(t.countries.join(', ')) : ''}. Vizuální rozbor není k dispozici, zvuk jen z metadat.</p>
      ${twOrigins(t.origins)}
      ${t.status !== 'scored' ? '<p>Málo dat na skóre.</p>' : ''}
      ${t.flags.length ? `<p class="rn-tw-flag">${t.flags.map((f) => esc(TW_FLAG[f] || f)).join(' · ')}</p>` : ''}
      ${t.examples.length ? `<ul>${t.examples.map((x) => `<li>${esc(x.platform)}: ${twLink(x.url, x.title || x.url)}</li>`).join('')}</ul>` : ''}${twDetail(c)}</article>`;
  }
  const twEmpty = (t) => `<div class="rn-tw-card"><p>${t}</p></div>`;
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
  function renderTW(p) {
    const d = twData(), market = TW_MARKETS.some(([k]) => k === p.twm) ? p.twm : 'WORLD', view = TW_VIEWS.some(([k]) => k === p.twv) ? p.twv : 'trends';
    const win = TW_WINDOWS.some(([k]) => k === p.twd) ? p.twd : '7', days = Number(win), sort = TW_SORT.some(([k]) => k === p.twos) ? p.twos : 'ratio';
    const cov = d.meta && d.meta.coverage.find((c) => c.market === market), cards = Object.fromEntries(d.cards.map((c) => [c.key, c]));
    const useWin = view === 'trends' || view === 'outliers';
    $('rn-tw-demo').hidden = !(d.meta && d.meta.demo);
    $('rn-tw-markets').innerHTML = sideNav('twm', TW_MARKETS, market);
    $('rn-tw-views').innerHTML = sideNav('twv', TW_VIEWS, view, TW_ICON);
    $('rn-tw-databox').innerHTML = `<b>Stav dat</b><span>${d.meta ? `Trendy k ${twDate(d.meta.at)}` : 'Trendy zatím nejsou'}</span><span>${d.meta && d.meta.demo ? 'Modelová data (SYNTHETIC DEMO)' : d.meta ? 'Ruční vzorek redakce' : 'Čeká na import z tabulky redakce'}</span>`
      + (cov ? `<span>Vzorek trhu ${esc(TW_MARKET_NAME[market])}</span><big>${nf.format(cov.posts)}</big><span>příspěvků</span>` : '');
    $('rn-tw-wins').hidden = !useWin;
    $('rn-tw-wins').innerHTML = useWin ? segHtml('twd', TW_WINDOWS, win) : '';
    $('rn-tw-sort').hidden = view !== 'outliers';
    $('rn-tw-sort').innerHTML = view === 'outliers' ? segHtml('twos', TW_SORT, sort) : '';
    $('rn-tw-sub').textContent = !d.meta ? 'Vznikající kreativní trendy, odděleně pro svět, Česko a Slovensko.'
      : `Stav k ${twDate(d.meta.at)} Vzorek: ${cov ? nf.format(cov.posts) : 0} příspěvků${cov && market === 'WORLD' ? `, země ${cov.countries.join(', ')}` : ''}. Není to úplný obraz trhu.`;
    let h = '';
    if (view === 'trends') {
      const list = twTrends(d, market, days);
      h = list.length ? list.map((t) => twCard(t, cards[t.key])).join('') : twEmpty(!d.meta ? 'Zatím tu nejsou žádná data. Přibudou po ručním importu odkazů (trendwatcher/examples/import_template.csv).' : 'V tomto období nejsou v trhu ve vzorku žádné trendy. Neznamená to, že tam žádné nejsou.');
    } else if (view === 'outliers') {
      const list = twOutliers(d, market, days, sort);
      h = twEmpty('Videa aspoň dvakrát nad normálem autora. Srovnání je se stejně starými videi téhož autora, aspoň pěti. Video bez této historie se tu neobjeví.')
        + (list.length ? list.map((x) => `<article class="rn-tw-card"><h2>${twLink(x.url, x.title || x.url)}<span class="rn-tw-big">${pf1.format(x.ratio)}× normál</span></h2><p>${esc(x.creator)} · ${esc(x.platform)} · stáří ${pf1.format(x.ageDays)} dne · ${fmtN(x.views)} zhlédnutí${x.viewsPerHour != null ? ` · ${fmtN(x.viewsPerHour)} za hodinu` : ''} · srovnání s ${x.baseline} videi</p><p>${x.trend ? `Trend: ${esc(x.trend)}. ` : ''}Původ: ${esc(TW_ORIGIN[x.origin] || x.origin)}.</p></article>`).join('') : twEmpty('V tomto období tu není žádné video s dost dlouhou historií autora.'));
    } else if (view === 'creators') {
      const list = d.creators.filter((c) => c.market === market);
      h = twEmpty(`Sledováno ${nf.format(list.length)} autorů. Pilot počítá se 100 až 300 účty na trh. Historie začíná dnem zařazení, dřívější data tu nejsou.`)
        + (list.length ? list.map((c) => `<article class="rn-tw-card"><h2>${c.url ? twLink(c.url, c.name) : esc(c.name)}<span class="rn-tagc">${esc(c.platform)}</span></h2><p>${[c.topic, c.language, twSize(c.followers)].filter(Boolean).map(esc).join(' · ')}. Sledováno od ${twDate(c.since)}</p><p>Příspěvků ve vzorku: ${nf.format(c.posts)}${c.bestRatio != null ? `. Nejlepší video: ${pf1.format(c.bestRatio)}× normál` : ''}${c.lastPost ? `. Poslední: ${twDate(c.lastPost)}` : '.'}</p>${c.note ? `<p>${esc(c.note)}</p>` : ''}</article>`).join('') : twEmpty('Watchlist tohoto trhu je prázdný. Přidává se přes trendwatcher/examples/watchlist_template.csv.'));
    } else if (view === 'transfer') {
      const list = d.transfers.filter((t) => t.market === market);
      h = market === 'WORLD' ? twEmpty('Přenos se ukazuje u Česka a Slovenska. Vyber jeden z těchto trhů.') : list.length ? list.map((t) => `<article class="rn-tw-card"><h2>${esc(t.name)}<span class="rn-tagc">${esc(TW_TRANSFER[t.status] || t.status)}</span></h2><p>${esc(t.note)}${t.lagDays != null ? ` Rozestup prvních pozorování proti světu: ${pf1.format(t.lagDays)} dne, jde o zachycení ve vzorku, ne o skutečný vznik.` : ''}${twPeer(t)}</p></article>`).join('') : twEmpty('Zatím není co porovnat.');
    } else if (view === 'ideas') {
      const here = new Set(twTrends(d, market).map((t) => t.key)), list = d.cards.filter((c) => c.radio_concept && here.has(c.key));
      h = list.length ? list.map((c) => `<article class="rn-tw-card"><h2>${esc(c.name)}<span class="rn-tagc">Náročnost: ${esc(TW_CONF[c.radio_complexity] || 'neuvedena')}</span></h2><p>${esc(c.radio_concept)}</p>${c.radio_why ? `<p>Proč: ${esc(c.radio_why)}</p>` : ''}<p class="rn-tw-flag">Před použitím ověřit práva k hudbě, záběrům i nápadu. Trend se má adaptovat, ne opsat.</p></article>`).join('') : twEmpty('K trendům tohoto trhu zatím redakce nepřidala žádný nápad (trendwatcher/examples/trend_card_template.csv).');
    } else if (view === 'youtube') {
      const list = d.discovery.filter((x) => x.market === market).slice(0, 50);
      h = `<div class="rn-tw-card"><p>Oficiální žebříček YouTube podle země. Čísla jsou od YouTube a nevstupují do skóre, data se po 30 dnech mažou. Shorts z žebříčku nerozlišíme.</p></div>`
        + (list.length ? list.map((x) => `<article class="rn-tw-card"><p>${esc(x.country)} · ${esc(x.channel)}${x.views != null ? ` · ${fmtN(x.views)} zhlédnutí` : ''}</p><ul><li>${twLink(x.url, x.title || x.url)}</li></ul></article>`).join('') : twEmpty('Bez klíče YouTube tu nic není.'));
    } else {
      h = d.sources.length ? d.sources.map((s) => `<article class="rn-tw-card"><h2>${esc(s.label)}<span class="rn-tagc">${esc(TW_SRC[s.status] || s.status)}</span></h2><p>${esc(s.note)}</p><p>Způsob: ${esc(s.method)}. ${s.scoring ? 'Vstupuje do skóre.' : 'Do skóre nevstupuje.'} Poslední úspěšný běh: ${s.lastOk ? twDate(s.lastOk) : 'žádný.'} Příspěvků: svět ${s.records.WORLD}, Česko ${s.records.CZ}, Slovensko ${s.records.SK}.${s.lastRun && s.lastRun !== 'ok' ? ` Poslední běh skončil chybou: ${esc(s.lastNote || '')}` : ''}</p></article>`).join('')
        : twEmpty('Stav zdrojů se objeví po prvním exportu dat.');
    }
    $('rn-tw-body').innerHTML = h;
  }

  // Horní menu přepíná nástroje.
  globalThis.RNTW = {renderTW, httpUrl, twData, twTrends, twCard, twOutliers, twSpark, twDetail, twPeer, twSize, twOrigins};
  if (dash.params().tool === 'tw') globalThis.RN.render();
})();
