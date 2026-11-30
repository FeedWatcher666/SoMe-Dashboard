// Experimenty (zadání v8.2): hypotéza, varianta A (kontrola) a B (test) z příspěvků archivu, primární cíl a metrika jen z povoleného
// seznamu, referenční skupina, termín, verdikt WIN / FAIL / NEUTRAL s důvodem z povoleného seznamu a dalším krokem, audit a knihovna poznatků.
// Experimenty se ukládají ve sdíleném úložišti dashboardu (PATH) a čte je datová sada „experimenty“.
// Samostatný soubor kvůli limitu 256 kB na rn.js. Běží po rn.js, pomůcky má z globalThis.RN.
(function () {
  const {$, esc, fmtN, nf, pf1, dShort, dLong, dayDiff, addDays, median, MT, NET_COL, jsonList, toast, prepared} = globalThis.RN;
  const PATH = 'data/redakce/experimenty';
  // MIN_N: výchozí nejmenší N na variantu (Stories MIN_N_STORY); VERDICT_AGE: fotka, carousel a video dozrávají 7 dní, Stories STORY_AGE;
  // REF_MIN: nejmenší referenční skupina pro medián; COV_MIN: metrika musí být v archivu aspoň u 80 % příspěvků formátu, jinak N/A;
  // DIFF_MIN: rozdíl B proti A pod 10 % je NEUTRAL; LEARN_DAYS: poznatek platí 90 dní; EXTEND_DAYS: prodloužení sběru
  const MIN_N = 3, MIN_N_STORY = 5, VERDICT_AGE = 7, STORY_AGE = 3, REF_MIN = 10, COV_MIN = 0.8, DIFF_MIN = 0.1, LEARN_DAYS = 90, EXTEND_DAYS = 7, PICK_STEP = 40;

  // ---------- metriky ----------
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const ratio = (a, b) => { a = num(a); b = num(b); return a != null && b != null && b > 0 ? a / b : null; };
  const FIELD = {shares: 'sdílení', reach: 'dosah', views: 'zhlédnutí', saves: 'uložení', watchS: 'průměrnou dobu sledování', durS: 'délku videa', clicks: 'prokliky', comments: 'komentáře'};
  // src: calc = odvozeno ze sloupců archivu, arch = sloupec archivu; needs = vstupy z archivu; miss = vstup, který archiv vůbec nemá
  const METRICS = [
    {k: 'shareRate', label: 'Share Rate', unit: 'pct', src: 'calc', den: 'reach', txt: 'sdílení ÷ dosah', needs: ['shares', 'reach'], f: (r) => ratio(r.shares, r.reach)},
    {k: 'shareRateViews', label: 'Share Rate', unit: 'pct', src: 'calc', den: 'views', txt: 'sdílení ÷ zhlédnutí', needs: ['shares', 'views'], f: (r) => ratio(r.shares, r.views)},
    {k: 'saveRate', label: 'Save Rate', unit: 'pct', src: 'calc', den: 'reach', txt: 'uložení ÷ dosah', needs: ['saves', 'reach'], f: (r) => ratio(r.saves, r.reach)},
    {k: 'attention', label: 'Attention Rate', unit: 'pct', src: 'calc', den: 'duration', txt: 'průměrná doba sledování ÷ délka videa', needs: ['watchS', 'durS'], f: (r) => ratio(r.watchS, r.durS)},
    {k: 'commentRate', label: 'Comments / reach', unit: 'pct', src: 'calc', den: 'reach', txt: 'komentáře ÷ dosah', needs: ['comments', 'reach'], f: (r) => ratio(r.comments, r.reach)},
    {k: 'ctr', label: 'CTR', unit: 'pct', src: 'calc', den: 'reach', txt: 'prokliky na odkaz ÷ dosah', needs: ['clicks', 'reach'], f: (r) => ratio(r.clicks, r.reach)},
    {k: 'linkCtr', label: 'Link CTR', unit: 'pct', src: 'calc', den: 'reach', txt: 'prokliky odkazu ÷ dosah, jen s odkazem (link sticker, odkaz v biu s UTM)', needs: ['clicks', 'reach'], f: (r) => ratio(r.clicks, r.reach)},
    {k: 'completionStory', label: 'Completion Rate (Stories)', unit: 'pct', src: 'calc', den: 'views', txt: '(zhlédnutí − odchody) ÷ zhlédnutí', miss: 'Archiv Stories nemá.', f: (r) => (num(r.exits) == null ? null : ratio(num(r.views) - num(r.exits), r.views))},
    {k: 'replyRate', label: 'Reply Rate', unit: 'pct', src: 'calc', den: 'reach', txt: 'odpovědi ÷ dosah', miss: 'Archiv Stories nemá.', f: (r) => ratio(r.replies, r.reach)},
    {k: 'exitRate', label: 'Exit Rate', unit: 'pct', src: 'calc', den: 'views', txt: 'odchody ÷ zhlédnutí', miss: 'Archiv Stories nemá.', f: (r) => ratio(r.exits, r.views)},
    {k: 'hold1m', label: '1min Hold Rate', unit: 'pct', src: 'calc', den: 'views3s', txt: 'zhlédnutí 1 min ÷ zhlédnutí 3 s', miss: 'Archiv nemá zhlédnutí 3 s ani 1 min.', f: (r) => ratio(r.views1m, r.views3s)},
    {k: 'ret3s', label: '3s Retention', unit: 'pct', src: 'calc', den: 'views', txt: 'zhlédnutí 3 s ÷ zhlédnutí', miss: 'Archiv nemá zhlédnutí 3 s.', f: (r) => ratio(r.views3s, r.views)},
    {k: 'completion', label: 'Completion Rate', unit: 'pct', src: 'arch', den: '', txt: 'podíl dokoukání ze sloupce archivu; hodnoty přes 100 % čekají na vyjasnění zdroje', needs: ['completion'], f: (r) => num(r.completion)},
    {k: 'loopRate', label: 'Loop Rate', unit: 'pct', src: 'calc', den: 'views', txt: 'celková doba sledování ÷ (zhlédnutí × délka)', miss: 'Archiv nemá celkovou dobu sledování.', f: (r) => ratio(r.totalWatchS, num(r.views) * num(r.durS))},
    {k: 'profileRate', label: 'Profile Visits / reach', unit: 'pct', src: 'calc', den: 'reach', txt: 'návštěvy profilu z příspěvku ÷ dosah', miss: 'Archiv nemá návštěvy profilu z příspěvku.', f: (r) => ratio(r.profileVisits, r.reach)},
    {k: 'followRate', label: 'Follows / reach', unit: 'pct', src: 'calc', den: 'reach', txt: 'noví sledující z příspěvku ÷ dosah', miss: 'Archiv nemá nové sledující z příspěvku.', f: (r) => ratio(r.follows, r.reach)},
    {k: 'nonFollower', label: 'Non-follower %', unit: 'pct', src: 'arch', den: '', txt: 'podíl dosahu mimo sledující', miss: 'Archiv nemá rozpad dosahu na sledující a ostatní.', f: (r) => num(r.nonFollower)},
    {k: 'watch', label: 'Avg. Watch Time', unit: 's', src: 'arch', den: '', txt: 'průměrná doba sledování v sekundách', needs: ['watchS'], f: (r) => num(r.watchS)},
    {k: 'ctrReg', label: 'CTR + Registrace (UTM)', unit: 'pct', src: 'calc', den: 'reach', txt: 'prokliky ÷ dosah a registrace z webu přes UTM', miss: 'Registrace z webu dashboard nemá, atribuce přes UTM chybí; výsledek je N/A.', f: () => null},
  ];
  const metricOf = (k) => METRICS.find((x) => x.k === k) || null;
  const DEN = {reach: 'dosah', views: 'zhlédnutí', duration: 'délka videa', views3s: 'zhlédnutí 3 s', organic_reach: 'organický dosah'};
  // Jmenovatel uložený u testu; Facebook má podle zadání organický dosah, archiv ale organický a placený dosah nerozlišuje
  const denOf = (met, platform) => (!met || !met.den ? '' : met.den === 'reach' && platform === 'Facebook' ? 'organic_reach' : met.den);
  const metTxt = (met, platform) => (!met ? '' : met.den === 'reach' && platform === 'Facebook' ? `${met.txt.replace('dosah', 'organický dosah')}; archiv organický a placený dosah nerozlišuje` : met.txt);
  const metName = (met, platform) => (!met ? '—' : met.k === 'shareRate' || met.k === 'shareRateViews' ? `${met.label} (÷ ${DEN[denOf(met, platform)]})` : met.label);

  // ---------- povolený seznam (zadání v8.2, kap. 5 a 6) ----------
  const GOALS = [['discovery', 'Objevování'], ['attention', 'Pozornost'], ['traffic', 'Návštěvnost'], ['signup', 'Registrace']];
  const GOAL = Object.fromEntries(GOALS);
  const FGROUP = {Instagram: {photo: 'photo', carousel: 'carousel', reel: 'reel', story: 'story'},
    Facebook: {photo: 'post', link: 'post', text: 'post', carousel: 'carousel', reel: 'reel', long: 'long'}, YouTube: {short: 'video', long: 'video'}};
  const FG_NAME = {photo: 'Fotka', carousel: 'Carousel', reel: 'Reels', story: 'Stories', post: 'Fotka / odkaz', long: 'Dlouhé video', video: 'Video'};
  const VIDEO = new Set(['reel', 'long', 'video']);
  const NO_LINK = 'Fotka a carousel ve feedu Instagramu nemají klikatelný odkaz, test na Návštěvnost ani Registraci u nich založit nejde.';
  const YT_NO = 'Zadání pro YouTube nemá povolenou metriku; dashboard u YouTube nabízí jen Pozornost (Attention Rate), sdílení ani prokliky archiv YouTube nemá.';
  const ALLOWED = {
    Instagram: {
      photo: {discovery: ['shareRate'], attention: ['saveRate'], traffic: NO_LINK, signup: NO_LINK},
      carousel: {discovery: ['shareRate'], attention: ['saveRate'], traffic: NO_LINK, signup: NO_LINK},
      reel: {discovery: ['shareRate', 'shareRateViews'], attention: ['attention'], traffic: ['linkCtr'], signup: ['ctrReg']},
      story: {discovery: 'Stories nemají sdílení jako primární metriku; zvolte Pozornost nebo Návštěvnost.', attention: ['completionStory', 'replyRate'], traffic: ['linkCtr'], signup: ['ctrReg']},
    },
    Facebook: {
      post: {discovery: ['shareRate'], attention: ['commentRate'], traffic: ['ctr'], signup: ['ctrReg']},
      carousel: {discovery: ['shareRate'], attention: ['commentRate'], traffic: ['ctr'], signup: ['ctrReg']},
      reel: {discovery: ['shareRate', 'shareRateViews'], attention: ['attention'], traffic: ['linkCtr'], signup: ['ctrReg']},
      long: {discovery: ['shareRate'], attention: ['hold1m'], traffic: ['ctr'], signup: ['ctrReg']},
    },
    YouTube: {video: {discovery: YT_NO, attention: ['attention'], traffic: YT_NO, signup: YT_NO}},
  };
  const SECONDARY = ['saveRate', 'nonFollower', 'ret3s', 'completion', 'loopRate', 'profileRate', 'followRate', 'replyRate', 'exitRate', 'commentRate', 'watch'];
  const SEC_VIDEO = new Set(['ret3s', 'completion', 'loopRate', 'watch']), SEC_STORY = new Set(['replyRate', 'exitRate']);
  // Vyřazené metriky a čím jsou nahrazené (kap. 3)
  const EXCLUDED = [
    ['Carousel Depth, Swipe Backward, Carousel Value Score', 'Meta je nedává ani v API, ani v exportu.', 'Save Rate, Share Rate, Comments / reach; počet karet jako kontext'],
    ['Distribution Score', 'Není oficiální metrika Mety.', 'Dosah proti mediánu referenční skupiny; Non-follower % jen z exportu s rozpadem'],
    ['Sends / DM Shares', 'Meta dává jen celkové sdílení, nerozlišuje zprávy a feed.', 'Shares (celkem); v dashboardu nikdy „Sends“'],
    ['Search Traffic %', 'Meta ho na úrovni příspěvku nedává.', '—'],
    ['Dwell Time', 'Meta ho nedává.', 'Dwell Proxy u fotky Instagramu jen se všemi vstupy; archiv nemá návštěvy profilu ani sledující, proto N/A'],
    ['Engagement Velocity (T+60 min)', 'Meta nedává časovou řadu po hodinách.', '— (až s vlastním snímkem po 60 minutách)'],
    ['Retenční křivka po sekundách', 'Meta ji nedává.', '3s Retention, Attention Rate, Completion; bez vstupů N/A'],
    ['ThruPlay (organický)', 'Jen placené kampaně v Ads Manageru.', 'Organicky N/A'],
    ['Saves u Facebooku', 'Meta je na úrovni příspěvku neexportuje.', 'Share Rate a CTR'],
    ['Comment Depth (vlákna Facebooku)', 'API hloubku vlákna nedává.', 'Comments / reach'],
  ];
  const groupOf = (platform, mt) => (FGROUP[platform] || {})[mt] || '';
  // Povolené metriky pro síť × formát × cíl: {keys} nebo {why}, když kombinace měřitelnou metriku nemá
  function allowedFor(platform, mt, goal) {
    const g = groupOf(platform, mt), cell = ((ALLOWED[platform] || {})[g] || {})[goal];
    if (!g) return {keys: [], why: `Formát ${MT[mt] || mt || '—'} na síti ${platform || '—'} zadání nepokrývá.`};
    if (cell == null) return {keys: [], why: 'Vyberte cíl.'};
    return typeof cell === 'string' ? {keys: [], why: cell} : {keys: cell, why: ''};
  }

  // ---------- pokrytí archivu ----------
  const fmtKey = (platform, mt) => platform + '|' + mt;
  const fmtName = (platform, mt) => `${MT[mt] || mt} · ${platform}`;
  // Podíl příspěvků formátu, kde jde metriku spočítat (cov) a kde je vstup z archivu (inp)
  function coverage(rows, keyOf = (r) => fmtKey(r.platform, r.mt)) {
    const g = new Map();
    rows.forEach((r) => { const k = keyOf(r); if (!k) return; if (!g.has(k)) g.set(k, {key: k, platform: r.platform, mt: r.mt, rows: []}); g.get(k).rows.push(r); });
    return [...g.values()].map((f) => ({key: f.key, platform: f.platform, mt: f.mt, n: f.rows.length,
      cov: Object.fromEntries(METRICS.map((x) => [x.k, f.rows.filter((r) => x.f(r) != null).length / f.rows.length])),
      inp: Object.fromEntries(Object.keys(FIELD).concat(['completion']).map((k) => [k, f.rows.filter((r) => num(r[k]) != null).length / f.rows.length]))}));
  }
  // Proč metrika ve formátu není (N/A): chybí vstup, nebo ho archiv má u málo příspěvků
  function naWhy(met, c) {
    if (met.miss) return met.miss;
    if (!c) return 'Formát v archivu není.';
    const low = (met.needs || []).filter((k) => (c.inp[k] || 0) < COV_MIN);
    return low.length ? `Archiv u tohoto formátu má ${low.map((k) => `${FIELD[k] || k} jen u ${Math.round((c.inp[k] || 0) * 100)} % příspěvků`).join(' a ')}.`
      : `Metrika jde spočítat jen u ${Math.round((c.cov[met.k] || 0) * 100)} % příspěvků.`;
  }
  // Nabídka primární metriky: povolené metriky s dostupností v archivu
  function metricOptions(cov, platform, mt, goal) {
    const a = allowedFor(platform, mt, goal), c = cov.find((x) => x.key === fmtKey(platform, mt));
    return {why: a.why, list: a.keys.map((k) => { const met = metricOf(k), share = c ? c.cov[k] || 0 : 0, ok = share >= COV_MIN;
      return {met, share, ok, why: ok ? '' : naWhy(met, c)}; })};
  }
  // Sekundární metriky (max. 2): z povoleného seznamu, podle formátu a jen měřitelné; Save Rate jen Instagram
  function secondaryOptions(cov, platform, mt, primary) {
    const g = groupOf(platform, mt), c = cov.find((x) => x.key === fmtKey(platform, mt));
    return SECONDARY.filter((k) => k !== primary && !(k === 'saveRate' && platform !== 'Instagram') && (!SEC_VIDEO.has(k) || VIDEO.has(g)) && (!SEC_STORY.has(k) || g === 'story'))
      .map((k) => ({met: metricOf(k), share: c ? c.cov[k] || 0 : 0})).filter((x) => x.share >= COV_MIN);
  }

  // Malé podíly (pod 10 %) na dvě desetinná místa, aby rozdíl variant nezmizel v zaokrouhlení
  const pf2 = new Intl.NumberFormat('cs-CZ', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const fmtVal = (met, v) => (v == null || !met ? 'N/A' : met.unit === 'pct' ? `${(Math.abs(v) < 0.1 ? pf2 : pf1).format(v * 100)} %` : met.unit === 's' ? `${pf1.format(v)} s` : fmtN(v));
  const fmtD = (d) => (d == null ? 'N/A' : `${d > 0 ? '+' : d < 0 ? '−' : '±'}${pf1.format(Math.abs(d) * 100)} %`);
  const posts = (n) => `${nf.format(n)} ${n === 1 ? 'příspěvku' : 'příspěvků'}`;
  const few = (n) => n >= 2 && n <= 4;
  const postsNom = (n, adj = ['', '', '']) => `${nf.format(n)} ${n === 1 ? adj[0] + 'příspěvek' : few(n) ? adj[1] + 'příspěvky' : adj[2] + 'příspěvků'}`;
  const verb = (n, one, many) => (few(n) ? many : one);
  const quant = (s, p) => { if (!s.length) return null; const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  const spread = (vals) => { const s = vals.slice().sort((a, b) => a - b); return s.length ? {min: s[0], max: s[s.length - 1], q1: quant(s, 0.25), q3: quant(s, 0.75)} : null; };
  const uniq = (xs) => [...new Set(xs)];
  const ageOf = (mt) => (mt === 'story' ? STORY_AGE : VERDICT_AGE);
  const minNOf = (e) => Math.max(e.mt === 'story' ? MIN_N_STORY : MIN_N, Math.round(Number(e.minN)) || 0);

  // ---------- vyhodnocení experimentu ----------
  // Varianta: vybrané příspěvky stejného účtu, sítě, formátu a distribuce (organický test bez prokázaně placených, placený jen s placenými).
  // Hodnotí se dozrálé příspěvky se známou hodnotou metriky, hodnota varianty je medián. Referenční skupina: ostatní dozrálé příspěvky
  // stejného účtu, sítě, formátu a distribuce v celém výřezu. d = medián B ÷ medián A − 1; srovnání mediánů, ne statistický test.
  function evalExp(e, all, dataDay) {
    const met = metricOf(e.metric), byKey = new Map(all.map((r) => [r.key, r])), age = ageOf(e.mt), minN = minNOf(e);
    const keysA = uniq(jsonList(e.a).map(String)), keysB = uniq(jsonList(e.b).map(String)).filter((k) => !keysA.includes(k));
    const distOk = (r) => (e.dist === 'paid' ? r.paid === true : r.paid !== true);
    const fits = (r) => r.account === e.account && r.platform === e.platform && r.mt === e.mt && distOk(r);
    const side = (keys) => {
      const rs = keys.map((k) => byKey.get(k)).filter(Boolean), ok = rs.filter(fits);
      const mature = ok.filter((r) => dayDiff(dataDay, r.date) >= age);
      const vals = met ? mature.map(met.f).filter((v) => v != null) : [];
      return {keys, rs: rs.slice().sort((a, b) => (a.date < b.date ? 1 : -1)), missing: keys.length - rs.length, wrong: rs.length - ok.length,
        young: ok.length - mature.length, mature: mature.length, vals, med: median(vals), sp: spread(vals), cov: mature.length ? vals.length / mature.length : null,
        last: ok.reduce((x, r) => (r.date > x ? r.date : x), ''), need: Math.max(0, minN - vals.length - (ok.length - mature.length))};
    };
    const A = side(keysA), B = side(keysB), inExp = new Set(keysA.concat(keysB));
    const refRows = met ? all.filter((r) => !inExp.has(r.key) && fits(r) && dayDiff(dataDay, r.date) >= age) : [];
    const refVals = met ? refRows.map(met.f).filter((v) => v != null) : [];
    const ref = {n: refVals.length, med: refVals.length >= REF_MIN ? median(refVals) : null, sp: spread(refVals),
      from: refRows.reduce((x, r) => (!x || r.date < x ? r.date : x), ''), to: refRows.reduce((x, r) => (r.date > x ? r.date : x), '')};
    const last = [A.last, B.last].filter(Boolean).sort().pop() || null;
    const readyOn = last ? addDays(last, age) : null;
    const matured = A.mature + B.mature, valued = A.vals.length + B.vals.length;
    const cov = matured ? valued / matured : null;
    const problems = [];
    if (!met) problems.push('Primární metrika není v povoleném seznamu.');
    if (A.wrong || B.wrong) problems.push(`Některé vybrané příspěvky nejsou ze stejného účtu, sítě a formátu, nebo nemají distribuci testu (${e.dist === 'paid' ? 'placený' : 'organický'}); do srovnání nejdou.`);
    [['A', A], ['B', B]].forEach(([n, s]) => {
      if (s.vals.length < minN) problems.push(`Varianta ${n} má ${postsNom(s.vals.length, ['dozrálý ', 'dozrálé ', 'dozrálých '])} s hodnotou, potřeba jsou aspoň ${minN}.`);
    });
    let verdict = null;
    if (!problems.length) {
      const d = A.med > 0 ? B.med / A.med - 1 : B.med > 0 ? null : 0;
      verdict = {d, res: d == null ? 'win' : Math.abs(d) < DIFF_MIN ? 'neutral' : d > 0 ? 'win' : 'fail'};
    }
    const dRef = (s) => (s.med != null && ref.med > 0 ? s.med / ref.med - 1 : null);
    const status = e.status === 'closed' ? 'closed' : verdict ? 'due' : 'run';
    return {met, minN, age, A, B, ref, readyOn, cov, weak: cov != null && cov < COV_MIN, need: A.need + B.need, problems, verdict, status,
      dRefA: dRef(A), dRefB: dRef(B)};
  }
  const STATUS = {run: ['Sbíráme data', 'mid'], due: ['Čeká na verdikt', 'up'], closed: ['Uzavřeno', '']};
  const RESULT = {win: 'WIN', fail: 'FAIL', neutral: 'NEUTRAL', nodata: 'NEDOSTATEK DAT'};
  const RES_TXT = {win: 'test (B) vychází líp než kontrola (A)', fail: 'test (B) vychází hůř než kontrola (A)', neutral: 'rozdíl pod 10 %, bez jasného rozdílu', nodata: 'na verdikt chybí data'};
  // Důvod verdiktu z povoleného seznamu (kap. 7); metriky, u kterých se důvod předvybere
  const REASONS = [
    ['hookStrong', 'Silný hook (3s Retention / Attention nad mediánem)', ['attention', 'ret3s'], 'win'],
    ['hookWeak', 'Slabý hook (3s Retention / Attention pod mediánem)', ['attention', 'ret3s'], 'fail'],
    ['shareHigh', 'Vysoká Share Rate', ['shareRate', 'shareRateViews'], 'win'],
    ['shareLow', 'Nízká Share Rate', ['shareRate', 'shareRateViews'], 'fail'],
    ['saveHigh', 'Vysoká Save Rate (jen IG)', ['saveRate'], 'win'],
    ['saveLow', 'Nízká Save Rate (jen IG)', ['saveRate'], 'fail'],
    ['complHigh', 'Vysoká Completion / 1min Hold (video)', ['completionStory', 'hold1m', 'completion'], 'win'],
    ['complLow', 'Nízká Completion / 1min Hold (video)', ['completionStory', 'hold1m', 'completion'], 'fail'],
    ['ctrHigh', 'Vysoká CTR (link testy)', ['ctr', 'linkCtr', 'ctrReg'], 'win'],
    ['ctrLow', 'Nízká CTR (link testy)', ['ctr', 'linkCtr', 'ctrReg'], 'fail'],
    ['reachLow', 'Nízký Reach vs. peer medián (distribuce)', [], ''],
    ['replyHigh', 'Vysoká Reply Rate (Stories)', ['replyRate'], 'win'],
    ['replyLow', 'Nízká Reply Rate (Stories)', ['replyRate'], 'fail'],
    ['nodata', 'Nedostatek dat (N < min, coverage < 80 %)', [], ''],
    ['other', 'Jiný (povinný text z dat)', [], ''],
  ];
  const REASON = Object.fromEntries(REASONS.map(([k, l]) => [k, l]));
  const reasonsFor = (platform) => REASONS.filter(([k]) => !(k.startsWith('save') && platform !== 'Instagram'));
  const suggestReason = (e, ev) => { if (!ev.verdict) return ''; if (ev.weak) return 'nodata';
    const r = REASONS.find(([, , mets, dir]) => mets.includes(e.metric) && dir === ev.verdict.res); return r ? r[0] : ''; };
  // Zakázané závěry bez dat (kap. 7)
  const BANNED = /shadow\s*-?\s*ban|algoritmus\s+n[áa]s\s+potla[čc]il|nechytlo/i;
  // Šablona dalšího kroku (kap. 8)
  function nextTemplate(e, ev, res, today) {
    const met = metricOf(e.metric), fmt = MT[e.mt] || e.mt, b = e.bLabel || 'varianta B';
    if (res === 'win') return `Zařadit do playbooku: 3× týdně ${fmt} s variantou „${b}“. Kontrolní metrika: ${metName(met, e.platform)} ≥ medián${ev.ref.med != null ? ` (${fmtVal(met, ev.ref.med)})` : ''}. Review za 30 dní (${dShort(addDays(today, 30))}).`;
    if (res === 'fail') return `Stop: neopakovat „${b}“. Nahradit variantou C: [popis]. Nový test od ${dShort(addDays(today, 7))}`;
    if (res === 'neutral') return 'Prodloužit sběr o 7 dní / zvýšit N na 5 postů na variantu. Bez změny formátu.';
    const side = ev.A.need >= ev.B.need ? 'A' : 'B', n = Math.max(ev.A.need, ev.B.need, 1);
    return `Doplnit ${n} ${n === 1 ? 'post' : few(n) ? 'posty' : 'postů'} varianty ${side} do příštího týdne, jinak test zrušit.`;
  }
  // Důvod z dat: mediány obou variant s N, referenční skupina a rozdíl B proti A
  function reasonText(e, ev) {
    const m = ev.met, part = (n, label, s) => `${n}${label ? ` (${label})` : ''}: medián ${fmtVal(m, s.med)} z ${posts(s.vals.length)}`;
    const ref = ev.ref.med != null ? `referenční skupina ${fmtVal(m, ev.ref.med)} (N ${nf.format(ev.ref.n)})` : `referenční skupina má jen ${posts(ev.ref.n)}, medián se neukazuje`;
    const v = ev.verdict;
    const end = !v ? '' : v.d == null ? ' Kontrola má medián 0, test vychází výš.' : v.res === 'neutral' ? ` Rozdíl ${fmtD(v.d)} je pod 10 %.` : ` Test vychází o ${fmtD(v.d)} proti kontrole.`;
    return `${metName(m, e.platform)}: ${part('A', e.aLabel, ev.A)}; ${part('B', e.bLabel, ev.B)}; ${ref}.${end}`;
  }
  // Kontrola uzavření: verdikt jen při dostatku dat, důvod z povoleného seznamu, další krok bez zakázaných závěrů
  function closeErr(c, ev, platform) {
    if (!ev.verdict) return `Verdikt nejde vydat: některá varianta má méně než ${ev.minN} dozrálé příspěvky. Jde jen prodloužit sběr.`;
    if (!['win', 'fail', 'neutral'].includes(c.result)) return 'Vyberte výsledek WIN, FAIL, nebo NEUTRAL.';
    if (!reasonsFor(platform).some(([k]) => k === c.reasonKey)) return 'Vyberte důvod z povoleného seznamu.';
    if (c.reasonKey === 'other' && !String(c.note || '').trim()) return 'U důvodu „Jiný“ doplňte text z dat.';
    if (BANNED.test(`${c.note || ''} ${c.next || ''}`)) return 'Shadowban, „algoritmus nás potlačil“ ani „nechytlo se“ nejsou důvod z dat. Napište, co ukazují čísla.';
    if (!String(c.next || '').trim()) return 'Doplňte další krok pro redakci.';
    if (/\[[^\]]*\]/.test(c.next)) return 'Další krok má nevyplněné místo v hranatých závorkách.';
    return '';
  }
  // Věta do knihovny poznatků z uložených čísel v okamžiku verdiktu
  function learnText(e) {
    const met = metricOf(e.metric), s = e.stats || {}, a = `„${e.aLabel || 'A'}“`, b = `„${e.bLabel || 'B'}“`;
    const nums = s.a != null && s.b != null ? `: medián ${fmtVal(met, s.b)} proti ${fmtVal(met, s.a)}${s.d != null ? ` (${fmtD(s.d)})` : ''}, N ${nf.format(s.nb || 0)} a ${nf.format(s.na || 0)}` : '';
    if (e.result === 'win') return `${b} má vyšší ${metName(met, e.platform)} než ${a}${nums}.`;
    if (e.result === 'fail') return `${b} má nižší ${metName(met, e.platform)} než ${a}${nums}.`;
    return `Mezi ${b} a ${a} není v ${metName(met, e.platform)} jasný rozdíl${nums}.`;
  }

  // ---------- zápis do úložiště ----------
  let db = null, me = null, users = null, canEdit = null, busy = false;
  const names = new Map(), asked = new Set();
  (async () => {
    try {
      const c = globalThis.claude;
      if (!c || !c.use) { canEdit = false; return; }
      const [d, u] = await Promise.all([c.use('db'), c.use('user')]);
      db = d; users = u;
      canEdit = Boolean(d && u && await u.canEdit());
      if (u && u.id) me = await u.id().catch(() => null);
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
  const list = (v) => jsonList(v).map(String);
  const clean = (e) => { const a = uniq(list(e.a)), b = uniq(list(e.b)).filter((k) => !a.includes(k));
    return {title: e.title || '', hyp: e.hyp || '', account: e.account || '', platform: e.platform || '', mt: e.mt || '', goal: GOAL[e.goal] ? e.goal : '',
      dist: e.dist === 'paid' ? 'paid' : 'organic', metric: e.metric || '', den: e.den || denOf(metricOf(e.metric), e.platform), src: e.src || (metricOf(e.metric) || {}).src || '',
      secondary: list(e.secondary).slice(0, 2), aLabel: e.aLabel || '', bLabel: e.bLabel || '', a, b, minN: Number(e.minN) || '', due: e.due || '', owner: e.owner || '', utm: e.utm || '',
      status: e.status === 'closed' ? 'closed' : 'open', result: RESULT[e.result] ? e.result : '', reasonKey: e.reasonKey || '', reasonNote: e.reasonNote || '', reason: e.reason || '',
      next: e.next || e.task || '', stats: e.stats && typeof e.stats === 'object' ? e.stats : null, coverage: e.coverage == null ? null : Number(e.coverage),
      created: e.created || '', closed: e.closed || '', log: jsonList(e.log).filter((x) => x && typeof x === 'object').slice(-50)}; };
  const logged = (row, what) => Object.assign(row, {log: row.log.concat({at: new Date().toISOString(), by: me || '', what})});
  const nameOf = (id) => (!id ? 'editor' : names.get(id) || 'editor');
  function askNames(ids) {
    const need = uniq(ids.filter((id) => id && !names.has(id) && !asked.has(id)));
    if (!need.length || !users || !users.profiles) return;
    need.forEach((id) => asked.add(id));
    users.profiles(need).then((ps) => { need.forEach((id) => { const n = ps && ps[id] && ps[id].name; if (n) names.set(id, n); }); if ((dash.params() || {}).sub === 'detail') renderDetail(); }).catch(() => {});
  }

  // ---------- stav stránky ----------
  let S = null, draft = null, delAsk = null, close = null;
  const lib = {q: '', pl: '', res: ''};
  const rowsOf = () => { const d = dash.data('experimenty'); return {status: d.status, list: d.status === 'ok' && Array.isArray(d.data) ? d.data.filter((r) => r && r.id) : []}; };
  const nowDay = () => new Date().toISOString().slice(0, 10);

  function renderExp(m, p, sub) {
    const c = dash.data('content'), all = c.status === 'ok' ? prepared(c.data) : [];
    S = {m, p, all, dataDay: m.dataDay, today: nowDay(), cov: coverage(all), ex: rowsOf()};
    if (sub === 'list') renderList();
    if (sub === 'new') renderForm();
    if (sub === 'detail') renderDetail();
    if (sub === 'learn') renderLearn();
    if (sub === 'metrics') renderMetrics();
  }

  const editNote = () => (canEdit === null ? '<p class="rn-sub">Zjišťuji, jestli můžete experimenty upravovat…</p>'
    : canEdit ? '' : '<p class="rn-sub">Zakládat, upravovat a vyhodnocovat experimenty mohou editoři dashboardu. Ostatní je vidí jen ke čtení.</p>');
  const pill = (st, txt) => `<span class="rn-pill rn-pill-${STATUS[st][1] || 'mid'}">${esc(txt || STATUS[st][0])}</span>`;
  const resPill = (res) => `<span class="rn-x-res rn-x-res-${res}">${RESULT[res]}</span>`;
  const runTxt = (ev) => (ev.need ? `Sbíráme data — chybí ${postsNom(ev.need)}` : ev.readyOn && ev.A.young + ev.B.young ? `Sbíráme data — zraje do ${dShort(ev.readyOn)}` : 'Sbíráme data');
  // Přehled testů: běží, čeká na verdikt, vyhráno a prohráno za 30 dní, testy za týden (průměr 4 týdnů)
  function strip(items, today) {
    const recent = items.filter(({e}) => e.status === 'closed' && e.closed && dayDiff(today, e.closed) <= 30);
    const created = items.filter(({e}) => e.created && dayDiff(today, e.created) < 28 && dayDiff(today, e.created) >= 0).length;
    return {run: items.filter(({ev}) => ev.status === 'run').length, due: items.filter(({ev}) => ev.status === 'due').length,
      win: recent.filter(({e}) => e.result === 'win').length, fail: recent.filter(({e}) => e.result === 'fail').length, velocity: created / 4};
  }

  function renderList() {
    const el = $('rn-x-list');
    if (S.ex.status !== 'ok') { el.innerHTML = `<p class="rn-empty">${S.ex.status === 'loading' ? 'Načítám experimenty…' : 'Experimenty se nepodařilo načíst.'}</p>`; return; }
    const items = S.ex.list.map((e) => ({e, ev: evalExp(e, S.all, S.dataDay)})), st = strip(items, S.today);
    const order = {due: 0, run: 1, closed: 2};
    items.sort((a, b) => order[a.ev.status] - order[b.ev.status] || String(b.e.created).localeCompare(String(a.e.created)));
    const tile = (lab, val, sub) => `<div class="rn-kpi"><span class="rn-kpi-lab">${lab}</span><span class="rn-kpi-val">${val}</span>${sub ? `<span class="rn-kpi-sub">${sub}</span>` : ''}</div>`;
    el.innerHTML = `<div class="rn-hub-q"><h2>${!items.length ? 'Zatím tu není žádný experiment' : st.due ? `${nf.format(st.due)} ${st.due === 1 ? 'test čeká' : few(st.due) ? 'testy čekají' : 'testů čeká'} na verdikt` : 'Žádný test zatím nečeká na verdikt'}</h2>
      <p>Test má hypotézu, kontrolu (A) a test (B) z příspěvků jednoho účtu, sítě, formátu a distribuce, primární cíl a metriku z povoleného seznamu a srovnání s referenční skupinou. Verdikt jde vydat, až má každá varianta aspoň ${MIN_N} příspěvky starší než ${VERDICT_AGE} dní.</p></div>
      <div class="rn-kpis rn-x-kpis">${tile('Běží', nf.format(st.run))}${tile('Čeká na verdikt', nf.format(st.due))}${tile('Vyhráno / prohráno', `${nf.format(st.win)} / ${nf.format(st.fail)}`, 'za 30 dní')}${tile('Test Velocity', pf1.format(st.velocity), 'testů týdně, průměr 4 týdnů')}</div>
      ${canEdit ? `<button type="button" class="rn-btn" data-x-act="new"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Nový experiment</button>` : editNote()}
      ${items.length ? `<div class="rn-tablewrap"><table class="rn-table rn-x-table"><thead><tr><th>Experiment</th><th>Síť · formát · cíl</th><th>Primární metrika</th><th>B proti mediánu</th><th>Stav</th><th>Výsledek</th><th>Termín</th></tr></thead><tbody>
      ${items.map(({e, ev}) => { const res = e.status === 'closed' ? e.result : ev.verdict ? ev.verdict.res : 'nodata', over = e.status !== 'closed' && e.due && S.today > e.due;
        return `<tr class="rn-row" data-set="exp" data-v="${esc(e.id)}" tabindex="0"><td><b>${esc(e.title || '(bez názvu)')}</b><small>${esc(e.owner ? 'vlastník ' + e.owner : e.account)}</small></td>
        <td><span class="rn-who"><i class="rn-dot" style="background:${NET_COL[e.platform] || 'var(--muted)'}"></i>${esc(e.account)}<small>${esc(fmtName(e.platform, e.mt))} · ${esc(GOAL[e.goal] || 'cíl neuveden')}</small></span></td>
        <td>${esc(metName(ev.met, e.platform))}</td>
        <td class="rn-x-num">${ev.met ? `${esc(fmtVal(ev.met, ev.B.med))}<small>${ev.dRefB != null ? `${fmtD(ev.dRefB)} proti mediánu · ` : ''}N ${nf.format(ev.B.vals.length)}</small>` : 'N/A'}</td>
        <td>${pill(ev.status, ev.status === 'run' ? runTxt(ev) : '')}</td>
        <td>${res ? resPill(res) : '—'}${e.status !== 'closed' && ev.verdict ? '<small>návrh z dat</small>' : ''}</td>
        <td class="${over ? 'rn-x-over' : ''}">${e.status === 'closed' ? (e.closed ? `uzavřeno ${dShort(e.closed)}` : '—') : e.due ? `${dShort(e.due)}${over ? '<small>po termínu</small>' : ''}` : '—'}</td></tr>`; }).join('')}</tbody></table></div>` : ''}`;
  }

  // ---------- formulář ----------
  function startDraft() {
    const id = S.p.xedit || '', row = id ? S.ex.list.find((e) => e.id === id) : null;
    if (draft && draft.id === (row ? id : '')) return;
    const e = row ? clean(row) : clean({});
    draft = {id: row ? id : '', locked: Boolean(row), title: e.title, hyp: e.hyp, acc: e.account ? e.account + '|' + e.platform : '', mt: e.mt, goal: e.goal, dist: e.dist, metric: e.metric,
      secondary: e.secondary, aLabel: e.aLabel, bLabel: e.bLabel, owner: e.owner, minN: String(e.minN || ''), due: e.due || addDays(nowDay(), VERDICT_AGE), utm: e.utm,
      a: e.a, b: e.b, q: '', n: PICK_STEP, base: e, err: ''};
  }
  // Předvyplnění nového testu z poznatku (Znovu otestovat)
  function retestDraft(e) {
    const x = clean(e);
    draft = {id: '', locked: false, title: `Znovu: ${x.title}`.slice(0, 120), hyp: x.hyp, acc: x.account + '|' + x.platform, mt: x.mt, goal: x.goal, dist: x.dist, metric: x.metric,
      secondary: x.secondary, aLabel: x.aLabel, bLabel: x.bLabel, owner: x.owner, minN: String(x.minN || ''), due: addDays(nowDay(), VERDICT_AGE), utm: x.utm, a: [], b: [], q: '', n: PICK_STEP, base: clean({}), err: ''};
  }
  const accounts = () => [...new Map(S.all.map((r) => [r.account + '|' + r.platform, {account: r.account, platform: r.platform, radio: r.radio}])).values()]
    .sort((a, b) => a.radio.localeCompare(b.radio, 'cs') || a.account.localeCompare(b.account, 'cs') || a.platform.localeCompare(b.platform));
  const mtsOf = (acc) => { const [a, pl] = acc.split('|'); return [...new Set(S.all.filter((r) => r.account === a && r.platform === pl).map((r) => r.mt))]; };
  const lastPost = (d, all) => { const keys = new Set(d.a.concat(d.b)); return all.filter((r) => keys.has(r.key)).reduce((x, r) => (r.date > x ? r.date : x), ''); };

  function renderForm() {
    const el = $('rn-x-new');
    if (!canEdit) { el.innerHTML = `<h2>Nový experiment</h2>${editNote() || ''}`; return; }
    startDraft();
    const d = draft, accs = accounts(), [, pl] = d.acc ? d.acc.split('|') : ['', ''], lock = d.locked ? ' disabled' : '';
    const mts = d.acc ? mtsOf(d.acc) : [], fk = d.acc && d.mt;
    const mo = fk && d.goal ? metricOptions(S.cov, pl, d.mt, d.goal) : null, sec = fk && d.metric ? secondaryOptions(S.cov, pl, d.mt, d.metric) : [];
    const opt = (v, label, cur, dis) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(label)}</option>`;
    const minDue = (() => { const l = lastPost(d, S.all); return l ? addDays(l, ageOf(d.mt)) : ''; })();
    const goalBlock = !fk ? '' : !d.goal ? '' : mo.why ? `<div class="rn-x-stop" role="alert"><b>Pro tuto kombinaci Meta neposkytuje měřitelnou primární metriku. Změň cíl nebo formát.</b><span>${esc(mo.why)}</span></div>`
      : `<label class="rn-x-wide">Primární metrika<select class="rn-search" data-x-f="metric"${lock}><option value="">Vyberte metriku</option>${mo.list.map((x) => opt(x.met.k, `${metName(x.met, pl)} — ${metTxt(x.met, pl)}${x.ok ? ` (v archivu u ${Math.round(x.share * 100)} % příspěvků)` : ' — N/A v archivu'}`, d.metric, !x.ok)).join('')}</select>
        ${mo.list.some((x) => !x.ok) ? `<ul class="rn-x-na">${mo.list.filter((x) => !x.ok).map((x) => `<li><b>${esc(metName(x.met, pl))}: N/A.</b> ${esc(x.why)}</li>`).join('')}</ul>` : ''}
        ${mo.list.every((x) => !x.ok) ? '<small class="rn-x-warn">Žádnou povolenou metriku pro tuto kombinaci archiv nemá, test by nešel vyhodnotit. Změňte cíl nebo formát.</small>' : '<small>Nabízí se jen povolený seznam ze zadání (kap. 5); metriky, které archiv nemá, nejdou vybrat. Přehled je na stránce Dostupnost metrik.</small>'}</label>`;
    el.innerHTML = `<div><h2>${d.id ? 'Upravit experiment' : 'Nový experiment'}</h2><p class="rn-sub">A je kontrola, B test. Obě varianty jsou ze stejného účtu, sítě, formátu a distribuce, takže se fotka nesrovnává s videem.${d.locked ? ' Účet, formát, cíl, distribuce a primární metrika jsou po založení zamčené.' : ''}</p></div>
      <div class="rn-x-form">
        <label class="rn-x-wide">Název<input class="rn-search" data-x-f="title" value="${esc(d.title)}" maxlength="120" placeholder="Např. Otázka v prvním řádku proti oznámení"></label>
        <label class="rn-x-wide">Hypotéza<textarea class="rn-search" data-x-f="hyp" rows="2" maxlength="600" placeholder="Když … , pak … , protože …">${esc(d.hyp)}</textarea></label>
        <label>Účet a síť<select class="rn-search" data-x-f="acc"${lock}><option value="">Vyberte účet</option>${accs.map((a) => opt(a.account + '|' + a.platform, `${a.account} · ${a.platform}`, d.acc)).join('')}</select></label>
        <label>Formát<select class="rn-search" data-x-f="mt"${d.acc && !d.locked ? '' : ' disabled'}><option value="">Vyberte formát</option>${mts.map((mt) => opt(mt, MT[mt] || mt, d.mt)).join('')}</select></label>
        <label>Primární cíl<select class="rn-search" data-x-f="goal"${fk && !d.locked ? '' : ' disabled'}><option value="">Vyberte cíl</option>${GOALS.map(([k, v]) => opt(k, v, d.goal)).join('')}</select></label>
        <label>Distribuce<select class="rn-search" data-x-f="dist"${lock}>${opt('organic', 'Organický', d.dist)}${opt('paid', 'Placený', d.dist)}</select><small>Organický a placený se v jednom testu nemíchají.</small></label>
        ${goalBlock}
        ${sec.length ? `<fieldset class="rn-x-wide rn-x-sec"><legend>Sekundární metriky (nejvýš 2)</legend>${sec.map((x) => { const on = d.secondary.includes(x.met.k);
          return `<label><input type="checkbox" data-x-sec="${esc(x.met.k)}"${on ? ' checked' : ''}${!on && d.secondary.length >= 2 ? ' disabled' : ''}>${esc(metName(x.met))}<small>${esc(metTxt(x.met, pl))}</small></label>`; }).join('')}</fieldset>` : ''}
        <label>Varianta A (kontrola)<input class="rn-search" data-x-f="aLabel" value="${esc(d.aLabel)}" maxlength="80" placeholder="Jak to děláme teď"></label>
        <label>Varianta B (test)<input class="rn-search" data-x-f="bLabel" value="${esc(d.bLabel)}" maxlength="80" placeholder="Co B dělá jinak"></label>
        <label>Vlastník<input class="rn-search" data-x-f="owner" value="${esc(d.owner)}" maxlength="60" placeholder="Kdo test vede"></label>
        <label>Minimální N na variantu<input class="rn-search" type="number" min="${d.mt === 'story' ? MIN_N_STORY : MIN_N}" step="1" data-x-f="minN" value="${esc(d.minN)}" placeholder="${d.mt === 'story' ? MIN_N_STORY : MIN_N}"><small>Výchozí ${MIN_N}, u Stories ${MIN_N_STORY}.</small></label>
        <label>Termín verdiktu<input class="rn-search" type="date" data-x-f="due" value="${esc(d.due)}"${minDue ? ` min="${minDue}"` : ''}><small>${minDue ? `Nejdřív ${dShort(minDue)}: poslední vybraný příspěvek + ${ageOf(d.mt)} dní.` : `Příspěvky dozrávají ${ageOf(d.mt)} dní.`}</small></label>
        ${d.goal === 'signup' || d.goal === 'traffic' ? `<label class="rn-x-wide">UTM parametry${d.goal === 'signup' ? ' (povinné)' : ''}<input class="rn-search" data-x-f="utm" value="${esc(d.utm)}" maxlength="300" placeholder="utm_source=instagram&amp;utm_medium=social&amp;utm_campaign=…"><small>Bez UTM test na Registraci založit nejde.</small></label>` : ''}
      </div>
      ${fk ? `<div class="rn-x-pickhead"><h3>Příspěvky variant</h3><input type="search" class="rn-search" data-x-f="q" value="${esc(d.q)}" placeholder="Hledat v textu příspěvku" aria-label="Hledat příspěvky"></div><div id="rn-x-pick"></div>` : '<p class="rn-sub">Po výběru účtu a formátu se tu ukážou jeho příspěvky.</p>'}
      <p class="rn-x-err" id="rn-x-err" role="alert">${esc(d.err)}</p>
      <div class="rn-x-actions"><button type="button" class="rn-btn" data-x-act="save">${d.id ? 'Uložit změny' : 'Založit experiment'}</button><button type="button" class="rn-btn rn-btn-ghost" data-x-act="cancel">Zrušit</button></div>`;
    if (fk) renderPick();
  }
  function renderPick() {
    const el = $('rn-x-pick'); if (!el || !draft) return;
    const d = draft, [acc, pl] = d.acc.split('|'), met = metricOf(d.metric), q = d.q.trim().toLowerCase(), age = ageOf(d.mt);
    const sel = new Set(d.a.concat(d.b)), distOk = (r) => (d.dist === 'paid' ? r.paid === true : r.paid !== true);
    const rs = S.all.filter((r) => r.account === acc && r.platform === pl && r.mt === d.mt && (sel.has(r.key) || distOk(r)) && (!q || String(r.title).toLowerCase().includes(q)))
      .sort((a, b) => (sel.has(b.key) - sel.has(a.key)) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const shown = rs.slice(0, d.n);
    if (!rs.length) { el.innerHTML = `<p class="rn-empty">${d.dist === 'paid' ? 'Archiv žádný příspěvek tohoto formátu jako placený neoznačuje, placený test nemá z čeho vybírat.' : 'Hledání nic nenašlo.'}</p>`; return; }
    el.innerHTML = `<p class="rn-sub">Kontrola (A): <b>${nf.format(d.a.length)}</b> · test (B): <b>${nf.format(d.b.length)}</b> · ${nf.format(rs.length)} příspěvků ${q ? 'odpovídá hledání' : 'tohoto formátu'}. Vybrané jsou nahoře; stejný příspěvek se do testu nepřidá dvakrát.</p>
      <ul class="rn-x-pick">${shown.map((r) => {
        const inA = d.a.includes(r.key), inB = d.b.includes(r.key), ag = dayDiff(S.dataDay, r.date);
        return `<li><span class="rn-x-pickt"><small>${dShort(r.date)}${ag < age ? ` · zraje do ${dShort(addDays(r.date, age))}` : ''}${!distOk(r) ? ` · ${r.paid === true ? 'placený' : 'distribuce neodpovídá'}, do srovnání nejde` : ''}</small>${esc(String(r.title).slice(0, 140))}</span>
          <span class="rn-x-pickv">${met ? esc(fmtVal(met, met.f(r))) : ''}</span>
          <span class="rn-seg"><button type="button" data-xp="a" data-key="${esc(r.key)}" aria-pressed="${inA}" aria-label="Do kontroly A">A</button><button type="button" data-xp="b" data-key="${esc(r.key)}" aria-pressed="${inB}" aria-label="Do testu B">B</button></span></li>`;
      }).join('')}</ul>${rs.length > shown.length ? `<button type="button" class="rn-more" data-x-act="more">Ukázat další (${nf.format(rs.length - shown.length)})</button>` : ''}`;
  }
  // Kontrola před založením (kap. 10 a 11); příspěvky mohou přibýt později
  function draftErr(d, cov = S.cov, all = S.all) {
    if (!d.title.trim()) return 'Doplňte název experimentu.';
    if (!d.hyp.trim()) return 'Doplňte hypotézu.';
    if (!d.acc || !d.mt) return 'Vyberte účet, síť a formát.';
    if (!GOAL[d.goal]) return 'Vyberte primární cíl.';
    const [, pl] = d.acc.split('|'), mo = metricOptions(cov, pl, d.mt, d.goal);
    if (mo.why) return `Pro tuto kombinaci Meta neposkytuje měřitelnou primární metriku. Změň cíl nebo formát. ${mo.why}`;
    const o = mo.list.find((x) => x.met.k === d.metric);
    if (!o) return 'Meta tuto metriku neposkytuje — vyber z povoleného seznamu (stránka Dostupnost metrik).';
    if (!o.ok) return `${metName(o.met)} je v archivu N/A: ${o.why} Test by nešel vyhodnotit.`;
    const sec = new Set(secondaryOptions(cov, pl, d.mt, d.metric).map((x) => x.met.k));
    if (d.secondary.length > 2 || d.secondary.some((k) => !sec.has(k))) return 'Sekundární metriky: nejvýš 2 z povoleného seznamu.';
    if (!d.owner.trim()) return 'Doplňte vlastníka testu.';
    if (d.goal === 'signup' && !/utm_[a-z]+=/i.test(d.utm || '')) return 'Test na Registraci vyžaduje UTM parametry (utm_source, utm_medium, utm_campaign).';
    const mn = d.minN === '' ? (d.mt === 'story' ? MIN_N_STORY : MIN_N) : Number(d.minN);
    if (!Number.isInteger(mn) || mn < (d.mt === 'story' ? MIN_N_STORY : MIN_N)) return `Minimální N je aspoň ${d.mt === 'story' ? MIN_N_STORY : MIN_N}.`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.due || '')) return 'Doplňte termín verdiktu.';
    const l = lastPost(d, all);
    if (l && d.due < addDays(l, ageOf(d.mt))) return `Termín verdiktu je nejdřív ${dShort(addDays(l, ageOf(d.mt)))}, kdy dozraje poslední vybraný příspěvek.`;
    if (d.a.some((k) => d.b.includes(k))) return 'Příspěvek nemůže být v obou variantách.';
    return '';
  }

  // ---------- detail ----------
  // Časová osa: publikace variant, den dat a splnění časového okna
  function timeline(ev) {
    const pts = ev.A.rs.map((r) => [r, 'a']).concat(ev.B.rs.map((r) => [r, 'b']));
    if (!pts.length) return '';
    const days = pts.map(([r]) => r.date).concat([ev.readyOn, S.dataDay].filter(Boolean)).sort();
    const from = days[0], to = days[days.length - 1], span = Math.max(1, dayDiff(to, from)), W = 600, x = (d) => 16 + (W - 32) * dayDiff(d, from) / span;
    const dot = ([r, s]) => { const m = dayDiff(S.dataDay, r.date) >= ev.age;
      return `<circle class="rn-x-t${s}${m ? '' : ' rn-x-young'}" cx="${x(r.date).toFixed(1)}" cy="${s === 'a' ? 24 : 46}" r="5"><title>${esc(`${s === 'a' ? 'Kontrola A' : 'Test B'} · ${dShort(r.date)}${m ? '' : ' · ještě zraje'}`)}</title></circle>`; };
    const mark = (d, cls, label) => (d ? `<line class="${cls}" x1="${x(d).toFixed(1)}" x2="${x(d).toFixed(1)}" y1="10" y2="58"/><text class="rn-x-tlab" x="${Math.min(W - 4, Math.max(4, x(d))).toFixed(1)}" y="72" text-anchor="${x(d) > W - 80 ? 'end' : x(d) < 80 ? 'start' : 'middle'}">${esc(label)}</text>` : '');
    return `<div class="rn-x-tlwrap"><svg class="rn-x-tl" viewBox="0 0 ${W} 78" role="img" aria-label="${esc(`Publikace ${pts.length} příspěvků od ${dShort(from)}, časové okno splněno ${ev.readyOn ? dShort(ev.readyOn) : '—'}, den dat ${dShort(S.dataDay)}`)}">
      <text class="rn-x-tlab" x="4" y="20">A</text><text class="rn-x-tlab" x="4" y="50">B</text>
      ${mark(ev.readyOn, 'rn-x-tready', `okno ${dShort(ev.readyOn)}`)}${ev.readyOn !== S.dataDay ? mark(S.dataDay, 'rn-x-tday', `den dat ${dShort(S.dataDay)}`) : ''}${pts.map(dot).join('')}</svg>
      <p class="rn-x-legend"><span><i class="rn-x-ka"></i>kontrola A</span><span><i class="rn-x-kb"></i>test B</span><span><i class="rn-x-ky"></i>ještě zraje</span></p></div>`;
  }
  function renderDetail() {
    const el = $('rn-x-detail'), e0 = S.ex.list.find((x) => x.id === S.p.exp);
    if (!e0) { el.innerHTML = '<p class="rn-empty">Experiment nebyl nalezen. Vyberte ho v seznamu.</p>'; return; }
    const e = Object.assign(clean(e0), {id: e0.id}), ev = evalExp(e, S.all, S.dataDay), m = ev.met, closed = e.status === 'closed';
    askNames(e.log.map((x) => x.by));
    const postLi = (r) => { const ag = dayDiff(S.dataDay, r.date), v = m ? m.f(r) : null;
      return `<li><small>${dShort(r.date)}${ag < ev.age ? ` · zraje do ${dShort(addDays(r.date, ev.age))}` : ''}</small>${r.url && /^https?:\/\//.test(r.url) ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(String(r.title).slice(0, 120))}</a>` : esc(String(r.title).slice(0, 120))}<b>${ag < ev.age ? 'zatím' : esc(fmtVal(m, v))}</b></li>`; };
    const spTxt = (sp) => (!sp ? '' : `<p class="rn-x-spread">rozptyl ${esc(fmtVal(m, sp.min))} – ${esc(fmtVal(m, sp.max))} · IQR ${esc(fmtVal(m, sp.q1))} – ${esc(fmtVal(m, sp.q3))}</p>`);
    const sideCard = (n, role, label, s, dRef, dVsA) => `<div class="rn-rtpl rn-x-side"><div class="rn-x-sidehead"><b>Varianta ${n} · ${role}</b><span>${esc(label || '')}</span></div>
      <div class="rn-x-big">${esc(fmtVal(m, s.med))}<small>medián, N ${nf.format(s.vals.length)}${dVsA != null ? ` · ${fmtD(dVsA)} proti A` : ''}${dRef != null ? ` · ${fmtD(dRef)} proti mediánu` : ''}</small></div>
      ${spTxt(s.sp)}<p class="rn-x-spread">coverage ${s.cov == null ? 'N/A' : `${Math.round(s.cov * 100)} %`}${s.cov != null && s.cov < COV_MIN ? ' · slabá data' : ''}</p>
      ${s.young ? `<p class="rn-sub">${postsNom(s.young)} ještě ${verb(s.young, 'zraje', 'zrají')}.</p>` : ''}${s.missing ? `<p class="rn-sub">${postsNom(s.missing)} už v archivu ${verb(s.missing, 'není', 'nejsou')}.</p>` : ''}
      ${s.need ? `<p class="rn-x-need">Chybí ${postsNom(s.need)} do minimálního N ${ev.minN}.</p>` : ''}
      ${s.rs.length ? `<ul class="rn-x-posts">${s.rs.map(postLi).join('')}</ul>` : '<p class="rn-empty">Zatím bez příspěvků.</p>'}</div>`;
    const secs = e.secondary.map(metricOf).filter(Boolean);
    const secBlock = secs.length ? `<details class="rn-x-more"><summary>Sekundární metriky (${secs.length})</summary><div class="rn-tablewrap"><table class="rn-table rn-x-text"><thead><tr><th>Metrika</th><th>Kontrola A</th><th>Test B</th><th>Referenční skupina</th></tr></thead><tbody>
      ${secs.map((s) => { const sv = evalExp(Object.assign({}, e, {metric: s.k}), S.all, S.dataDay);
        return `<tr><td><b>${esc(metName(s))}</b><small>${esc(metTxt(s, e.platform))}</small></td><td>${esc(fmtVal(s, sv.A.med))} <small>N ${nf.format(sv.A.vals.length)}</small></td><td>${esc(fmtVal(s, sv.B.med))} <small>N ${nf.format(sv.B.vals.length)}</small></td><td>${esc(fmtVal(s, sv.ref.med))} <small>N ${nf.format(sv.ref.n)}</small></td></tr>`; }).join('')}</tbody></table></div></details>` : '';
    const sug = ev.verdict ? `<p>${resPill(ev.verdict.res)} ${esc(RES_TXT[ev.verdict.res])}. ${esc(reasonText(e, ev))}</p>${ev.weak ? `<p class="rn-x-warn">Slabá data: metrika je jen u ${Math.round(ev.cov * 100)} % vybraných dozrálých příspěvků.</p>` : ''}<p class="rn-sub">Orientační srovnání mediánů, ne statistický test. ${e.dist === 'paid' ? 'Placený test bere jen příspěvky označené jako placené.' : 'Distribuci archiv u příspěvků nemá; vyloučené jsou jen příspěvky označené jako placené.'}</p>`
      : `${resPill('nodata')}<ul class="rn-x-probs">${ev.problems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${ev.readyOn && ev.A.young + ev.B.young ? `<p class="rn-sub">Poslední příspěvek dozraje ${dLong(ev.readyOn)}.</p>` : ''}`;
    const extendBtn = canEdit && !closed ? `<button type="button" class="rn-btn rn-btn-ghost" data-x-act="extend">Prodloužit sběr o ${EXTEND_DAYS} dní</button>` : '';
    if (!close || close.id !== e.id) close = null;
    const c = close || (ev.verdict ? {id: e.id, result: ev.verdict.res, reasonKey: suggestReason(e, ev), note: '', next: nextTemplate(e, ev, ev.verdict.res, S.today)} : null);
    if (c) close = c;
    const closeForm = canEdit && !closed && ev.verdict ? `<div class="rn-x-close"><h3>Vydat verdikt</h3>
      <label>Výsledek<select class="rn-search" data-x-c="result">${['win', 'fail', 'neutral'].map((k) => `<option value="${k}"${k === c.result ? ' selected' : ''}>${RESULT[k]}${k === ev.verdict.res ? ' · návrh z dat' : ''}</option>`).join('')}</select></label>
      <label>Důvod z dat<select class="rn-search" data-x-c="reasonKey"><option value="">Vyberte důvod</option>${reasonsFor(e.platform).map(([k, l]) => `<option value="${k}"${k === c.reasonKey ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label>Doplnění důvodu${c.reasonKey === 'other' ? ' (povinné)' : ' (nepovinné)'}<textarea class="rn-search" data-x-c="note" rows="2" maxlength="400" placeholder="Co přesně ukazují čísla">${esc(c.note)}</textarea></label>
      <label>Další krok pro redakci<textarea class="rn-search" data-x-c="next" rows="3" maxlength="500">${esc(c.next)}</textarea><small>[Akce] [Kolik] [Co přesně] [Do kdy] [Jak poznáme, že to funguje]</small></label>
      <p class="rn-x-err" id="rn-x-err" role="alert"></p><div class="rn-x-actions"><button type="button" class="rn-btn" data-x-act="close">Vydat verdikt a uzamknout</button>${extendBtn}</div></div>`
      : canEdit && !closed ? `<div class="rn-x-close"><h3>Verdikt zatím nejde vydat</h3><p class="rn-sub">Při N pod ${ev.minN} jde jen prodloužit sběr.${e.due ? ` Termín verdiktu je ${dLong(e.due)}${S.today > e.due ? ', už uplynul' : ''}.` : ''}</p><p class="rn-x-err" id="rn-x-err" role="alert"></p><div class="rn-x-actions">${extendBtn}</div></div>` : '';
    const done = closed ? `<div class="rn-x-verdict"><h3>Verdikt</h3><p>${e.result ? resPill(e.result) : ''} ${e.result ? esc(RES_TXT[e.result]) : ''}${e.closed ? ` · uzavřeno ${dLong(e.closed)}` : ''}</p>
      ${e.reasonKey ? `<p><b>Důvod:</b> ${esc(REASON[e.reasonKey] || e.reasonKey)}${e.reasonNote ? ` — ${esc(e.reasonNote)}` : ''}</p>` : ''}${e.reason ? `<p class="rn-sub">${esc(e.reason)}</p>` : ''}
      ${e.next ? `<p><b>Další krok:</b> ${esc(e.next)}</p>` : ''}<p class="rn-sub">Po verdiktu je test uzamčený; metriky a varianty se už nemění.</p></div>` : '';
    const log = e.log.length ? `<details class="rn-x-more"><summary>Audit (${e.log.length})</summary><ul class="rn-x-log">${e.log.slice().reverse().map((x) => `<li><small>${esc(String(x.at || '').slice(0, 16).replace('T', ' '))} · ${esc(nameOf(x.by))}</small>${esc(x.what || '')}</li>`).join('')}</ul></details>` : '';
    const acts = canEdit ? `<div class="rn-x-actions">${closed ? '<button type="button" class="rn-btn rn-btn-ghost" data-x-act="reopen">Znovu otevřít</button>' : '<button type="button" class="rn-btn rn-btn-ghost" data-x-act="edit">Upravit</button>'}
      ${delAsk === e.id ? '<span class="rn-sub">Smazat experiment natrvalo?</span><button type="button" class="rn-btn rn-btn-ghost" data-x-act="delyes">Ano, smazat</button><button type="button" class="rn-btn rn-btn-ghost" data-x-act="delno">Ne</button>'
        : '<button type="button" class="rn-btn rn-btn-ghost" data-x-act="del">Smazat</button>'}</div>` : editNote();
    const head = closed ? pill('closed') : ev.status === 'due' ? pill('due') : pill('run', runTxt(ev));
    el.innerHTML = `<div class="rn-card-head"><div><h2>${esc(e.title || '(bez názvu)')}</h2><p class="rn-sub">${esc(e.account)} · ${esc(fmtName(e.platform, e.mt))} · cíl ${esc(GOAL[e.goal] || 'neuveden')} · ${e.dist === 'paid' ? 'placený' : 'organický'}${e.owner ? ` · vlastník ${esc(e.owner)}` : ''} · min. N ${nf.format(ev.minN)}${e.due ? ` · termín ${dShort(e.due)}` : ''}</p></div>${head}</div>
      <p class="rn-x-hyp"><b>Hypotéza:</b> ${esc(e.hyp || '—')}</p>
      <p class="rn-x-hyp"><b>Primární metrika:</b> ${esc(metName(m, e.platform))}${m ? ` — ${esc(metTxt(m, e.platform))}; ${m.src === 'arch' ? 'sloupec archivu' : 'odvozeno z archivu'}` : ''}${ev.cov != null ? ` · coverage ${Math.round(ev.cov * 100)} %` : ''}${e.utm ? ` · UTM ${esc(e.utm)}` : ''}</p>
      <div class="rn-x-sides">${sideCard('A', 'kontrola', e.aLabel, ev.A, ev.dRefA, null)}${sideCard('B', 'test', e.bLabel, ev.B, ev.dRefB, ev.verdict ? ev.verdict.d : null)}
        <div class="rn-rtpl rn-x-side"><div class="rn-x-sidehead"><b>Referenční skupina</b><span>${esc(`${e.platform} · ${MT[e.mt] || e.mt} · ${e.dist === 'paid' ? 'placené' : 'bez placených'} · ostatní dozrálé příspěvky účtu`)}${ev.ref.from ? ` · ${dShort(ev.ref.from)} – ${dShort(ev.ref.to)}` : ''}</span></div>
          <div class="rn-x-big">${esc(fmtVal(m, ev.ref.med))}<small>${ev.ref.med != null ? `medián, N ${nf.format(ev.ref.n)}` : `jen ${posts(ev.ref.n)}, potřeba ${REF_MIN}`}</small></div>${ev.ref.med != null ? spTxt(ev.ref.sp) : ''}
          <p class="rn-sub">Cíl příspěvků archiv nemá, skupina ho proto nebere v úvahu.</p></div></div>
      ${timeline(ev)}${secBlock}
      ${done || `<div class="rn-x-verdict"><h3>${ev.verdict ? 'Návrh verdiktu z dat' : 'Proč zatím nejde vydat verdikt'}</h3>${sug}</div>`}
      ${closeForm}${log}${acts}`;
  }

  // ---------- knihovna poznatků ----------
  function learnings(rows, today) {
    return rows.map((r) => Object.assign(clean(r), {id: r.id})).filter((e) => e.status === 'closed' && ['win', 'fail', 'neutral'].includes(e.result))
      .map((e) => { const until = e.closed ? addDays(e.closed, LEARN_DAYS) : ''; return {e, text: learnText(e), until, expired: Boolean(until) && today > until}; })
      .sort((a, b) => String(b.e.closed).localeCompare(String(a.e.closed)));
  }
  function renderLearn() {
    const el = $('rn-x-learn');
    if (S.ex.status !== 'ok') { el.innerHTML = '<p class="rn-empty">Načítám experimenty…</p>'; return; }
    const all = learnings(S.ex.list, S.today), q = lib.q.trim().toLowerCase();
    const items = all.filter(({e, text}) => (!lib.pl || e.platform === lib.pl) && (!lib.res || e.result === lib.res)
      && (!q || [e.title, e.hyp, text, e.next, e.reasonNote, e.account, REASON[e.reasonKey]].join(' ').toLowerCase().includes(q)));
    const pls = uniq(all.map(({e}) => e.platform)).sort();
    const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
    el.innerHTML = `<div><h2>Knihovna poznatků</h2><p class="rn-sub">Plní se sama z vyhodnocených testů (WIN, FAIL, NEUTRAL). Poznatek platí ${LEARN_DAYS} dní od verdiktu, pak je potřeba ho znovu otestovat.</p></div>
      <div class="rn-x-filters"><input type="search" class="rn-search" data-x-l="q" value="${esc(lib.q)}" placeholder="Hledat v poznatcích" aria-label="Hledat v poznatcích">
        <select class="rn-search" data-x-l="pl" aria-label="Síť">${opt('', 'Všechny sítě', lib.pl)}${pls.map((p) => opt(p, p, lib.pl)).join('')}</select>
        <select class="rn-search" data-x-l="res" aria-label="Výsledek">${opt('', 'Všechny výsledky', lib.res)}${['win', 'fail', 'neutral'].map((k) => opt(k, RESULT[k], lib.res)).join('')}</select></div>
      ${!all.length ? '<p class="rn-empty">Zatím žádný vyhodnocený test. Poznatek vznikne, až editor vydá verdikt.</p>' : !items.length ? '<p class="rn-empty">Filtru nic neodpovídá.</p>'
        : `<div class="rn-x-learn">${items.map(({e, text, until, expired}) => `<article class="rn-rtpl rn-x-lcard"><div class="rn-x-lhead">${resPill(e.result)}${expired ? '<span class="rn-x-exp">Expirováno</span>' : ''}</div>
          <h3>${esc(e.title || '(bez názvu)')}</h3><p><b>Co jsme zjistili:</b> ${esc(text)}</p>
          <p class="rn-sub">Platí pro ${esc(e.platform)} · ${esc(MT[e.mt] || e.mt)} · ${esc(GOAL[e.goal] || 'cíl neuveden')} · ${esc(e.account)}</p>
          ${e.reasonKey ? `<p class="rn-sub">Důvod: ${esc(REASON[e.reasonKey] || '')}</p>` : ''}${e.next ? `<p class="rn-sub">Další krok: ${esc(e.next)}</p>` : ''}
          <p class="rn-sub">${until ? `${expired ? 'Platnost skončila' : 'Platí do'} ${dShort(until)}` : ''}</p>
          <div class="rn-x-actions"><button type="button" class="rn-more" data-set="exp" data-v="${esc(e.id)}">Detail testu</button>${canEdit ? `<button type="button" class="rn-btn rn-btn-ghost" data-x-act="retest" data-x-id="${esc(e.id)}">Znovu otestovat</button>` : ''}</div></article>`).join('')}</div>`}`;
  }

  // ---------- dostupnost metrik ----------
  function renderMetrics() {
    const el = $('rn-x-metrics'), cg = coverage(S.all, (r) => { const g = groupOf(r.platform, r.mt); return g ? r.platform + '|' + g : ''; });
    if (!S.all.length) { el.innerHTML = '<p class="rn-empty">V datech nejsou žádné příspěvky.</p>'; return; }
    const cell = (pl, g, goal) => { const cl = ALLOWED[pl][g][goal], c = cg.find((x) => x.key === pl + '|' + g);
      if (typeof cl === 'string') return `<td class="rn-x-no"><b>— nelze</b><small>${esc(cl)}</small></td>`;
      return `<td>${cl.map((k) => { const met = metricOf(k), share = c ? c.cov[k] || 0 : 0, ok = share >= COV_MIN;
        return `<div class="${ok ? 'rn-x-ok' : 'rn-x-low'}"><b>${ok ? '✓ ' : ''}${esc(metName(met, pl))}</b><small>${esc(metTxt(met, pl))}</small><small>${ok ? `v archivu u ${Math.round(share * 100)} % příspěvků` : `N/A: ${esc(naWhy(met, c))}`}</small></div>`; }).join('')}</td>`; };
    const table = (pl) => { const gs = Object.keys(ALLOWED[pl]);
      return `<h3><span class="rn-who"><i class="rn-dot" style="background:${NET_COL[pl] || 'var(--muted)'}"></i>${pl}</span></h3><div class="rn-tablewrap"><table class="rn-table rn-x-matrix"><thead><tr><th>Cíl</th>${gs.map((g) => { const c = cg.find((x) => x.key === pl + '|' + g);
        return `<th>${FG_NAME[g]}<small>${c ? `${nf.format(c.n)} příspěvků` : 'v archivu není'}</small></th>`; }).join('')}</tr></thead>
        <tbody>${GOALS.map(([k, v]) => `<tr><td><b>${v}</b></td>${gs.map((g) => cell(pl, g, k)).join('')}</tr>`).join('')}</tbody></table></div>`; };
    const secAvail = (k, pl) => { if (k === 'saveRate' && pl !== 'Instagram') return '<span class="rn-na">N/A</span>';
      const cs = cg.filter((c) => c.platform === pl && (!SEC_VIDEO.has(k) || VIDEO.has(c.key.split('|')[1])) && (!SEC_STORY.has(k) || c.key.endsWith('|story')));
      const best = cs.reduce((x, c) => Math.max(x, c.cov[k] || 0), 0);
      return best >= COV_MIN ? `<span class="rn-x-ok">✓ ${Math.round(best * 100)} %</span>` : '<span class="rn-na">N/A</span>'; };
    const SEC_WHEN = {saveRate: 'IG fotka, carousel, Reels jako kontext', nonFollower: 'jen z exportu s rozpadem', ret3s: 'Reels a video se zhlédnutím 3 s', completion: 'Reels a video', loopRate: 'Reels s celkovou dobou sledování',
      profileRate: 'z exportu', followRate: 'z exportu', replyRate: 'Stories', exitRate: 'Stories', commentRate: 'všechny formáty', watch: 'video a Reels'};
    el.innerHTML = `${['Instagram', 'Facebook', 'YouTube'].map(table).join('')}
      <p class="rn-sub">Facebook v archivu nerozlišuje Reels a dlouhé video, všechna videa jsou ve sloupci Reels. YouTube zadání nepokrývá; dashboard u něj nabízí jen Attention Rate pro cíl Pozornost.</p>
      <h3>Sekundární metriky (nejvýš 2 na test)</h3>
      <div class="rn-tablewrap"><table class="rn-table rn-x-text"><thead><tr><th>Metrika</th><th>Jak se počítá</th><th>Instagram</th><th>Facebook</th><th>YouTube</th><th>Kdy použít</th></tr></thead><tbody>
        ${SECONDARY.map((k) => { const met = metricOf(k); return `<tr><td><b>${esc(metName(met))}</b></td><td>${esc(met.txt)}</td>${['Instagram', 'Facebook', 'YouTube'].map((pl) => `<td>${secAvail(k, pl)}</td>`).join('')}<td>${esc(SEC_WHEN[k])}</td></tr>`; }).join('')}</tbody></table></div>
      <h3>Vyřazené metriky a náhrady</h3>
      <div class="rn-tablewrap"><table class="rn-table rn-x-text"><thead><tr><th>Vyřazeno</th><th>Proč</th><th>Náhrada</th></tr></thead><tbody>${EXCLUDED.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- napojení: odznak v detailu příspěvku ----------
  function badgeFor(key) {
    const d = dash.data('experimenty'); if (!key || d.status !== 'ok' || !Array.isArray(d.data)) return '';
    const hits = d.data.filter((e) => e && e.id).map((e) => [e, list(e.a).includes(key) ? 'A' : list(e.b).includes(key) ? 'B' : '']).filter(([, v]) => v);
    return hits.length ? `<p class="rn-x-badges">${hits.map(([e, v]) => `<button type="button" class="rn-x-badge" data-x-act="goexp" data-x-id="${esc(e.id)}">Součást testu: ${esc(e.title || '(bez názvu)')} · ${v === 'A' ? 'kontrola A' : 'test B'}</button>`).join('')}</p>` : '';
  }

  // ---------- ovládání ----------
  const err = (t) => { const p = $('rn-x-err'); if (p) p.textContent = t; };
  const FIELD_CS = {title: 'název', hyp: 'hypotéza', aLabel: 'popis A', bLabel: 'popis B', owner: 'vlastník', secondary: 'sekundární metriky', minN: 'minimální N', due: 'termín', utm: 'UTM', a: 'příspěvky A', b: 'příspěvky B'};
  async function act(a, el) {
    if (busy) return;
    const p = dash.params() || {};
    if (a === 'new') { draft = null; dash.setParams({sub: 'new', xedit: ''}); return; }
    if (a === 'goexp') { dash.setParams({page: 'experimenty', sub: 'detail', exp: el.dataset.xId}); return; }
    if (a === 'retest') { const e = S.ex.list.find((x) => x.id === el.dataset.xId); if (e) { retestDraft(e); dash.setParams({sub: 'new', xedit: ''}); } return; }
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
        const [account, platform] = d.acc.split('|'), base = d.base, met = metricOf(d.metric);
        let row = Object.assign(clean(base), {title: d.title.trim(), hyp: d.hyp.trim(), aLabel: d.aLabel.trim(), bLabel: d.bLabel.trim(), owner: d.owner.trim(), secondary: d.secondary.slice(0, 2),
          minN: d.minN === '' ? '' : Number(d.minN), due: d.due, utm: d.goal === 'signup' || d.goal === 'traffic' ? d.utm.trim() : '', a: uniq(d.a), b: uniq(d.b).filter((k) => !d.a.includes(k))});
        if (!d.locked) Object.assign(row, {account, platform, mt: d.mt, goal: d.goal, dist: d.dist, metric: d.metric, den: denOf(met, platform), src: met.src});
        if (!row.created) row.created = nowDay();
        const changed = d.id ? Object.keys(FIELD_CS).filter((k) => JSON.stringify(row[k]) !== JSON.stringify(base[k])).map((k) => FIELD_CS[k]) : [];
        row = logged(row, d.id ? (changed.length ? `upravil: ${changed.join(', ')}` : 'uložil beze změny') : 'založil test');
        const id = await write(d.id || null, row);
        draft = null;
        toast(d.id ? 'Experiment je uložený.' : 'Experiment je založený.');
        dash.setParams({sub: 'detail', exp: id, xedit: ''});
        return;
      }
      const e0 = S.ex.list.find((x) => x.id === p.exp);
      if (!e0) return;
      const e = clean(e0);
      if (a === 'close') {
        const ev = evalExp(e, S.all, S.dataDay), c = close || {}, msg = closeErr(c, ev, e.platform);
        if (msg) { err(msg); return; }
        const stats = {a: ev.A.med, b: ev.B.med, na: ev.A.vals.length, nb: ev.B.vals.length, ref: ev.ref.med, nref: ev.ref.n, d: ev.verdict.d};
        await write(e0.id, logged(Object.assign(e, {status: 'closed', result: c.result, reasonKey: c.reasonKey, reasonNote: String(c.note || '').trim(), next: c.next.trim(),
          reason: reasonText(e, ev), stats, coverage: ev.cov, closed: nowDay()}), `vydal verdikt ${RESULT[c.result]} (${REASON[c.reasonKey]})`));
        close = null;
        toast('Verdikt je uložený, test je uzamčený.');
      }
      if (a === 'extend') {
        const due = addDays(e.due && e.due > nowDay() ? e.due : nowDay(), EXTEND_DAYS);
        await write(e0.id, logged(Object.assign(e, {due}), `prodloužil sběr do ${dShort(due)}`));
        toast(`Sběr je prodloužený do ${dShort(due)}.`);
      }
      if (a === 'reopen') {
        await write(e0.id, logged(Object.assign(e, {status: 'open', result: '', reasonKey: '', reasonNote: '', reason: '', next: '', stats: null, coverage: null, closed: ''}), `znovu otevřel (předchozí výsledek ${RESULT[e.result] || '—'})`));
        toast('Experiment je znovu otevřený.');
      }
      if (a === 'delyes') { await remove(e0.id); delAsk = null; toast('Experiment je smazaný.'); dash.setParams({sub: 'list', exp: ''}); }
    } catch (x) {
      err('Uložit se nepodařilo. Upravovat mohou jen editoři dashboardu.');
      toast('Uložit se nepodařilo.');
    } finally { busy = false; }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', (ev) => {
      const t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
      const b = t.closest('[data-x-act]'); if (b) { act(b.dataset.xAct, b); return; }
      const x = t.closest('[data-xp]');
      if (x && draft) {
        const side = x.dataset.xp, other = side === 'a' ? 'b' : 'a', k = x.dataset.key;
        draft[other] = draft[other].filter((y) => y !== k);
        draft[side] = draft[side].includes(k) ? draft[side].filter((y) => y !== k) : draft[side].concat(k);
        renderPick();
      }
    });
    const onField = (ev) => {
      const t = ev.target; if (!t || !t.dataset) return;
      if (t.dataset.xL) { lib[t.dataset.xL] = t.value; if (t.dataset.xL !== 'q' || ev.type === 'input') renderLearn(); const f = $('rn-x-learn') && $('rn-x-learn').querySelector(`[data-x-l="${t.dataset.xL}"]`); if (f && t.dataset.xL === 'q') { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } return; }
      if (t.dataset.xC && close) { close[t.dataset.xC] = t.value; if (t.dataset.xC === 'result' && ev.type === 'change') { const e = S.ex.list.find((x) => x.id === close.id); if (e) { const ce = clean(e), cev = evalExp(ce, S.all, S.dataDay); close.next = nextTemplate(ce, cev, t.value, S.today); close.reasonKey = t.value === cev.verdict.res ? suggestReason(ce, cev) : ((REASONS.find(([, , mets, dir]) => mets.includes(ce.metric) && dir === t.value) || [''])[0]); } renderDetail(); } if (t.dataset.xC === 'reasonKey' && ev.type === 'change') renderDetail(); return; }
      if (t.dataset.xSec && draft) { const k = t.dataset.xSec; draft.secondary = t.checked ? uniq(draft.secondary.concat(k)).slice(0, 2) : draft.secondary.filter((y) => y !== k); renderForm(); return; }
      if (!t.dataset.xF || !draft) return;
      const f = t.dataset.xF;
      draft[f] = t.value;
      if (f === 'q') { draft.n = PICK_STEP; renderPick(); return; }
      if (ev.type !== 'change') return;
      if (f === 'acc') { Object.assign(draft, {mt: '', goal: '', metric: '', secondary: [], a: [], b: []}); renderForm(); }
      if (f === 'mt') { Object.assign(draft, {goal: '', metric: '', secondary: [], a: [], b: []}); renderForm(); }
      if (f === 'goal') { Object.assign(draft, {metric: '', secondary: []}); renderForm(); }
      if (f === 'dist') { Object.assign(draft, {a: [], b: []}); renderForm(); }
      if (f === 'metric') { draft.secondary = []; renderForm(); }
    };
    document.addEventListener('input', onField);
    document.addEventListener('change', onField);
  }

  globalThis.RNEXP = {renderExp, evalExp, coverage, allowedFor, metricOptions, secondaryOptions, draftErr, closeErr, reasonText, learnText, learnings, nextTemplate, strip, badgeFor,
    suggestReason, METRICS, ALLOWED, REASONS, EXCLUDED, GOALS, MIN_N, MIN_N_STORY, VERDICT_AGE, STORY_AGE, REF_MIN, COV_MIN, DIFF_MIN, LEARN_DAYS, EXTEND_DAYS};
  // Stránka Experimenty se mohla vykreslit dřív, než se tento soubor načetl
  rerender();
})();
