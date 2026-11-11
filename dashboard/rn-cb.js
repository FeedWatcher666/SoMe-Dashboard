// ContentBrain: porovná vlastní data s trendy a skládá doporučení obsahu. Běží po rn.js a rn-tw.js, pomůcky má z globalThis.RN a RNTW.
(function () {
  const {$, MIN_AGE, MT, dShort, dayDiff, esc, fmtX, hitSlotName, hitStats, indexOf, median, nf, pf1, sameStats, segHtml, tagScope, tagStats} = globalThis.RN;
  const {twData, twTrends} = globalThis.RNTW;
  const CB_MARKETS = [['CZ', 'Česko'], ['SK', 'Slovensko'], ['WORLD', 'Svět']];
  const CB_VIEWS = [['plan', 'Doporučení'], ['trends', 'Trendy × naše data'], ['gaps', 'Mezery a rezervy'], ['how', 'Jak to počítá']];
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

  function cbActions(best, tags, same) {
    const out = best.slice(0, 3).map((b) => ({kind: 'Formát a čas', title: `${MT[b.mt] || b.mt} na síti ${b.net}, ${hitSlotName(b.slot)} h`,
      why: `${pc(b.rate)} hitů (${b.hits} z ${b.n}), srovnání uvnitř účtu, typu a měsíce (${b.comparisonN} příspěvků proti ${b.referenceN}), ${b.accs} ${b.accs === 1 ? 'účet' : b.accs < 5 ? 'účty' : 'účtů'}.`, tip: false, source: 'Anatomie hitu'}));
    const tagWhy = (t) => `Retrospektivní vzorek s neověřenou distribucí: hypotéza pro experiment, ne potvrzený organický přínos. Poměr šancí u hitů ${pf1.format(t.or)}× proti běžným příspěvkům stejného účtu a typu obsahu (interval ${ci(t.lo)}–${ci(t.hi)}).`
      + `${t.or > 1 && t.rare ? ` Má to jen ${pc(t.share)} běžných příspěvků.` : ''}${t.group ? ' Platí pro celou skupinu, za stanici spolehlivý výsledek není.' : ''}${CB_PRIZE.test(t.v) ? ' Komentář bývá podmínkou účasti, proto může být interakce nadhodnocená.' : ''}`;
    tags.plus.slice(0, 4).forEach((t) => out.push({kind: `Přidat ${CB_DIM4[t.k]}`, title: t.v, why: tagWhy(t), tip: t.small, source: 'Témata a zabarvení'}));
    tags.minus.slice(0, 2).forEach((t) => out.push({kind: `Ubrat ${CB_DIM4[t.k]}`, title: t.v, why: tagWhy(t), tip: t.small, source: 'Témata a zabarvení'}));
    const s = same && same.all;
    if (s && s.sure) {
      const ig = s.ig > s.fb, lead = ig ? 'Instagram' : 'Facebook';
      out.push({kind: 'Stejný text', title: `Stejný text nejdřív na ${lead}`, why: `Ze ${nf.format(s.ig + s.fb)} případů s jasným rozdílem vedl ${lead} ${nf.format(Math.max(s.ig, s.fb))}×, u ${nf.format(s.even)} případů rozdíl jasný nebyl.`, tip: false, source: 'Stejný obsah'});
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

  const actCard = (a) => `<article class="rn-tw-card"><h2>${esc(a.title)}<span class="rn-tagc">${esc(a.kind)}</span></h2><p>${esc(a.why)}</p><p class="rn-tw-cap">Zdroj: ${esc(a.source)}. ${a.tip ? 'Malý vzorek, ber jako tip.' : 'Observační screening po zohlednění složení dat; ověřit experimentem, nejde o příčinu.'}</p></article>`;
  const empty = (t) => `<div class="rn-tw-card"><p>${esc(t)}</p></div>`;
  // Modelové trendy (SYNTHETIC DEMO) se ukazují jen na záložce Trendy × naše data, do doporučení a mezer se nepočítají
  const CB_NO_REAL = 'Ostré trendy zatím nejsou, modelové se do doporučení nepočítají. Ostré přijdou z tabulky, kterou vyplní redakce pro TrendWatcher.';
  function trendCard(x, place, best, demo) {
    const {t, card, verdict, transfer} = x;
    const nums = [['skóre vzniku', t.emergence == null ? '—' : pf1.format(t.emergence)], ['důvěra', t.confidence == null ? '—' : pf1.format(t.confidence)], ['autorů', t.creators == null ? '—' : nf.format(t.creators)], ['fáze', CB_STAGE[t.stage] || t.stage || '—']];
    const useful = verdict.k === 'go' || verdict.k === 'prep';
    return `<article class="rn-tw-card"><h2>${esc(t.name)}<span class="rn-cb-v" data-v="${verdict.k}">${verdict.label}</span></h2>
      <div class="rn-tw-nums">${nums.map(([l, v]) => `<div><b>${esc(v)}</b>${l}</div>`).join('')}</div>
      <p>${esc(verdict.why)}${transfer && CB_TRANSFER[transfer.status] ? ` ${CB_TRANSFER[transfer.status]}` : ''}</p>
      ${card && card.radio_concept ? `<p><b>Nápad:</b> ${esc(card.radio_concept)}</p>` : ''}${useful ? `<p>${esc(cbWhere(place, best))}</p>` : ''}
      ${useful && card && card.rights_check_required ? '<p class="rn-tw-flag">Před použitím ověřit práva k hudbě, záběrům i nápadu.</p>' : ''}${demo ? '<p class="rn-tw-flag">Modelový trend, nejde o skutečná data.</p>' : ''}</article>`;
  }

  function renderHow() {
    return `<div class="rn-tw-card"><h2>Co je podklad</h2><ul>
      <li>Vlastní příspěvky: stejné výpočty jako v Rádiích na sítích, celá historie výběru, hodnotí se příspěvky starší než 2 dny bez prokázané placené podpory. U neznámé distribuce není organika ověřená.</li>
      <li>Otagovaný retrospektivní vzorek s neověřenou distribucí: 2 002 příspěvků z 3. 11. 2026, poměr šancí uvnitř stejného účtu, sítě a typu obsahu.</li>
      <li>Trendy: TrendWatcher, období ${CB_DAYS} dní, vybraný trh. Modelová data (SYNTHETIC DEMO) jsou jen ukázkou na záložce Trendy × naše data, do Doporučení ani do Mezer a rezerv se nepočítají.</li></ul></div>
      <div class="rn-tw-card"><h2>Verdikt trendu</h2><ul>
      <li>Málo dat: trend nemá skóre.</li><li>Nechat být: fáze nasycený nebo klesající, případně táhne jeden autor nebo placený obsah.</li>
      <li>Sledovat: malý vzorek, důvěra pod ${CB_CONF}, nebo jiná fáze než vznikající a průlom.</li>
      <li>Připravit nápad: splňuje vše, ale redaktor nedoplnil nápad pro rádia.</li><li>Zapojit teď: splňuje vše a nápad existuje.</li></ul></div>
      <div class="rn-tw-card"><h2>Co doporučení neumí</h2><ul>
      <li>Trendy jsou kreativní postupy, ne témata, proto se s vlastními daty porovnávají přes krátká videa, ne přes obsah.</li>
      <li>Výkon krátkých videí je proti obvyklému příspěvku téhož účtu na téže síti. Ukazuje, kde krátké video předčí zbytek účtu, ne kde má nejvíc diváků.</li>
      <li>Recept skládá prvky doložené každý zvlášť, kombinace jako celek ověřená není.</li>
      <li>Cílové skupiny stanic v datech nejsou. Zjištění ukazují souvislost, ne příčinu.</li>
      <li>Témata jako úmrtí, smutek nebo rozhořčení se nedoporučují, i když u hitů vycházejí častěji.</li></ul></div>`;
  }

  function renderCB(m, p) {
    const d = twData(), market = CB_MARKETS.some(([k]) => k === p.cbm) ? p.cbm : 'CZ', view = CB_VIEWS.some(([k]) => k === p.cbv) ? p.cbv : 'plan';
    const body = $('rn-cb-body'), demo = Boolean(d.meta && d.meta.demo);
    $('rn-cb-demo').hidden = !demo || view !== 'trends';
    $('rn-cb-views').innerHTML = segHtml('cbv', CB_VIEWS, view);
    $('rn-cb-markets').innerHTML = segHtml('cbm', CB_MARKETS, market);
    if (!m) { $('rn-cb-sub').textContent = 'Načítám data…'; $('rn-cb-stations').innerHTML = ''; body.innerHTML = ''; return; }
    $('rn-cb-stations').innerHTML = segHtml('cbs', [['', 'Celá skupina']].concat(m.stations.map((s) => [s, s])), m.station);
    $('rn-cb-sub').textContent = `${m.station || 'Celá skupina'}: vlastní příspěvky do ${dShort(m.dataDay)}, trendy ${d.meta ? `k ${dShort(String(d.meta.at).slice(0, 10))}` : 'zatím nejsou'}`;
    if (view === 'how') { body.innerHTML = renderHow(); return; }
    let res = null;
    try { res = dash.data('tagy'); } catch (e) { res = null; }
    const all = res && res.status === 'ok' && Array.isArray(res.data) ? res.data : [];
    const best = hitStats(m.scoped, m.base, m.dataDay).best, tags = cbTags(all, m), place = cbPlace(m), trends = cbTrends(d, market);
    const eligibility = `<p class="rn-tw-cap">Ve výběru: organických ${m.counts.organic}, placených ${m.counts.paid}, distribuce neznámá ${m.counts.distributionUnknown}. Výkonová srovnání vynechávají jen prokazatelně placené příspěvky, u neznámé distribuce není organika ověřená; měřítko je z celého aktuálního výřezu, ne historický stav.</p>`;
    const head = (t) => `<h2 class="rn-cb-h">${esc(t)}</h2>`;
    if (view === 'trends') {
      body.innerHTML = trends.length ? trends.map((x) => trendCard(x, place, best, demo)).join('') : empty(d.meta ? 'V tomto trhu nejsou za 7 dní žádné trendy ve vzorku.' : 'Trendy zatím nejsou. Přibudou s exportem z TrendWatcheru.');
      return;
    }
    if (view === 'gaps') {
      const rare = tags.plus.filter((t) => t.rare), over = tags.minus.filter((t) => !t.rare), noIdea = demo ? [] : trends.filter((x) => x.verdict.k === 'prep');
      const line = (t) => `<article class="rn-tw-card"><h2>${esc(t.v)}<span class="rn-tagc">${esc(CB_DIM[t.k])}</span></h2><p>${pf1.format(t.or)}× u hitů, ${pc(t.share)} běžných příspěvků${t.group ? ', platí pro celou skupinu' : ''}${t.small ? ', malý vzorek' : ''}.</p></article>`;
      body.innerHTML = head('Funguje, ale děláme to málo') + (rare.length ? rare.map(line).join('') : empty('Žádný spolehlivě silný tag není málo využitý.'))
        + head('Děláme to často, u hitů je to vzácnější') + (over.length ? over.map(line).join('') : empty('Nic takového data neukazují.'))
        + head('Trendy bez nápadu pro rádia') + (noIdea.length ? noIdea.map((x) => trendCard(x, place, best, demo)).join('') : empty(demo ? CB_NO_REAL : 'Žádný použitelný trend nečeká na nápad.'));
      return;
    }
    const same = m.net ? null : sameStats(m.scoped, m.base, m.dataDay), acts = cbActions(best, tags, same), recipe = cbRecipe(best, tags), go = demo ? [] : trends.filter((x) => x.verdict.k === 'go').slice(0, 3);
    body.innerHTML = eligibility + (recipe.length ? `<article class="rn-tw-card rn-cb-recipe"><h2>Recept na příští příspěvek</h2><p>${recipe.map(esc).join(' · ')}</p><p class="rn-tw-cap">Každý prvek je doložený zvlášť, kombinace jako celek ověřená není. Tagové prvky mají neověřenou distribuci. Soutěže v receptu nejsou, jejich interakce bývají nadhodnocené.</p></article>` : '')
      + head('Z vlastních dat') + (acts.length ? acts.map(actCard).join('') : empty('Výběr nemá dost dat na spolehlivé doporučení.'))
      + head('Trendy, které jde zapojit') + (go.length ? go.map((x) => trendCard(x, place, best, demo)).join('') : empty(demo ? CB_NO_REAL : d.meta ? 'V tomto trhu teď žádný trend nesplňuje podmínky pro zapojení.' : 'Trendy zatím nejsou. Přibudou s exportem z TrendWatcheru.'));
  }

  globalThis.RNCB = {renderCB, cbVerdict, cbPlace, cbTrends, cbTags, cbActions, cbRecipe};
  if (dash.params().tool === 'cb') globalThis.RN.render();
})();
