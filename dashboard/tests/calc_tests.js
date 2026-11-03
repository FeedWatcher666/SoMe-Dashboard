// Regresní testy výpočtů přehledu. Běží ve stejném rozsahu jako skript stránky,
// takže volají přímo jeho čisté funkce (prep, summarize, model, insights…).

let __n = 0;
const post = (o) => Object.assign({id: 'p' + (++__n), radio: 'A', account: 'A', platform: 'Instagram', mediaType: 'photo', published: '2026-11-01', publishedAt: '2026-11-01T10:00', reach: 100, likes: 5, comments: 1, shares: 0, saves: 0}, o);
const many = (n, o, f) => Array.from({length: n}, (_, i) => post(Object.assign({}, o, f ? f(i) : {})));
const P = (o) => Object.assign({period: '7', station: '', net: '', metric: 'inter', rank: 'best'}, o);

// 1. Základní pomocné funkce
test('median, addDays, dayDiff', () => {
  eq(median([3, 1, 2]), 2); eq(median([4, 1, 2, 3]), 2.5); eq(median([]), null); eq(median([null, 5]), 5);
  eq(addDays('2026-11-01', 7), '2026-11-08'); eq(addDays('2026-03-01', -1), '2026-02-28');
  eq(dayDiff('2026-11-03', '2026-11-01'), 2);
});
test('formáty: chybějící hodnota je pomlčka, ne nula', () => {
  eq(fmtN(null), '—'); eq(fmtPct(null), '—'); eq(fmtRel(null), '—'); eq(fmtX(null), '—');
  eq(rel(10, 0), null); eq(rel(null, 5), null); eq(rel(15, 10), 0.5);
});

// 2. Interakce a jmenovatele
test('prep: interakce jsou součet známých složek, bez složek null', () => {
  eq(prep(post({likes: 7, comments: 2, shares: null, saves: 1})).inter, 10);
  eq(prep(post({likes: null, comments: null, shares: null, saves: null})).inter, null);
  const r = prep(post({publishedAt: '2026-11-02T07:12', published: '2026-11-02'}));
  eq(r.hour, 7); eq(r.dow, 0); eq(r.time, '07:12');  // 2. 11. 2026 je pondělí
});
test('summarize: dosah a zhlédnutí se nesčítají, Facebook bez jmenovatele jen do počtu a interakcí', () => {
  const rs = [post({reach: 100, likes: 10, comments: 0}), post({platform: 'YouTube', reach: null, views: 1000, likes: 50, comments: 0}),
    post({platform: 'Facebook', reach: null, views: null, likes: 7, comments: 1})].map(prep);
  const s = summarize(rs);
  eq(s.posts, 3); eq(s.inter, 68); eq(s.views, 1000);
  eq(s.erReach, 0.1, 'ER podle dosahu'); eq(s.erViews, 0.05, 'ER podle zhlédnutí');
  eq(summarize([]).med, null); eq(summarize([]).erReach, null);
});

// 3. Období a srovnání
test('model: období 7 dní proti 7 dnům předtím', () => {
  const c = many(4, {published: '2026-11-01'}).concat(many(2, {published: '2026-10-25'}), many(1, {published: '2026-10-10'}));
  const m = model(c, [], P());
  eq(m.dataDay, '2026-11-01'); eq(m.from, '2026-10-26');
  eq(m.kpi.posts.v, 4); eq(m.kpi.posts.d, 1, '4 proti 2 = +100 %');
  eq(m.hasPrev, true);
});
test('model: bez dat pro předchozí období je změna N/A', () => {
  const m = model(many(3, {published: '2026-11-01'}), [], P());
  eq(m.hasPrev, false); eq(m.kpi.posts.d, null); eq(m.kpi.inter.d, null);
});
test('model: filtr stanice a sítě, neznámá hodnota filtru se ignoruje', () => {
  const c = many(3, {radio: 'A'}).concat(many(2, {radio: 'B', account: 'B', platform: 'Facebook', reach: null}));
  eq(model(c, [], P({station: 'B'})).kpi.posts.v, 2);
  eq(model(c, [], P({net: 'Instagram'})).kpi.posts.v, 3);
  eq(model(c, [], P({station: 'Neexistuje'})).kpi.posts.v, 5);
  eq(model(c, [], P({station: 'B'})).stations, ['A', 'B'], 'seznam stanic se filtrem nemění');
});
test('model: sledující jen ze známých hodnot, bez hodnot null', () => {
  const acc = [{radio: 'A', platform: 'Instagram', followers: 1000}, {radio: 'A', platform: 'Facebook', followers: null}];
  const m = model(many(2, {}), acc, P());
  eq(m.kpi.followers.v, 1000); eq(m.kpi.followers.nets, ['Instagram']);
  eq(model(many(2, {}), [], P()).kpi.followers.v, null);
});
test('model: prázdná data vrací null a render nespadne', () => {
  eq(model([], [], P()), null);
  setData({content: []}); render();
});

// 4. Tabulka stanic a sítí
test('pairTable: řazení podle interakcí, ER podle sítě, Facebook bez ER', () => {
  const cur = many(2, {likes: 10}).concat(many(3, {radio: 'B', platform: 'Facebook', reach: null, likes: 1}), many(1, {platform: 'YouTube', reach: null, views: 200, likes: 20})).map(prep);
  const t = pairTable(cur, [], [{radio: 'A', platform: 'Instagram', followers: 50}]);
  eq(t.map((x) => x.platform), ['Instagram', 'YouTube', 'Facebook']);
  eq(t[0].er, 0.11); eq(t[0].erBasis, 'dosah'); eq(t[0].followers, 50);
  eq(t[1].er, 0.105); eq(t[1].erBasis, 'zhlédnutí');
  eq(t[2].er, null); eq(t[2].erDelta, null);
});

// 5. Výkon proti obvyklému
test('baselines: aspoň 10 příspěvků účtu na síti, jinak bez měřítka', () => {
  const rs = many(10, {likes: 4, comments: 0}).concat(many(9, {account: 'X', likes: 4, comments: 0})).map(prep);
  const b = baselines(rs);
  eq(b.get('A|Instagram'), 4); eq(b.has('X|Instagram'), false);
});
test('rankPosts: nejlepší i nejslabší, mladší než 2 dny se nehodnotí', () => {
  const c = many(10, {published: '2026-10-20', likes: 10, comments: 0}, (i) => ({likes: 10 + i}))
    .concat([post({published: '2026-11-03', likes: 999, comments: 0, title: 'čerstvý'})]).map(prep);
  const base = baselines(c);
  const best = rankPosts(c, base, '2026-11-03', 'best'), worst = rankPosts(c, base, '2026-11-03', 'worst');
  ok(best.every((x) => x.r.title !== 'čerstvý'), 'čerstvý příspěvek v žebříčku');
  eq(best[0].r.inter, 19); eq(worst[0].r.inter, 10);
  ok(best[0].idx > 1 && worst[0].idx < 1);
  eq(best.length, 10);
});
test('heatGrid: málo příspěvků nebo dní je prázdná buňka, jedna mimořádná noc nepřebije ostatní', () => {
  const mon = ['2026-10-19', '2026-10-26', '2026-11-02'];
  const c = many(12, {likes: 10, comments: 0}, (i) => ({published: mon[i % 3], publishedAt: mon[i % 3] + 'T07:00'}))
    .concat(many(4, {published: '2026-11-03', publishedAt: '2026-11-03T20:00'}))
    .concat(many(8, {published: '2026-10-30', publishedAt: '2026-10-30T22:00', likes: 500}))
    .concat(many(2, {published: '2026-10-23', publishedAt: '2026-10-23T22:00'}), many(2, {published: '2026-10-16', publishedAt: '2026-10-16T22:00'})).map(prep);
  const h = heatGrid(c, baselines(c));
  eq(h[0][2].n, 12); eq(h[0][2].days, 3); ok(h[0][2].med != null);
  eq(h[1][6].n, 4); eq(h[1][6].med, null, 'málo příspěvků');
  eq(h[4][7].days, 3); ok(h[4][7].med < 2, 'mimořádná noc přebila buňku: ' + h[4][7].med);
});
test('typeTable: typy podle mediánu, podíl na objemu sítě', () => {
  const cur = many(3, {mediaType: 'reel', likes: 50}).concat(many(1, {mediaType: 'photo', likes: 5})).map(prep);
  const t = typeTable(cur, ['Instagram', 'YouTube']);
  eq(t.length, 1); eq(t[0].types[0].mt, 'reel'); eq(t[0].types[0].share, 0.75);
});

// 6. Týdenní vývoj
test('weeklySeries: 16 týdnů, poslední končí dnem dat, prázdný týden má null interakce', () => {
  const rs = [post({published: '2026-11-01'}), post({published: '2026-10-20'})].map(prep);
  const w = weeklySeries(rs, '2026-11-01', ['Instagram']);
  eq(w[0].points.length, WEEKS); eq(w[0].points[WEEKS - 1].to, '2026-11-01'); eq(w[0].points[WEEKS - 1].from, '2026-10-26');
  eq(w[0].points[WEEKS - 1].posts, 1); eq(w[0].points[WEEKS - 2].posts, 1); eq(w[0].points[0].inter, null);
});

// 7. Postřehy
test('insights: zlepšení a zhoršení stanic, nejlepší příspěvek', () => {
  const up = many(6, {radio: 'A', account: 'A', likes: 100, comments: 0, published: '2026-11-01'}).concat(many(6, {radio: 'A', account: 'A', likes: 10, comments: 0, published: '2026-10-24'}));
  const down = many(6, {radio: 'B', account: 'B', likes: 10, comments: 0, published: '2026-11-01'}).concat(many(6, {radio: 'B', account: 'B', likes: 100, comments: 0, published: '2026-10-24'}));
  const m = model(up.concat(down, [post({radio: "C", account: "C", published: "2026-10-15"})]), [], P());  // C jen kvůli pokrytí předchozího období
  const html = m.insights.items.map((x) => x.html).join('\n');
  ok(/polepšil <b>Instagram · A/.test(html), "UP " + html);
  ok(/ztratil <b>Instagram · B/.test(html), "DOWN " + html);
  ok(m.insights.items.length <= 5);
  ok(/220 interakcí|1 320|interakcí/.test(m.insights.headline));
});
test('insights: málo dat nedává žádné postřehy, jen větu', () => {
  const m = model(many(2, {}), [], P());
  eq(m.insights.items.filter((x) => x.tone === 'up' || x.tone === 'down').length, 0);
  ok(m.insights.headline.indexOf('2 příspěvků') > 0);
});

// 8. Účty, upozornění a výpis příspěvků
test('cadence: ztichlý účet podle obvyklé mezery, nejméně 3 dny', () => {
  const daily = ['2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23'].map((d) => prep(post({published: d})));
  const c = cadence(daily, '2026-11-01');
  eq(c.gap, 1); eq(c.silentDays, 9); eq(c.silent, true);
  eq(cadence(daily, '2026-10-24').silent, false, '1 den ticha není ztichnutí');
  const weekly = ['2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25'].map((d) => prep(post({published: d})));
  eq(cadence(weekly, '2026-11-01').silent, false, 'týdenní rytmus, týden ticha je normální');
  eq(cadence([], '2026-11-01').silentDays, null);
});
test('accountTable: řádek na účet a síť, řazení podle zvoleného sloupce', () => {
  const rs = many(3, {account: 'A1', likes: 50}).concat(many(5, {account: 'A2', likes: 1}), many(2, {account: 'A1', platform: 'Facebook', reach: null, likes: 1})).map(prep);
  const byInter = accountTable(rs, rs, [], baselines(rs), '2026-11-01', 'inter');
  eq(byInter.length, 3); eq(byInter[0].account, 'A1'); eq(byInter[0].platform, 'Instagram');
  eq(accountTable(rs, rs, [], baselines(rs), '2026-11-01', 'posts')[0].account, 'A2');
  eq(byInter[0].dmed, null, 'bez předchozího období není změna');
});
test('alerts: rozjetý čerstvý příspěvek, pokles frekvence a výkonu', () => {
  const old = many(12, {account: 'A', likes: 10, comments: 0}, (i) => ({published: addDays('2026-10-10', i)}));
  const rows = old.concat([post({account: 'A', published: '2026-11-01', likes: 60, comments: 0, title: 'hit'})]).map(prep);
  const accts = [{account: 'B', platform: 'Instagram', radio: 'A', posts: 2, postsPrev: 10, med: 10, medPrev: 10, silent: false},
    {account: 'C', platform: 'Instagram', radio: 'A', posts: 6, postsPrev: 6, med: 5, medPrev: 10, silent: false},
    {account: 'D', platform: 'Instagram', radio: 'A', posts: 0, postsPrev: 9, silent: true, silentDays: 12}];
  const a = alerts(accts, rows, baselines(rows), '2026-11-02', true);
  eq(a.rising.map((x) => x.r.title), ['hit']);
  eq(a.fewer.map((x) => x.account), ['B'], 'ztichlý účet není zároveň „méně příspěvků“');
  eq(a.weaker.map((x) => x.account), ['C']);
  eq(a.silent.map((x) => x.account), ['D']);
  eq(alerts(accts, rows, baselines(rows), '2026-11-02', false).fewer, []);
});
test('feedPosts: nejnovější podle času, hledání, čerstvé jen mimo nejlepší', () => {
  const rs = many(10, {likes: 10, comments: 0, published: '2026-10-20'}, (i) => ({publishedAt: '2026-10-20T' + String(10 + i) + ':00', title: 'běžný ' + i}))
    .concat([post({published: '2026-11-01', publishedAt: '2026-11-01T08:00', likes: 500, comments: 0, title: 'Soutěž o lístky'})]).map(prep);
  const base = baselines(rs);
  eq(feedPosts(rs, base, '2026-11-01', 'new', '')[0].r.title, 'Soutěž o lístky');
  eq(feedPosts(rs, base, '2026-11-01', 'new', '')[1].r.time, '19:00');
  ok(feedPosts(rs, base, '2026-11-01', 'new', '')[0].fresh);
  ok(feedPosts(rs, base, '2026-11-01', 'best', '').every((x) => !x.fresh), 'čerstvý mezi nejlepšími');
  eq(feedPosts(rs, base, '2026-11-01', 'inter', '')[0].r.title, 'Soutěž o lístky');
  eq(feedPosts(rs, base, '2026-11-01', 'new', 'SOUTĚŽ').length, 1);
});
test('model: filtr účtu, neznámý účet se ignoruje, sledující za účet nejsou', () => {
  const c = many(3, {account: 'A1'}).concat(many(2, {account: 'A2'}));
  const acc = [{radio: 'A', platform: 'Instagram', followers: 100}];
  const m = model(c, acc, P({account: 'A2'}));
  eq(m.account, 'A2'); eq(m.kpi.posts.v, 2); eq(m.kpi.followers.v, null);
  eq(m.accts.length, 2, 'tabulka účtů ukazuje i sousední účty');
  eq(model(c, acc, P({account: 'Nikdo'})).kpi.posts.v, 5);
});

test('netPerf: podíl příspěvků nad obvyklým, čerstvé se nehodnotí', () => {
  const rs = many(10, {likes: 10, comments: 0, published: '2026-10-20'}, (i) => ({likes: i < 6 ? 10 : 2}))
    .concat([post({published: '2026-11-01', likes: 100, comments: 0})]).map(prep);
  const n = netPerf(rs, baselines(rs), '2026-11-01', ['Instagram', 'YouTube']);
  eq(n.length, 1); eq(n[0].posts, 11); eq(n[0].n, 10); eq(n[0].hit, 0.6);
});
test('shareBy: podíly, víc než 5 skupin jde do Ostatní', () => {
  const rs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((k, i) => prep(post({radio: k, likes: 10 * (7 - i), comments: 0})));
  const sh = shareBy(rs, (r) => r.radio, 'inter');
  eq(sh.length, 6); eq(sh[0].key, 'a'); ok(sh[5].other); eq(sh[5].key, 'Ostatní (2)');
  eq(Math.round(sum(sh.map((x) => x.share)) * 1000) / 1000, 1);
  eq(shareBy([], (r) => r.radio, 'inter'), []);
});
test('model: dlaždice nad obvyklým a aktivní účty', () => {
  const c = many(12, {account: 'A1', published: '2026-10-20', likes: 10}).concat(many(3, {account: 'A1', published: '2026-11-01'}), many(2, {account: 'A2', published: '2026-10-01'}));
  const m = model(c, [], P());
  eq(m.kpi.active.v, 1); eq(m.kpi.active.of, 2);
  eq(m.kpi.hit.v, null, 'v posledních 7 dnech jen čerstvé příspěvky');
  eq(m.top.length, 0);
});

// 9. Celá stránka nad ukázkovými daty
test('render nad ukázkovými daty nespadne a model nemá NaN', () => {
  render();
  ['7', '28', '56'].forEach((period) => ['new', 'best', 'worst', 'inter'].forEach((rank) => {
    const m = model(rowsOf('content'), rowsOf('accounts'), P({period, rank}));
    ok(m, 'model ' + period);
    JSON.stringify(m, (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(period + '.' + k + ' = ' + x); return x; });
  }));
  dash.setParams({station: 'Neexistuje', metric: 'views'}); render();
  dash.setParams({station: '', view: 'accounts', asort: 'silent', q: 'a', feedN: '60'}); render();
});
