// Experimenty: hypotéza, varianty A/B z vybraných příspěvků archivu, primární metrika, referenční skupina, termín a verdikt.
// Experimenty zakládá redakce formulářem; ukládají se ve sdíleném úložišti dashboardu (PATH) a čte je datová sada „experimenty“.
// Samostatný soubor kvůli limitu 256 kB na rn.js. Běží po rn.js, pomůcky má z globalThis.RN.
(function () {
  const {$, esc, fmtN, nf, pf1, dShort, dLong, dayDiff, addDays, median, MT, NET_COL, jsonList, toast, prepared} = globalThis.RN;
  const PATH = 'data/redakce/experimenty';
  // MIN_N: nejméně dozrálých příspěvků s hodnotou v každé variantě; VERDICT_AGE: příspěvek dozrává 7 dní (matice, část 4);
  // REF_MIN: nejmenší referenční skupina; COV_MIN: metrika jde jako primární jen s pokrytím aspoň 80 % ve formátu;
  // DIFF_MIN: rozdíl mediánů pod 10 % je „bez jasného rozdílu“
  const MIN_N = 3, VERDICT_AGE = 7, REF_MIN = 10, COV_MIN = 0.8, DIFF_MIN = 0.1, PICK_STEP = 40;

  // ---------- metriky z archivu ----------
  const ratio = (a, b) => (a != null && b != null && b > 0 ? a / b : null);
  // kind: arch = sloupec archivu, calc = odvozeno ze sloupců archivu (jmenovatel v den)
  const METRICS = [
    {k: 'saveRate', label: 'Save Rate', unit: 'pct', kind: 'calc', den: 'uložení ÷ dosah', f: (r) => ratio(r.saves, r.reach)},
    {k: 'shareRate', label: 'Share Rate', unit: 'pct', kind: 'calc', den: 'sdílení ÷ dosah', f: (r) => ratio(r.shares, r.reach)},
    {k: 'commentRate', label: 'Komentáře na dosah', unit: 'pct', kind: 'calc', den: 'komentáře ÷ dosah', f: (r) => ratio(r.comments, r.reach)},
    {k: 'erReach', label: 'Míra interakce', unit: 'pct', kind: 'calc', den: 'interakce ÷ dosah', f: (r) => ratio(r.inter, r.reach)},
    {k: 'attention', label: 'Attention Rate', unit: 'pct', kind: 'calc', den: 'průměrná doba sledování ÷ délka videa; přes 100 % = opakované přehrání', f: (r) => ratio(r.watchS, r.durS)},
    {k: 'inter', label: 'Interakce', unit: 'n', kind: 'arch', den: 'reakce + komentáře + sdílení + uložení', f: (r) => r.inter},
    {k: 'comments', label: 'Komentáře', unit: 'n', kind: 'arch', den: 'počet', f: (r) => r.comments},
    {k: 'shares', label: 'Sdílení', unit: 'n', kind: 'arch', den: 'počet', f: (r) => r.shares},
    {k: 'saves', label: 'Uložení', unit: 'n', kind: 'arch', den: 'počet', f: (r) => r.saves},
    {k: 'clicks', label: 'Prokliky', unit: 'n', kind: 'arch', den: 'počet kliknutí na odkaz', f: (r) => r.clicks},
    {k: 'views', label: 'Zhlédnutí', unit: 'n', kind: 'arch', den: 'počet', f: (r) => r.views},
    {k: 'reach', label: 'Dosah', unit: 'n', kind: 'arch', den: 'unikátní účty', f: (r) => r.reach},
    {k: 'watch', label: 'Průměrná doba sledování', unit: 's', kind: 'arch', den: 'sekundy', f: (r) => r.watchS},
    {k: 'completion', label: 'Dokoukanost', unit: 'pct', kind: 'arch', den: 'podíl dokoukání; hodnoty přes 100 % čekají na vyjasnění zdroje', f: (r) => r.completion},
  ];
  const metricOf = (k) => METRICS.find((x) => x.k === k) || null;
  // Co z matice Mety archiv rádií nemá; v dashboardu N/A, nikdy 0
  const MISSING = [
    ['Návštěvy profilu a noví sledující z příspěvku', 'Archiv je na úrovni příspěvku nemá.'],
    ['Dwell Proxy (uložení + návštěvy profilu + sledující ÷ dosah)', 'Chybí návštěvy profilu a sledující.'],
    ['Podíl dosahu mimo sledující (Non-follower %)', 'Archiv nemá rozpad dosahu na sledující a ostatní.'],
    ['Hloubka carouselu a listování zpět', 'Meta je nedává ani v API, ani v exportu.'],
    ['Stories: dokoukání, odchody, odpovědi, prokliky', 'Archiv Stories nemá; Meta je drží jen krátce po zveřejnění.'],
    ['3s a 1min zhlédnutí, 1min Hold Rate', 'V archivu nejsou.'],
    ['Doba sledování u Reels na Instagramu', 'V archivu není.'],
    ['Retenční křivka po sekundách', 'Meta ji běžným účtům nedává.'],
    ['CTR a Share Rate na Facebooku (÷ dosah)', 'Archiv nemá dosah Facebooku.'],
    ['Prokliky jednotlivých karet carouselu', 'Meta je pro organické příspěvky nedává; šlo by jen přes UTM na webu.'],
    ['Poslání do zpráv (Sends)', 'Meta je nerozlišuje od sdílení.'],
    ['Rychlost interakcí v první hodině', 'Archiv má jen jeden stav k datu exportu, ne snímky v čase.'],
    ['Návštěvy z vyhledávání, registrace z příspěvku', 'Meta je nedává; registrace jen z webu přes UTM.'],
    ['Organická a placená distribuce zvlášť', 'Archiv nemá sloupec distribuce, srovnání proto nemůže placené příspěvky vyloučit.'],
    ['Distribution Score', 'Není metrika Mety; dashboard ho nepočítá.'],
  ];
  // Doporučené primární metriky podle sítě (z taháku matice), nabídnou se jen ty s dostatečným pokrytím
  const PREF = {Instagram: ['saveRate', 'shareRate', 'commentRate'], Facebook: ['inter', 'clicks', 'views', 'watch'], YouTube: ['attention', 'watch', 'views']};

  const fmtKey = (platform, mt) => platform + '|' + mt;
  const fmtName = (platform, mt) => `${MT[mt] || mt} · ${platform}`;
  // Pokrytí metrik po síti a formátu: podíl příspěvků, kde jde hodnotu spočítat
  function coverage(rows) {
    const g = new Map();
    rows.forEach((r) => { const k = fmtKey(r.platform, r.mt); if (!g.has(k)) g.set(k, {platform: r.platform, mt: r.mt, rows: []}); g.get(k).rows.push(r); });
    return [...g.values()].map((f) => ({key: fmtKey(f.platform, f.mt), platform: f.platform, mt: f.mt, n: f.rows.length,
      cov: Object.fromEntries(METRICS.map((x) => [x.k, f.rows.filter((r) => x.f(r) != null).length / f.rows.length]))}))
      .sort((a, b) => a.platform.localeCompare(b.platform) || b.n - a.n);
  }
  const eligible = (cov, key) => { const f = cov.find((c) => c.key === key); return f ? METRICS.filter((x) => f.cov[x.k] >= COV_MIN) : []; };
  const recommended = (cov, key, platform) => { const ok = new Set(eligible(cov, key).map((x) => x.k)); return (PREF[platform] || []).filter((k) => ok.has(k)); };

  const fmtVal = (met, v) => (v == null || !met ? '—' : met.unit === 'pct' ? `${pf1.format(v * 100)} %` : met.unit === 's' ? `${pf1.format(v)} s` : fmtN(v));
  const posts = (n) => `${nf.format(n)} ${n === 1 ? 'příspěvku' : 'příspěvků'}`;
  // 1–4–5 tvary: nominativ/akuzativ („1 příspěvek“, „2 příspěvky“, „5 příspěvků“)
  const few = (n) => n >= 2 && n <= 4;
  const postsNom = (n, adj = ['', '', '']) => `${nf.format(n)} ${n === 1 ? adj[0] + 'příspěvek' : few(n) ? adj[1] + 'příspěvky' : adj[2] + 'příspěvků'}`;
  const verb = (n, one, many) => (few(n) ? many : one);

  // ---------- vyhodnocení experimentu ----------
  // Varianta: vybrané příspěvky, které jsou ze stejného účtu, sítě a formátu a nejsou prokazatelně placené.
  // Hodnotí se jen dozrálé (aspoň VERDICT_AGE dní) se známou hodnotou metriky. Referenční skupina: ostatní dozrálé příspěvky
  // stejného účtu, sítě a formátu v celém výřezu, mimo obě varianty. Srovnávají se mediány, není to statistický test.
  function evalExp(e, all, dataDay) {
    const met = metricOf(e.metric), byKey = new Map(all.map((r) => [r.key, r]));
    const keysA = jsonList(e.a).map(String), keysB = jsonList(e.b).map(String);
    const fits = (r) => r.account === e.account && r.platform === e.platform && r.mt === e.mt && r.paid !== true;
    const side = (keys) => {
      const rs = keys.map((k) => byKey.get(k)).filter(Boolean), ok = rs.filter(fits);
      const mature = ok.filter((r) => dayDiff(dataDay, r.date) >= VERDICT_AGE);
      const vals = met ? mature.map(met.f).filter((v) => v != null) : [];
      return {keys, rs: rs.slice().sort((a, b) => (a.date < b.date ? 1 : -1)), missing: keys.length - rs.length, wrong: rs.length - ok.length,
        young: ok.length - mature.length, vals, med: median(vals), last: ok.reduce((x, r) => (r.date > x ? r.date : x), '')};
    };
    const A = side(keysA), B = side(keysB), inExp = new Set(keysA.concat(keysB));
    const refVals = met ? all.filter((r) => !inExp.has(r.key) && fits(r) && dayDiff(dataDay, r.date) >= VERDICT_AGE).map(met.f).filter((v) => v != null) : [];
    const ref = {n: refVals.length, med: refVals.length >= REF_MIN ? median(refVals) : null};
    const last = [A.last, B.last].filter(Boolean).sort().pop() || null;
    const readyOn = last ? addDays(last, VERDICT_AGE) : null;
    const problems = [];
    if (!met) problems.push('Primární metrika není v nabídce.');
    if (A.wrong || B.wrong) problems.push('Některé vybrané příspěvky nejsou ze stejného účtu, sítě a formátu, nebo jsou placené; do srovnání nejdou.');
    [['A', A], ['B', B]].forEach(([n, s]) => {
      if (s.vals.length < MIN_N) problems.push(`Varianta ${n} má ${postsNom(s.vals.length, ['dozrálý ', 'dozrálé ', 'dozrálých '])} s hodnotou, potřeba jsou aspoň ${MIN_N}.`);
    });
    let verdict = null;
    if (!problems.length) {
      const d = A.med === B.med ? 0 : B.med > 0 ? A.med / B.med - 1 : null;
      const win = A.med === B.med ? 'none' : d == null ? (A.med > B.med ? 'a' : 'b') : Math.abs(d) < DIFF_MIN ? 'none' : d > 0 ? 'a' : 'b';
      verdict = {d, win};
    }
    const waiting = !verdict && (A.young + B.young > 0);
    const status = e.status === 'closed' ? 'closed' : verdict ? 'ready' : waiting ? 'wait' : 'short';
    return {met, A, B, ref, readyOn, problems, verdict, status};
  }
  const STATUS = {wait: ['Sbíráme data', 'mid'], ready: ['Verdikt možný', 'up'], short: ['Chybí příspěvky', 'down'], closed: ['Uzavřeno', '']};
  const WIN = {a: 'Vyhrává A', b: 'Vyhrává B', none: 'Bez jasného rozdílu'};
  // Důvod z dat: mediány obou variant, referenční skupina a rozdíl
  function reasonText(e, ev) {
    const m = ev.met, part = (n, label, s) => `${n}${label ? ` (${label})` : ''}: medián ${fmtVal(m, s.med)} z ${posts(s.vals.length)}`;
    const ref = ev.ref.med != null ? `referenční skupina ${fmtVal(m, ev.ref.med)} (N ${nf.format(ev.ref.n)})` : `referenční skupina má jen ${posts(ev.ref.n)}, medián se neukazuje`;
    const v = ev.verdict;
    const end = !v ? '' : v.win === 'none' ? ' Rozdíl je pod 10 %, varianty vycházejí stejně.'
      : v.d == null ? ` ${v.win === 'a' ? 'A' : 'B'} vychází výš, druhá varianta má medián 0.`
      : ` ${v.win === 'a' ? 'A vychází o ' + pf1.format(v.d * 100) : 'B vychází o ' + pf1.format((1 / (1 + v.d) - 1) * 100)} % výš než ${v.win === 'a' ? 'B' : 'A'}.`;
    return `${m ? m.label : 'Metrika'}: ${part('A', e.aLabel, ev.A)}; ${part('B', e.bLabel, ev.B)}; ${ref}.${end}`;
  }

  // ---------- zápis do úložiště ----------
  let db = null, canEdit = null, busy = false;
  (async () => {
    try {
      const c = globalThis.claude;
      if (!c || !c.use) { canEdit = false; return; }
      const [d, u] = await Promise.all([c.use('db'), c.use('user')]);
      db = d;
      canEdit = Boolean(d && u && await u.canEdit());
    } catch (err) { canEdit = false; }
    rerender();
  })();
  function rerender() { const p = dash.params() || {}; if (p.page === 'experimenty' && p.tool !== 'tw' && p.tool !== 'cb') globalThis.RN.render(); }
  async function write(id, row) {
    if (!db) throw new Error('db');
    if (id) { await db.doc(`${PATH}/${id}`).set(row); return id; }
    const ref = await db.collection(PATH).add(row);
    return ref.id;
  }
  async function remove(id) { if (!db) throw new Error('db'); await db.doc(`${PATH}/${id}`).delete(); }
  const clean = (e) => ({title: e.title || '', hyp: e.hyp || '', account: e.account || '', platform: e.platform || '', mt: e.mt || '', metric: e.metric || '',
    aLabel: e.aLabel || '', bLabel: e.bLabel || '', a: jsonList(e.a).map(String), b: jsonList(e.b).map(String), status: e.status === 'closed' ? 'closed' : 'open',
    decision: e.decision || '', reason: e.reason || '', task: e.task || '', created: e.created || '', closed: e.closed || ''});

  // ---------- stav stránky ----------
  let S = null, draft = null, delAsk = null;
  const rowsOf = () => { const d = dash.data('experimenty'); return {status: d.status, list: d.status === 'ok' && Array.isArray(d.data) ? d.data.filter((r) => r && r.id) : []}; };
  const nowDay = () => new Date().toISOString().slice(0, 10);

  function renderExp(m, p, sub) {
    const c = dash.data('content'), all = c.status === 'ok' ? prepared(c.data) : [];
    const ex = rowsOf();
    S = {m, p, all, dataDay: m.dataDay, cov: coverage(all), ex};
    if (sub === 'list') renderList();
    if (sub === 'new') renderForm();
    if (sub === 'detail') renderDetail();
    if (sub === 'metrics') renderMetrics();
  }

  const editNote = () => (canEdit === null ? '<p class="rn-sub">Zjišťuji, jestli můžete experimenty upravovat…</p>'
    : canEdit ? '' : '<p class="rn-sub">Zakládat, upravovat a uzavírat experimenty mohou editoři dashboardu. Ostatní je vidí jen ke čtení.</p>');
  const pill = (st) => `<span class="rn-pill rn-pill-${STATUS[st][1] || 'mid'}">${STATUS[st][0]}</span>`;

  function renderList() {
    const el = $('rn-x-list');
    if (S.ex.status !== 'ok') { el.innerHTML = `<p class="rn-empty">${S.ex.status === 'loading' ? 'Načítám experimenty…' : 'Experimenty se nepodařilo načíst.'}</p>`; return; }
    const items = S.ex.list.map((e) => ({e, ev: evalExp(e, S.all, S.dataDay)}));
    const cnt = (st) => items.filter((x) => x.ev.status === st).length;
    const order = {ready: 0, wait: 1, short: 2, closed: 3};
    items.sort((a, b) => order[a.ev.status] - order[b.ev.status] || String(b.e.created).localeCompare(String(a.e.created)));
    const ready = cnt('ready');
    el.innerHTML = `<div class="rn-hub-q"><h2>${!items.length ? 'Zatím tu není žádný experiment' : ready ? `${nf.format(ready)} ${ready === 1 ? 'experiment čeká' : 'experimenty čekají'} na verdikt` : 'Žádný experiment zatím nečeká na verdikt'}</h2>
      <p>Experiment má hypotézu, dvě varianty z příspěvků jednoho účtu, sítě a formátu, primární metriku a srovnání s obvyklými příspěvky účtu. Verdikt jde vydat, až má každá varianta aspoň ${MIN_N} příspěvky starší než ${VERDICT_AGE} dní.</p></div>
      <div class="rn-kpis rn-x-kpis">${[['wait', 'Sbíráme data'], ['ready', 'Verdikt možný'], ['short', 'Chybí příspěvky'], ['closed', 'Uzavřené']].map(([st, lab]) =>
        `<div class="rn-kpi"><span class="rn-kpi-lab">${lab}</span><span class="rn-kpi-val">${nf.format(cnt(st))}</span></div>`).join('')}</div>
      ${canEdit ? `<button type="button" class="rn-btn" data-x-act="new"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Nový experiment</button>` : editNote()}
      ${items.length ? `<div class="rn-tablewrap"><table class="rn-table rn-x-table"><thead><tr><th>Experiment</th><th>Účet a formát</th><th>Metrika</th><th>A / B</th><th>Stav</th><th>Verdikt od</th></tr></thead><tbody>
      ${items.map(({e, ev}) => `<tr class="rn-row" data-set="exp" data-v="${esc(e.id)}" tabindex="0"><td><b>${esc(e.title || '(bez názvu)')}</b>${e.status === 'closed' && e.decision ? `<small class="rn-x-dec">${esc(WIN[e.decision] || '')}</small>` : ''}</td>
        <td><span class="rn-who"><i class="rn-dot" style="background:${NET_COL[e.platform] || 'var(--muted)'}"></i>${esc(e.account)}<small>${esc(fmtName(e.platform, e.mt))}</small></span></td>
        <td>${esc(ev.met ? ev.met.label : '—')}</td><td>${nf.format(ev.A.keys.length)} / ${nf.format(ev.B.keys.length)}</td><td>${pill(ev.status)}</td>
        <td>${ev.status === 'closed' ? (e.closed ? dShort(e.closed) : '—') : ev.readyOn ? dShort(ev.readyOn) : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }

  // ---------- formulář ----------
  function startDraft() {
    const id = S.p.xedit || '', row = id ? S.ex.list.find((e) => e.id === id) : null;
    if (draft && draft.id === (row ? id : '')) return;
    const e = row ? clean(row) : clean({});
    draft = {id: row ? id : '', title: e.title, hyp: e.hyp, acc: e.account ? e.account + '|' + e.platform : '', mt: e.mt, metric: e.metric, aLabel: e.aLabel, bLabel: e.bLabel,
      a: e.a, b: e.b, q: '', n: PICK_STEP, base: e, err: ''};
  }
  const accounts = () => [...new Map(S.all.map((r) => [r.account + '|' + r.platform, {account: r.account, platform: r.platform, radio: r.radio}])).values()]
    .sort((a, b) => a.radio.localeCompare(b.radio, 'cs') || a.account.localeCompare(b.account, 'cs') || a.platform.localeCompare(b.platform));
  const mtsOf = (acc) => { const [a, pl] = acc.split('|'); return [...new Set(S.all.filter((r) => r.account === a && r.platform === pl).map((r) => r.mt))]; };

  function renderForm() {
    const el = $('rn-x-new');
    if (!canEdit) { el.innerHTML = `<h2>Nový experiment</h2>${editNote() || ''}`; return; }
    startDraft();
    const d = draft, accs = accounts(), [acc, pl] = d.acc ? d.acc.split('|') : ['', ''];
    const mts = d.acc ? mtsOf(d.acc) : [], fk = d.acc && d.mt ? fmtKey(pl, d.mt) : '';
    const el2 = fk ? eligible(S.cov, fk) : [], rec = fk ? recommended(S.cov, fk, pl) : [], f = S.cov.find((c) => c.key === fk);
    const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
    el.innerHTML = `<div><h2>${d.id ? 'Upravit experiment' : 'Nový experiment'}</h2><p class="rn-sub">Obě varianty jsou ze stejného účtu, sítě a formátu, takže se fotka nesrovnává s videem. Příspěvky můžete přidat hned, nebo postupně, jak vycházejí.</p></div>
      <div class="rn-x-form">
        <label class="rn-x-wide">Název<input class="rn-search" data-x-f="title" value="${esc(d.title)}" maxlength="120" placeholder="Např. Otázka v prvním řádku proti oznámení"></label>
        <label class="rn-x-wide">Hypotéza<textarea class="rn-search" data-x-f="hyp" rows="2" maxlength="600" placeholder="Když … , pak … , protože …">${esc(d.hyp)}</textarea></label>
        <label>Účet a síť<select class="rn-search" data-x-f="acc"><option value="">Vyberte účet</option>${accs.map((a) => opt(a.account + '|' + a.platform, `${a.account} · ${a.platform}`, d.acc)).join('')}</select></label>
        <label>Formát<select class="rn-search" data-x-f="mt"${d.acc ? '' : ' disabled'}><option value="">Vyberte formát</option>${mts.map((mt) => opt(mt, MT[mt] || mt, d.mt)).join('')}</select></label>
        <label class="rn-x-wide">Primární metrika<select class="rn-search" data-x-f="metric"${fk ? '' : ' disabled'}><option value="">Vyberte metriku</option>${el2.map((x) => opt(x.k, `${x.label}${rec.includes(x.k) ? ' · doporučeno' : ''} (${x.den}; v datech u ${Math.round(f.cov[x.k] * 100)} % příspěvků)`, d.metric)).join('')}</select>
          ${fk ? `<small>Nabízejí se jen metriky, které archiv má aspoň u ${Math.round(COV_MIN * 100)} % příspěvků tohoto formátu. Co chybí, je na stránce Dostupnost metrik.</small>` : ''}</label>
        <label>Varianta A<input class="rn-search" data-x-f="aLabel" value="${esc(d.aLabel)}" maxlength="80" placeholder="Co dělá A jinak"></label>
        <label>Varianta B<input class="rn-search" data-x-f="bLabel" value="${esc(d.bLabel)}" maxlength="80" placeholder="Kontrola nebo druhá verze"></label>
      </div>
      ${fk ? `<div class="rn-x-pickhead"><h3>Příspěvky variant</h3><input type="search" class="rn-search" data-x-f="q" value="${esc(d.q)}" placeholder="Hledat v textu příspěvku" aria-label="Hledat příspěvky"></div><div id="rn-x-pick"></div>` : '<p class="rn-sub">Po výběru účtu a formátu se tu ukážou jeho příspěvky.</p>'}
      <p class="rn-x-err" id="rn-x-err" role="alert">${esc(d.err)}</p>
      <div class="rn-x-actions"><button type="button" class="rn-btn" data-x-act="save">${d.id ? 'Uložit změny' : 'Založit experiment'}</button><button type="button" class="rn-btn rn-btn-ghost" data-x-act="cancel">Zrušit</button></div>`;
    if (fk) renderPick();
  }
  function renderPick() {
    const el = $('rn-x-pick'); if (!el || !draft) return;
    const d = draft, [acc, pl] = d.acc.split('|'), met = metricOf(d.metric), q = d.q.trim().toLowerCase();
    const sel = new Set(d.a.concat(d.b));
    const rs = S.all.filter((r) => r.account === acc && r.platform === pl && r.mt === d.mt && (!q || String(r.title).toLowerCase().includes(q)))
      .sort((a, b) => (sel.has(b.key) - sel.has(a.key)) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const shown = rs.slice(0, d.n);
    el.innerHTML = `<p class="rn-sub">Varianta A: <b>${nf.format(d.a.length)}</b> · varianta B: <b>${nf.format(d.b.length)}</b> · ${nf.format(rs.length)} příspěvků ${q ? 'odpovídá hledání' : 'tohoto formátu'}. Vybrané jsou nahoře.</p>
      <ul class="rn-x-pick">${shown.map((r) => {
        const inA = d.a.includes(r.key), inB = d.b.includes(r.key), age = dayDiff(S.dataDay, r.date);
        return `<li><span class="rn-x-pickt"><small>${dShort(r.date)}${age < VERDICT_AGE ? ` · zraje do ${dShort(addDays(r.date, VERDICT_AGE))}` : ''}${r.paid === true ? ' · placený, do srovnání nejde' : ''}</small>${esc(String(r.title).slice(0, 140))}</span>
          <span class="rn-x-pickv">${met ? esc(fmtVal(met, met.f(r))) : ''}</span>
          <span class="rn-seg"><button type="button" data-xp="a" data-key="${esc(r.key)}" aria-pressed="${inA}">A</button><button type="button" data-xp="b" data-key="${esc(r.key)}" aria-pressed="${inB}">B</button></span></li>`;
      }).join('')}</ul>${rs.length > shown.length ? `<button type="button" class="rn-more" data-x-act="more">Ukázat další (${nf.format(rs.length - shown.length)})</button>` : ''}`;
  }
  // Kontrola před uložením; příspěvky mohou přibýt později
  function draftErr(d, cov = S.cov) {
    if (!d.title.trim()) return 'Doplňte název experimentu.';
    if (!d.hyp.trim()) return 'Doplňte hypotézu.';
    if (!d.acc || !d.mt) return 'Vyberte účet, síť a formát.';
    const [, pl] = d.acc.split('|');
    if (!eligible(cov, fmtKey(pl, d.mt)).some((x) => x.k === d.metric)) return 'Vyberte primární metriku z nabídky.';
    if (d.a.some((k) => d.b.includes(k))) return 'Příspěvek nemůže být v obou variantách.';
    return '';
  }

  // ---------- detail ----------
  function renderDetail() {
    const el = $('rn-x-detail'), e = S.ex.list.find((x) => x.id === S.p.exp);
    if (!e) { el.innerHTML = '<p class="rn-empty">Experiment nebyl nalezen. Vyberte ho v seznamu.</p>'; return; }
    const ev = evalExp(e, S.all, S.dataDay), m = ev.met, closed = e.status === 'closed';
    const postLi = (r) => { const age = dayDiff(S.dataDay, r.date), v = m ? m.f(r) : null;
      return `<li><small>${dShort(r.date)}${age < VERDICT_AGE ? ` · zraje do ${dShort(addDays(r.date, VERDICT_AGE))}` : ''}</small>${r.url && /^https?:\/\//.test(r.url) ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(String(r.title).slice(0, 120))}</a>` : esc(String(r.title).slice(0, 120))}<b>${age < VERDICT_AGE ? 'zatím' : esc(fmtVal(m, v))}</b></li>`; };
    const sideCard = (n, label, s) => `<div class="rn-rtpl rn-x-side"><div class="rn-x-sidehead"><b>Varianta ${n}</b><span>${esc(label || '')}</span></div>
      <div class="rn-x-big">${esc(fmtVal(m, s.med))}<small>medián z ${posts(s.vals.length)}</small></div>
      ${s.young ? `<p class="rn-sub">${postsNom(s.young)} ještě ${verb(s.young, 'zraje', 'zrají')}.</p>` : ''}${s.missing ? `<p class="rn-sub">${postsNom(s.missing)} už v archivu ${verb(s.missing, 'není', 'nejsou')}.</p>` : ''}
      ${s.rs.length ? `<ul class="rn-x-posts">${s.rs.map(postLi).join('')}</ul>` : '<p class="rn-empty">Zatím bez příspěvků.</p>'}</div>`;
    const sug = ev.verdict ? `<p><b>${WIN[ev.verdict.win]}</b> · ${esc(reasonText(e, ev))}</p><p class="rn-sub">Orientační srovnání mediánů, ne statistický test. Distribuce (organická, nebo placená) v archivu není, srovnání ji proto nevylučuje.</p>`
      : `<ul class="rn-x-probs">${ev.problems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${ev.readyOn && ev.status === 'wait' ? `<p class="rn-sub">Poslední příspěvek dozraje ${dLong(ev.readyOn)}.</p>` : ''}`;
    const closeForm = canEdit && !closed && ev.verdict ? `<div class="rn-x-close"><h3>Uzavřít experiment</h3>
      <label>Verdikt<select class="rn-search" id="rn-x-dec">${Object.entries(WIN).map(([k, v]) => `<option value="${k}"${k === ev.verdict.win ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Úkol pro redakci<textarea class="rn-search" id="rn-x-task" rows="2" maxlength="400" placeholder="Jeden konkrétní další krok, např. „Příští týden 3 příspěvky s otázkou v prvním řádku na Instagramu Hitrádia“"></textarea></label>
      <p class="rn-x-err" id="rn-x-err" role="alert"></p><button type="button" class="rn-btn" data-x-act="close">Uzavřít s verdiktem</button></div>` : '';
    const done = closed ? `<div class="rn-x-verdict"><h3>Verdikt</h3><p><b>${esc(WIN[e.decision] || '—')}</b>${e.closed ? ` · uzavřeno ${dLong(e.closed)}` : ''}</p>${e.reason ? `<p>${esc(e.reason)}</p>` : ''}${e.task ? `<p><b>Úkol pro redakci:</b> ${esc(e.task)}</p>` : ''}</div>` : '';
    const acts = canEdit ? `<div class="rn-x-actions">${closed ? '<button type="button" class="rn-btn rn-btn-ghost" data-x-act="reopen">Znovu otevřít</button>' : `<button type="button" class="rn-btn rn-btn-ghost" data-x-act="edit">Upravit</button>`}
      ${delAsk === e.id ? '<span class="rn-sub">Smazat experiment natrvalo?</span><button type="button" class="rn-btn rn-btn-ghost" data-x-act="delyes">Ano, smazat</button><button type="button" class="rn-btn rn-btn-ghost" data-x-act="delno">Ne</button>'
        : '<button type="button" class="rn-btn rn-btn-ghost" data-x-act="del">Smazat</button>'}</div>` : editNote();
    el.innerHTML = `<div class="rn-card-head"><div><h2>${esc(e.title || '(bez názvu)')}</h2><p class="rn-sub">${esc(e.account)} · ${esc(fmtName(e.platform, e.mt))} · primární metrika <b>${esc(m ? m.label : '—')}</b>${m ? ` (${esc(m.den)})` : ''}</p></div>${pill(ev.status)}</div>
      <p class="rn-x-hyp"><b>Hypotéza:</b> ${esc(e.hyp || '—')}</p>
      <div class="rn-x-sides">${sideCard('A', e.aLabel, ev.A)}${sideCard('B', e.bLabel, ev.B)}
        <div class="rn-rtpl rn-x-side"><div class="rn-x-sidehead"><b>Referenční skupina</b><span>ostatní dozrálé příspěvky účtu v tomto formátu</span></div>
          <div class="rn-x-big">${esc(fmtVal(m, ev.ref.med))}<small>${ev.ref.med != null ? `medián, N ${nf.format(ev.ref.n)}` : `jen ${posts(ev.ref.n)}, potřeba ${REF_MIN}`}</small></div></div></div>
      ${done || `<div class="rn-x-verdict"><h3>${ev.verdict ? 'Návrh verdiktu z dat' : 'Proč zatím nejde vydat verdikt'}</h3>${sug}</div>`}
      ${closeForm}${acts}`;
  }

  // ---------- dostupnost metrik ----------
  function renderMetrics() {
    const el = $('rn-x-metrics'), cov = S.cov;
    if (!cov.length) { el.innerHTML = '<p class="rn-empty">V datech nejsou žádné příspěvky.</p>'; return; }
    const cell = (c, x) => { const v = c.cov[x.k];
      return !v ? '<td class="rn-na">—</td>' : `<td class="${v >= COV_MIN ? 'rn-x-ok' : 'rn-x-low'}" title="${esc(`${x.label}: ${Math.round(v * 100)} % příspěvků (${fmtName(c.platform, c.mt)})`)}">${v >= COV_MIN ? '✓ ' : ''}${Math.round(v * 100)} %</td>`; };
    el.innerHTML = `<div class="rn-tablewrap"><table class="rn-table rn-x-matrix"><thead><tr><th>Metrika</th><th>Jak se počítá</th>${cov.map((c) => `<th><span class="rn-who"><i class="rn-dot" style="background:${NET_COL[c.platform] || 'var(--muted)'}"></i>${esc(fmtName(c.platform, c.mt))}</span><small>${nf.format(c.n)} příspěvků</small></th>`).join('')}</tr></thead>
      <tbody>${METRICS.filter((x) => cov.some((c) => c.cov[x.k])).map((x) => `<tr><td><b>${esc(x.label)}</b><small>${x.kind === 'calc' ? 'odvozeno z archivu' : 'sloupec archivu'}</small></td><td>${esc(x.den)}</td>${cov.map((c) => cell(c, x)).join('')}</tr>`).join('')}</tbody></table></div>
      <h3>Doporučené primární metriky podle formátu</h3>
      <ul class="rn-x-rec">${cov.map((c) => { const r = recommended(cov, c.key, c.platform).map((k) => metricOf(k).label);
        return `<li><b>${esc(fmtName(c.platform, c.mt))}</b>: ${r.length ? esc(r.join(', ')) : 'žádná z doporučených nemá dost dat'}</li>`; }).join('')}</ul>
      <h3>Co archiv rádií nemá</h3>
      <div class="rn-tablewrap"><table class="rn-table"><thead><tr><th>Metrika z matice</th><th>Proč tu není</th></tr></thead><tbody>${MISSING.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- ovládání ----------
  const err = (t) => { const p = $('rn-x-err'); if (p) p.textContent = t; };
  async function act(a) {
    if (busy) return;
    const p = dash.params() || {};
    if (a === 'new') { draft = null; dash.setParams({sub: 'new', xedit: ''}); return; }
    if (a === 'cancel') { const id = draft && draft.id; draft = null; dash.setParams(id ? {sub: 'detail', exp: id, xedit: ''} : {sub: 'list', xedit: ''}); return; }
    if (a === 'more') { draft.n += PICK_STEP; renderPick(); return; }
    if (a === 'edit') { draft = null; dash.setParams({sub: 'new', xedit: p.exp}); return; }
    if (a === 'del') { delAsk = p.exp; renderDetail(); return; }
    if (a === 'delno') { delAsk = null; renderDetail(); return; }
    busy = true;
    try {
      if (a === 'save') {
        const d = draft, e = d && draftErr(d);
        if (!d || e) { if (d) d.err = e; err(e || ''); return; }
        const [account, platform] = d.acc.split('|');
        const row = Object.assign(clean(d.base), {title: d.title.trim(), hyp: d.hyp.trim(), account, platform, mt: d.mt, metric: d.metric, aLabel: d.aLabel.trim(), bLabel: d.bLabel.trim(), a: d.a, b: d.b});
        if (!row.created) row.created = nowDay();
        const id = await write(d.id || null, row);
        draft = null;
        toast(d.id ? 'Experiment je uložený.' : 'Experiment je založený.');
        dash.setParams({sub: 'detail', exp: id, xedit: ''});
        return;
      }
      const e = S.ex.list.find((x) => x.id === p.exp);
      if (!e) return;
      if (a === 'close') {
        const task = ($('rn-x-task') || {}).value || '', dec = ($('rn-x-dec') || {}).value || '';
        const ev = evalExp(e, S.all, S.dataDay);
        if (!ev.verdict) { err('Verdikt zatím nejde vydat.'); return; }
        if (!task.trim()) { err('Doplňte jeden konkrétní úkol pro redakci.'); return; }
        await write(e.id, Object.assign(clean(e), {status: 'closed', decision: WIN[dec] ? dec : ev.verdict.win, reason: reasonText(e, ev), task: task.trim(), closed: nowDay()}));
        toast('Experiment je uzavřený.');
      }
      if (a === 'reopen') { await write(e.id, Object.assign(clean(e), {status: 'open', decision: '', reason: '', task: '', closed: ''})); toast('Experiment je znovu otevřený.'); }
      if (a === 'delyes') { await remove(e.id); delAsk = null; toast('Experiment je smazaný.'); dash.setParams({sub: 'list', exp: ''}); }
    } catch (x) {
      err('Uložit se nepodařilo. Upravovat mohou jen editoři dashboardu.');
      toast('Uložit se nepodařilo.');
    } finally { busy = false; }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', (ev) => {
      const t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
      const b = t.closest('[data-x-act]'); if (b) { act(b.dataset.xAct); return; }
      const x = t.closest('[data-xp]');
      if (x && draft) {
        const side = x.dataset.xp, other = side === 'a' ? 'b' : 'a', k = x.dataset.key;
        draft[other] = draft[other].filter((y) => y !== k);
        draft[side] = draft[side].includes(k) ? draft[side].filter((y) => y !== k) : draft[side].concat(k);
        renderPick();
      }
    });
    const onField = (ev) => {
      const t = ev.target; if (!t || !t.dataset || !t.dataset.xF || !draft) return;
      const f = t.dataset.xF;
      draft[f] = t.value;
      if (f === 'q') { draft.n = PICK_STEP; renderPick(); return; }
      if (ev.type !== 'change') return;
      if (f === 'acc') { draft.mt = ''; draft.metric = ''; draft.a = []; draft.b = []; renderForm(); }
      if (f === 'mt') { draft.metric = ''; draft.a = []; draft.b = []; renderForm(); }
      if (f === 'metric') renderPick();
    };
    document.addEventListener('input', onField);
    document.addEventListener('change', onField);
  }

  globalThis.RNEXP = {renderExp, evalExp, coverage, eligible, recommended, reasonText, draftErr, METRICS, MISSING, MIN_N, VERDICT_AGE, REF_MIN, COV_MIN, DIFF_MIN};
  // Stránka Experimenty se mohla vykreslit dřív, než se tento soubor načetl
  rerender();
})();
