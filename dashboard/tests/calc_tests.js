// Regresní testy výpočtů. Běží ve stejném rozsahu jako skript stránky,
// takže vidí rowsOf/CALCS z náhrady runtime i funkce stránky (weekly12, kpiScoped…).

const post = (o) => Object.assign({id: 'p' + Math.random().toString(36).slice(2), radio: 'A', platform: 'Instagram', mediaType: 'photo', goal: 'discovery', format: 'soutez', published: '2026-10-30', paid: false, reach: 100, likes: 1, comments: 1, shares: 1, saves: 1, nonfollowerReach: 10}, o);

// Všechny výpočty nad ukázkovými daty proběhnou a nevrátí NaN ani nekonečno
test('všechny výpočty nad ukázkovými daty', () => {
  const ids = Object.keys(CALCS);
  ok(ids.length >= 15, 'registrováno výpočtů: ' + ids.length);
  ids.forEach((id) => {
    const v = rowsOf(id);
    ok(Array.isArray(v), id + ' nevrací pole');
    JSON.stringify(v, (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(id + '.' + k + ' = ' + x); return x; });
  });
});

// 1. Dosah a zhlédnutí se nesčítají
test('derived: dosah a zhlédnutí zůstávají oddělené', () => {
  setData({content: [post({platform: 'Instagram', reach: 100}), post({platform: 'TikTok', mediaType: 'reel', reach: null, views: 1000})]});
  const d = rowsOf('derived');
  eq(d[0].denKind, 'reach'); eq(d[1].denKind, 'views');
});
test('netweekly: dosah jen z příspěvků s dosahem, zhlédnutí zvlášť, ER podle dosahu', () => {
  setData({content: [post({platform: 'Instagram', reach: 100, likes: 10, comments: 0, shares: 0, saves: 0}), post({platform: 'TikTok', mediaType: 'reel', reach: null, views: 1000, likes: 50, comments: 0, shares: 0, saves: 0})], accounts: [], weekly: []});
  const w = rowsOf('netweekly'), last = w[w.length - 1];
  eq(last.reach, 100, 'reach'); eq(last.views, 1000, 'views');
  eq(last.engagementsReach, 10, 'interakce u příspěvků s dosahem');
  eq(last.engagementsViews, 50, 'interakce u příspěvků se zhlédnutími');
  const k = rowsOf('kpi');
  eq(k.find((r) => r.metric === 'er').value, 0.1, 'ER podle dosahu');
  eq(k.find((r) => r.metric === 'erViews').value, 0.05, 'ER podle zhlédnutí');
});
test('weekly12: součet napříč dosahem a zhlédnutími je N/A, ne smíchaný součet', () => {
  setData({content: [post({platform: 'Instagram', reach: 100}), post({platform: 'TikTok', mediaType: 'reel', reach: null, views: 1000})]});
  const all = wkOf(['A'], ['Instagram', 'TikTok']);
  eq(mOf(all[WEEKS - 1], 'reach'), null, 'smíchaný dosah');
  eq(mOf(all[WEEKS - 1], 'er'), null, 'smíchané ER');
  eq(mOf(wkOf(['A'], ['Instagram'])[WEEKS - 1], 'reach'), 100);
  eq(mOf(wkOf(['A'], ['TikTok'])[WEEKS - 1], 'reach'), 1000);
});

test('příspěvek bez dosahu i zhlédnutí (Facebook z archivu) se počítá jen do počtu a interakcí', () => {
  setData({content: [post({platform: 'Facebook', mediaType: 'text', reach: null, views: null, likes: 7, comments: 1, shares: null, saves: null}), post({platform: 'Facebook', reach: 50, likes: 5, comments: 0, shares: 0, saves: 0})], accounts: [], weekly: []});
  const d = rowsOf('derived');
  eq(d[0].den, null); eq(d[0].er, null);
  const c = wkOf(['A'], ['Facebook'])[WEEKS - 1];
  eq(c.posts, 2); eq(c.inter, 13); eq(mOf(c, 'reach'), 50);
  rowsOf('peers'); rowsOf('kpi');
});

test('sledující s jediným týdnem historie: hodnota ano, změna N/A', () => {
  setData({content: [post({})], accounts: [{radio: 'A', platform: 'Instagram', status: 'connected', followers: 1000}], weekly: [{radio: 'A', week: '2026-10-26', followers: 1000}]});
  const k = kpiScoped('followers');
  eq(k.value, 1000); eq(k.delta, null);
});

// 2. Chybějící hodnoty nejsou nula ani nekonečno
test('bench: chybějící čísla zůstávají null', () => {
  setData({accounts: [{radio: 'A', platform: 'Instagram', status: 'connected', followers: null, growth30: '', er: null, posts30: null}], competitors: [{brand: 'K', platform: 'Instagram', followers: 'x', growth30: null, er: null, postsWeek: null}]});
  rowsOf('bench').forEach((b) => { eq(b.followers, null); eq(b.growth30, null); eq(b.er, null); eq(b.postsWeek, null); });
});
test('derived: bez jediné interakce je ER N/A, s nulami je ER 0', () => {
  setData({content: [post({likes: null, comments: null, shares: null, saves: null}), post({likes: 0, comments: 0, shares: 0, saves: 0})]});
  const d = rowsOf('derived');
  eq(d[0].er, null); eq(d[1].er, 0);
});
test('boostmetrics: dělení nulou vrací null', () => {
  setData({boosts: [{id: 'b', spend: 10, paidReach: 0, engagements: 0, clicks: 0, organicReach: null}]});
  const b = rowsOf('boostmetrics')[0];
  eq(b.cpm, null); eq(b.cpe, null); eq(b.cpc, null); eq(b.organicReach, null);
});
test('goalprog: bez aktuálního stavu je postup i mezera N/A', () => {
  setData({goals: [{radio: 'A', start: 100, target: 200, startDate: '2026-10-01', deadline: '2026-12-31'}], weekly: [{radio: 'B', week: '2026-10-26', followers: 5}]});
  const g = rowsOf('goalprog')[0];
  eq(g.current, null); eq(g.progress, null); eq(g.gap, null);
});

// 3. Filtr typu média
test('weekly12: filtr typu média se uplatní před sečtením', () => {
  setData({content: [post({mediaType: 'photo', reach: 10}), post({mediaType: 'reel', reach: 90, durationS: 20})], accounts: [{radio: 'A', platform: 'Instagram', status: 'connected', followers: 1}]});
  const all = wkOf(['A'], ['Instagram'])[WEEKS - 1];
  eq(all.posts, 2); eq(mOf(all, 'reach'), 100);
  dash.setParams({mediaType: 'photo'});
  const ph = wkOf(['A'], ['Instagram'])[WEEKS - 1];
  eq(ph.posts, 1, 'příspěvky s filtrem'); eq(mOf(ph, 'reach'), 10, 'dosah s filtrem');
  // celosíťové shrnutí filtr záměrně ignoruje
  eq(kpiScoped('posts', true).value, 2, 'celá síť');
  eq(kpiScoped('posts').value, 1, 'filtr');
});

// 4. Srovnatelné příspěvky
test('peers: formát je součástí kohorty, při N < 3 bez verdiktu', () => {
  setData({content: [
    post({id: 's1', format: 'soutez', published: '2026-09-01', saves: 1}),
    post({id: 's2', format: 'soutez', published: '2026-09-02', saves: 2}),
    post({id: 's3', format: 'soutez', published: '2026-09-03', saves: 3}),
    post({id: 'z1', format: 'zpravy', published: '2026-09-10', saves: 4}),
  ].map((p) => Object.assign(p, {goal: 'attention'}))});
  const z = rowsOf('peers').find((p) => p.id === 'z1');
  eq(z.N, 0); eq(z.verdict, 'none');
});

// 5. Prázdná a neúplná data
test('netweekly s prázdnými vstupy nespadne', () => {
  setData({content: [], accounts: [], weekly: []});
  const w = rowsOf('netweekly');
  ok(Array.isArray(w));
  rowsOf('kpi');
});
test('signals s prázdnými vstupy nespadne', () => {
  setData({accounts: [], calendar: [], content: [], sentiment: [], response: [], schedule: [], sources: [], weekly: []});
  eq(rowsOf('signals'), []);
});
test('besttime s prázdnými vstupy nespadne', () => {
  setData({timing: []});
  eq(rowsOf('besttime'), []);
});
test('mentionrank: značka bez posledního týdne nespadne', () => {
  setData({mentions: [{brand: 'A', own: true, week: '2026-10-19', mentions: 5, negative: 1}, {brand: 'B', own: false, week: '2026-10-26', mentions: 8, negative: 2}]});
  const r = rowsOf('mentionrank');
  const a = r.find((x) => x.brand === 'A');
  eq(a.mentions, null); eq(a.change, null);
  eq(r.find((x) => x.brand === 'B').mentions, 8);
});
test('benchinsights a sov s prázdnými a nulovými vstupy', () => {
  setData({accounts: [], competitors: [], mentions: [{brand: 'A', week: '2026-10-26', mentions: 0}]});
  eq(rowsOf('benchinsights'), []);
  eq(rowsOf('sov')[0].share, null);
});
test('tagtrend: nulový předchozí týden dává N/A', () => {
  setData({hashtags: [{tag: '#a', uses: 5, prev: 0}]});
  eq(rowsOf('tagtrend')[0].growth, null);
});
test('pomocné funkce stránky s prázdnými daty', () => {
  setData({content: [], accounts: [], weekly: []});
  eq(lastDay(), '');
  eq(weekly12(), null);
  eq(kpiScoped('reach'), null);
});
