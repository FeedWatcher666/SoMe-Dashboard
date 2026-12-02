// Regresní testy výpočtů přehledu. Běží ve stejném rozsahu jako skript stránky,
// takže volají přímo jeho čisté funkce (prep, summarize, model, insights…).

let __n = 0;
const post = (o) => Object.assign({id: 'p' + (++__n), radio: 'A', account: 'A', platform: 'Instagram', mediaType: 'photo', paid: false, published: '2026-11-01', publishedAt: '2026-11-01T10:00', reach: 100, likes: 5, comments: 1, shares: 0, saves: 0}, o);
const many = (n, o, f) => Array.from({length: n}, (_, i) => post(Object.assign({}, o, f ? f(i) : {})));
const P = (o) => Object.assign({period: '7', station: '', net: '', metric: 'inter'}, o);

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
test('distribuce: z měřítka vypadne jen prokazatelně placený obsah, neznámá se hodnotí', () => {
  eq(prep(post({paid: null})).paid, null); eq(prep(post({paid: undefined})).paid, null);
  eq(prep(post({paid: 'false'})).paid, false); eq(prep(post({paid: 'true'})).paid, true);
  const organic = many(10, {likes: 10, comments: 0, published: '2026-10-20'});
  const paid = post({paid: true, likes: 10000, comments: 0}), unknown = post({paid: null, likes: 20000, comments: 0, published: '2026-10-28', publishedAt: '2026-10-28T10:00'});
  const m = model(organic.concat([paid, unknown]), [], P());
  eq(m.kpi.posts.v, 2); eq(m.kpi.inter.v, 30000, 'inventář je přiznaně smíšený');
  eq(m.counts.paid, 1); eq(m.counts.distributionUnknown, 1); eq(m.counts.organic, 0);
  eq(m.base.get('A|Instagram'), 10); eq(indexOf(prep(paid), m.base), null);
  eq(indexOf(prep(unknown), m.base), 2000); eq(m.counts.evaluated, 1);
  eq(baselines(many(12, {paid: null}).map(prep)).size, 1); eq(baselines(many(12, {paid: true}).map(prep)).size, 0);
});
test('ER používá známý jmenovatel Facebooku; různé jmenovatele se nesrovnávají', () => {
  const cur = [post({platform: 'Facebook', reach: 100, views: null, likes: 10, comments: 0})].map(prep);
  const prev = [post({platform: 'Facebook', reach: null, views: 200, likes: 10, comments: 0})].map(prep);
  const pair = pairTable(cur, prev, [])[0]; eq(pair.er, 0.1); eq(pair.erBasis, 'dosah'); eq(pair.erDelta, null);
  eq(accountTable(cur, cur, prev, new Map(), '2026-11-03', 'inter')[0].er, 0.1);
  eq(netTable(cur, prev, ['Facebook'], [], true)[0].er, 0.1);
});
test('detail: placený obsah nemá výkon ani měřítko, neznámá distribuce se hodnotí', () => {
  eq(postState(null, false, null)[1], 'Bez měřítka'); eq(postState(2, false, null)[1], 'Nad obvyklým');
  eq(postState(null, false, true)[1], 'Placený obsah');
  const rs = many(10, {likes: 10, comments: 0}).concat(post({paid: true, url: 'https://example.test/paid', likes: 10000, comments: 0})).map(prep);
  const d = postDetail(rs, baselines(rs), '2026-11-03', 'https://example.test/paid');
  eq(d.idx, null); eq(d.base, null); eq(d.peers, 1); eq(d.usual.inter, 10000);
  const un = many(10, {likes: 10, comments: 0, paid: null}).concat(post({paid: null, url: 'https://example.test/un', likes: 30, comments: 0})).map(prep);
  const u = postDetail(un, baselines(un), '2026-11-03', 'https://example.test/un');
  eq(u.idx, 3); eq(u.base, 10); eq(u.peers, 11);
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
test('neúplný poslední den: den exportu s málo příspěvky se do období nepočítá', () => {
  let c = [];
  for (let i = 1; i <= 14; i++) { const d = addDays('2026-11-03', -i); c = c.concat(many(10, {published: d, publishedAt: d + 'T10:00'})); }
  const part = c.concat(many(2, {published: '2026-11-03', publishedAt: '2026-11-03T06:50'}));
  const m = model(part, [], P());
  eq(m.dataDay, '2026-11-03'); eq(m.endDay, '2026-11-02'); eq(m.part.n, 2); eq(m.part.time, '06:50');
  eq(m.from, '2026-10-27'); eq(m.to, '2026-11-02'); eq(m.kpi.posts.v, 70); eq(m.kpi.posts.d, 0, '7 celých dní proti 7 celým dnům');
  eq(m.trend[0].points[WEEKS - 1].to, '2026-11-02'); eq(m.lag, 1, 'stáří se dál měří od dne dat');
  eq(m.periods.find((o) => o.key === 'm2026-11').label, 'Listopad 2026 (zatím 2 dny)', 'rozběhnutý měsíc počítá jen celé dny');
  const full = model(part.concat(many(4, {published: '2026-11-03', publishedAt: '2026-11-03T20:00'})), [], P());
  eq(full.part, null, '6 příspěvků proti obvyklým 10 už je celý den'); eq(full.endDay, '2026-11-03'); eq(full.kpi.posts.v, 66);
  eq(model(many(3, {}), [], P()).part, null, 'bez předchozích dní se nic neodhaduje');
});
test('model: období 7 dní proti 7 dnům předtím', () => {
  const c = many(4, {published: '2026-11-01'}).concat(many(2, {published: '2026-10-25'}), many(1, {published: '2026-10-10'}));
  const m = model(c, [], P());
  eq(m.dataDay, '2026-11-01'); eq(m.from, '2026-10-26');
  eq(m.kpi.posts.v, 4); eq(m.kpi.posts.d, 1, '4 proti 2 = +100 %');
  eq(m.hasPrev, true);
});
test('změny jen ze zralých dnů: poslední 2 dny se vynechají v obou obdobích', () => {
  const at = (d, likes, n) => many(n, {published: d, publishedAt: d + 'T10:00', likes, comments: 0, shares: null, saves: null});
  const c = at('2026-11-05', 10, 3).concat(at('2026-11-10', 1, 2), at('2026-10-30', 10, 3), at('2026-11-03', 10, 2), at('2026-10-20', 10, 1));
  const m = model(c, [], P());
  eq(m.lag, 2); eq(m.kpi.inter.v, 32, 'hodnota je za celé období');
  eq(m.kpi.inter.d, 0, '30 proti 30 bez posledních dvou dnů');
  eq(m.kpi.posts.d, 0, 'počet příspěvků se srovnává celý');
  eq(m.group[0].dInter, 0); eq(m.an.nets.find((n) => n.platform === 'Instagram').dInter, 0);
  eq(model(c, [], P({period: 'm2026-10'})).lag, 0, 'uzavřený měsíc je celý zralý');
});
test('malý vzorek: změna z méně než 30 příspěvků a podíl z méně než 100 hodnocených jsou orientační', () => {
  const at = (d, n) => many(n, {published: d, publishedAt: d + 'T10:00'});
  const few = at('2026-11-05', 5).concat(at('2026-10-30', 5), at('2026-11-10', 1), at('2026-10-20', 1));
  const s1 = model(few, [], P()).small;
  eq(s1.d, true); eq(s1.hit, true);
  const lots = at('2026-11-05', 120).concat(at('2026-10-30', 120), at('2026-11-10', 1), at('2026-10-20', 1));
  const s2 = model(lots, [], P()).small;
  eq(s2.d, false); eq(s2.hit, false); eq(s2.n, 120);
  const oneDay = at('2026-11-01', 60).concat(at('2026-11-03', 1), at('2026-10-01', 60), at('2026-09-20', 1));
  eq(model(oneDay, [], P({period: 'm2026-11'})).small.d, true, 'jeden zralý den je orientační i s dost příspěvky');
  eq(kpiTile('X', '1', 0.5, fmtRel, 'průměr', true).includes('rn-up'), false, 'orientační změna je bez barvy');
  eq(kpiTile('X', '1', 0.5, fmtRel, 'průměr', true).includes('orientačně'), true);
  eq(kpiTile('X', '1', 0.5, fmtRel, 'průměr').includes('rn-up'), true);
});
test('unikátní dosah: jen jeden účet a přesně zadané období, nic se nesčítá', () => {
  const c = many(4, {published: '2026-11-01', reach: 300}).concat(many(2, {radio: 'B', account: 'B', published: '2026-11-01'}));
  eq(model(c, [], P()).uniq, null, 'bez zadaného dosahu dlaždice není');
  eq(model(c, [], P()).hasUniq, false);
  const acc = [{radio: 'A', platform: 'Instagram', uniqueReach: [{account: 'A', from: '2026-10-26', to: '2026-11-01', value: 600, source: 'Meta Business Suite'}, {account: 'A', from: '2026-10-01', to: '2026-10-31', value: 2000}]},
    {radio: 'B', platform: 'Instagram', uniqueReach: JSON.stringify([{account: 'B', from: '2026-10-26', to: '2026-11-01', value: 400}])}];
  const g = model(c, acc, P());
  eq(g.uniq.why, 'group', 'celá skupina: nesčítá se');
  eq(g.accts.find((t) => t.account === 'A').uniq.v, 600, 'tabulka účtů má číslo za stejné období');
  eq(g.accts.find((t) => t.account === 'B').uniq.v, 400, 'buňka zapsaná jako JSON text se přečte');
  const a = model(c, acc, P({account: 'A', net: 'Instagram'}));
  eq(a.uniq.v, 600); eq(a.uniq.postReach, 1200); eq(a.uniq.freq, 2, 'dosah příspěvků 1 200 ÷ unikátní 600 = 2×');
  const other = model(c, acc, P({account: 'A', net: 'Instagram', period: '28'}));
  eq(other.uniq.why, 'missing', 'jiné období se nedopočítává'); eq(other.uniq.known[0], ['2026-10-26', '2026-11-01']);
  eq(other.accts.find((t) => t.account === 'A').uniq, null);
  eq(uniqueReachOf(acc, 'A', 'Instagram', 'A', '2026-10-01', '2026-10-31').v, 2000);
  eq(uniqueReachOf([{radio: 'A', platform: 'Instagram', uniqueReach: [{account: 'A', from: '2026-10-01', to: '2026-10-31', value: null}]}], 'A', 'Instagram', 'A', '2026-10-01', '2026-10-31'), null, 'prázdná hodnota není nula');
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
test('pairTable: změna mediánu z malého vzorku je označená, pod 3 příspěvky v období chybí', () => {
  const cur = many(5, {likes: 20, comments: 0}).map(prep), prev = many(5, {likes: 10, comments: 0, published: '2026-10-25'}).map(prep);
  const t = pairTable(cur, prev, [])[0]; eq(t.dMed, 1); eq(t.small, true);
  eq(pairTable(cur.slice(0, 2), prev, [])[0].dMed, null);
  eq(pairTable(many(MIN_CMP, {likes: 20, comments: 0}).map(prep), many(MIN_CMP, {likes: 10, comments: 0}).map(prep), [])[0].small, false);
});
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
test('cíle: neznámý kód je null, měřítko zvlášť pro každý cíl a pro příspěvky bez cíle', () => {
  eq(prep(post({goal: 'community'})).goal, 'community'); eq(prep(post({goal: 'propagace'})).goal, null); eq(prep(post({})).goal, null);
  const rs = many(10, {likes: 4, comments: 0}).concat(many(10, {goal: 'community', likes: 20, comments: 0}), many(9, {goal: 'discovery', likes: 50, comments: 0})).map(prep);
  const b = baselines(rs);
  eq(b.get('A|Instagram'), 4, 'bez cíle zůstává klíč účet a síť'); eq(b.get('A|Instagram|community'), 20); eq(b.has('A|Instagram|discovery'), false, 'málo příspěvků cíle');
  eq(indexOf(prep(post({goal: 'community', likes: 40, comments: 0})), b), 2); eq(indexOf(prep(post({likes: 40, comments: 0})), b), 10);
  eq(indexOf(prep(post({goal: 'discovery', likes: 40, comments: 0})), b), null, 'bez měřítka cíle se nesrovnává s jiným cílem');
});
test('cíle: filtr zúží čísla, nabídka jen z cílů v datech, neznámý filtr se ignoruje', () => {
  const rows = many(4, {published: '2026-10-30'}).concat(many(3, {goal: 'community', published: '2026-10-30'}), many(2, {goal: 'loyalty', published: '2026-10-29', radio: 'B', account: 'B'}));
  const all = model(rows, [], P());
  eq(all.goals.map((x) => `${x.k}:${x.n}`).join(','), 'community:3,loyalty:2'); eq(all.goalLess, 4); eq(all.goal, ''); eq(all.kpi.posts.v, 9);
  const c = model(rows, [], P({goal: 'community'}));
  eq(c.goal, 'community'); eq(c.kpi.posts.v, 3); eq(c.stations.join(','), 'A,B', 'stanice zůstávají z celých dat'); eq(c.dataDay, all.dataDay);
  eq(model(rows, [], P({goal: 'xyz'})).kpi.posts.v, 9);
  eq(model(many(3, {}), [], P()).goals.length, 0);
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
  const up = many(MIN_CMP, {radio: 'A', account: 'A', likes: 100, comments: 0, published: '2026-11-01'}).concat(many(MIN_CMP, {radio: 'A', account: 'A', likes: 10, comments: 0, published: '2026-10-24'}));
  const down = many(MIN_CMP, {radio: 'B', account: 'B', likes: 10, comments: 0, published: '2026-11-01'}).concat(many(MIN_CMP, {radio: 'B', account: 'B', likes: 100, comments: 0, published: '2026-10-24'}));
  const m = model(up.concat(down, [post({radio: "C", account: "C", published: "2026-10-15"})]), [], P());  // C jen kvůli pokrytí předchozího období
  const html = m.insights.items.map((x) => x.html).join('\n');
  ok(/polepšil <b>Instagram · A/.test(html), "UP " + html);
  ok(/ztratil <b>Instagram · B/.test(html), "DOWN " + html);
  ok(m.insights.items.length <= 5);
  ok(/220 interakcí|1 320|interakcí/.test(m.insights.headline));
});
test('insights: posun dvojice stanice × síť z malého vzorku se do postřehů nedostane', () => {
  const up = many(6, {radio: 'A', account: 'A', likes: 100, comments: 0, published: '2026-11-01'}).concat(many(6, {radio: 'A', account: 'A', likes: 10, comments: 0, published: '2026-10-24'}));
  const m = model(up.concat([post({radio: 'C', account: 'C', published: '2026-10-15'})]), [], P());
  const html = m.insights.items.map((x) => x.html).join('\n');
  ok(!/polepšil|ztratil/.test(html), html);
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

// 9. Kontrolované období, celá skupina a jednotlivé stanice
test('periodRange: celý měsíc proti předchozímu, rozběhnutý proti stejným dnům, neznámé období = 7 dní', () => {
  const o = periodRange('m2026-10', '2026-11-03');
  eq(o.kind, 'month'); eq(o.days, 31); eq(o.from, '2026-09-30'); eq(o.to, '2026-10-31'); eq(o.prevFrom, '2026-08-31'); eq(o.prevTo, '2026-09-30');
  eq(o.label, 'říjen 2026'); eq(o.partial, false);
  const n = periodRange('m2026-11', '2026-11-03');
  eq(n.days, 3); eq(n.to, '2026-11-03'); eq(n.prevFrom, '2026-09-30'); eq(n.prevTo, '2026-10-03'); eq(n.label, 'listopad 2026 (zatím 3 dny)');
  eq(periodRange('m2026-03', '2026-03-31').prevTo, '2026-02-28', 'kratší předchozí měsíc');
  eq(periodRange('m2027-01', '2026-11-03').kind, 'days', 'budoucí měsíc nejde');
  eq(periodRange('x', '2026-11-03').days, 7); eq(periodRange(28, '2026-11-03').from, '2026-10-06');
});
test('periodRange: rozsah z kalendáře proti stejně dlouhému úseku předtím, konec nejde za den dat, špatný rozsah = 7 dní', () => {
  const r = periodRange('r2026-10-05_2026-10-19', '2026-11-03');
  eq(r.kind, 'range'); eq(r.days, 15); eq(r.from, '2026-10-04'); eq(r.to, '2026-10-19');
  eq(r.prevTo, '2026-10-04'); eq(r.prevFrom, '2026-09-19'); eq(r.span, 'za 15 dní'); eq(r.vs, 'proti 15 dnům předtím');
  const one = periodRange('r2026-10-05_2026-10-05', '2026-11-03');
  eq(one.days, 1); eq(one.span, 'za 1 den'); eq(one.vs, 'proti 1 dni předtím');
  const late = periodRange('r2026-10-20_2026-12-31', '2026-11-03');
  eq(late.to, '2026-11-03'); eq(late.key, 'r2026-10-20_2026-11-03');
  eq(periodRange('r2026-10-19_2026-10-05', '2026-11-03').days, 7, 'konec před začátkem');
  eq(periodRange('r2026-12-01_2026-12-05', '2026-11-03').days, 7, 'začátek až po datech');
});
test('subOf: platná podstránka, jinak první stránka pohledu; detail a report jen když jsou otevřené', () => {
  eq(subOf('prehled', 'alerts'), 'alerts'); eq(subOf('prehled', ''), 'kpi'); eq(subOf('analytika', 'alerts'), 'kpi', 'stránka jiného pohledu');
  eq(subOf('obsah', 'detail', true), 'detail'); eq(subOf('obsah', 'detail', false), 'list');
  eq(subOf('reporty', 'doc', false, true), 'doc'); eq(subOf('reporty', 'doc', false, false), 'tpl');
  eq(subOf('listening', 'about'), 'about');
});
test('subTable: podstanice s typem a sítěmi, hlavní první; stationTable po účtech', () => {
  const rows = [{radio: 'Hitrádio', account: 'Hitrádio Zlín', platform: 'Facebook'}, {radio: 'Hitrádio', account: 'Hitrádio', platform: 'YouTube'}, {radio: 'Hitrádio', account: 'Hitrádio Devadesátka', platform: 'Instagram'}, {radio: 'Hitrádio', account: 'Hitrádio Zlín', platform: 'Instagram'}];
  const t = subTable(rows, ['Hitrádio'], ['Facebook', 'Instagram', 'YouTube']).Hitrádio;
  eq(t.map((x) => x.name).join(), 'Hitrádio,Hitrádio Zlín,Hitrádio Devadesátka');
  eq(t.map((x) => x.kind).join(), 'Hlavní,Regionální,DAB+'); eq(t[1].nets.join(), 'Facebook,Instagram');
  eq(prep({radio: 'Fajn rádio', account: 'Fajn radio', platform: 'YouTube', published: '2026-10-01'}).account, 'Fajn Radio', 'název kanálu');
});
test('nálada: skóre až od 20 komentářů, bez dat prázdno, reakce zvlášť', () => {
  eq(moodOf([]).n, 0); eq(moodOf([]).score, null);
  eq(moodOf([{cPos: 3, cNeu: 1, cNeg: 1}]).score, null, 'pod 20 jen počty');
  eq(moodOf([{cPos: 15, cNeu: 5, cNeg: 5}]).score, 0.4);
  const rr = reactOf([{rLove: 15, rCare: 5, rHaha: 90, rWow: 9, rSad: 4, rAngry: 1}]);
  eq(rr.emo, 25, 'smích a údiv se nepočítají'); eq(rr.score, 0.6); eq(rr.total, 124);
  eq(reactOf([{rHaha: 50}]).score, null);
  const row = (o) => Object.assign({platform: 'Facebook', radio: 'A', account: 'A', date: '2026-10-30', at: '2026-10-30', comments: 40, quotes: [], title: 't'}, o);
  const cur = [row({cPos: 12, cNeu: 4, cNeg: 8, quotes: [{s: -1, t: 'zle'}, {s: 1, t: 'dobre'}]}), row({radio: 'B', platform: 'YouTube', comments: null})];
  const v = mood(cur, [row({cPos: 20, cNeu: 0, cNeg: 0})], cur, '2026-11-03', {keys: ['A', 'B'], field: 'radio'}, true);
  eq(v.n, 24); eq(v.dScore, 1 / 6 - 1); eq(v.coverage, 0.6); eq(v.per.length, 1); eq(v.quotes[0].t, 'zle'); eq(v.worst[0].n, 24); eq(v.nets.length, 1);
  const none = mood([row({})], [], [row({})], '2026-11-03', {keys: ['A'], field: 'radio'}, false);
  eq(none.n, 0); eq(none.score, null); eq(none.dScore, null); eq(none.quotes.length, 0);
});
test('shortStats: formáty podle sítě, stories jen když jsou v datech, galerie podle zhlédnutí', () => {
  const r = (mt, platform, views, extra) => Object.assign({mt, platform, views, inter: 10, comments: 2, completion: null, watchS: null, account: 'A'}, extra);
  const cur = [r('reel', 'Instagram', 100), r('reel', 'Instagram', 300), r('reel', 'Facebook', 50), r('short', 'YouTube', 900, {completion: 0.6}), r('long', 'YouTube', 5000), r('photo', 'Instagram', null)];
  const v = shortStats(cur, [r('reel', 'Instagram', 100)], new Map(), true);
  eq(v.n, 4, 'dlouhé video a fotka se nepočítají'); eq(v.fmts.map((f) => f.label).join(), 'Reels Instagram,Reels a videa Facebook,Shorts YouTube');
  eq(v.fmts[0].medViews, 200); eq(v.fmts[0].dViews, 1); eq(v.completion, 0.6); eq(v.nComp, 1); eq(v.comments, 8);
  eq(v.reels[0].views, 300); eq(v.hasStories, false); eq(v.stories.length, 0);
  eq(shortStats([r('story', 'Instagram', 40)], [], new Map(), false).fmts[0].label, 'Stories Instagram');
});
test('stationNets: u stanice jen sítě, kde má příspěvky', () => {
  const r = stationNets([{radio: 'A', platform: 'Facebook'}, {radio: 'A', platform: 'TikTok'}, {radio: 'B', platform: 'TikTok'}], ['A', 'B'], ['Facebook', 'Instagram', 'TikTok']);
  eq(r.A.join(), 'Facebook,TikTok'); eq(r.B.join(), 'TikTok');
});
test('periodOptions: dny a jen měsíce, které data pokrývají od začátku', () => {
  const keys = periodOptions('2026-08-15', '2026-11-03').map((o) => o.key);
  eq(keys.join(','), '7,28,56,m2026-11,m2026-10,m2026-09');
});
test('model: měsíční období a srovnání s předchozím měsícem', () => {
  const c = many(3, {published: '2026-10-05'}).concat(many(2, {published: '2026-09-20'}), many(1, {published: '2026-11-02'}), many(1, {published: '2026-08-01'}));
  const m = model(c, [], P({period: 'm2026-10'}));
  eq(m.from, '2026-10-01'); eq(m.to, '2026-10-31'); eq(m.kpi.posts.v, 3); eq(m.kpi.posts.d, 0.5); ok(m.hasPrev);
  ok(m.insights.headline.indexOf('Za říjen 2026') === 0, m.insights.headline);
});
test('stationTable: pořadí a podíly stanic, výběr stanice srovnání nemění, filtr sítě ano', () => {
  const c = many(4, {radio: 'A', account: 'A', likes: 10, comments: 0}).concat(many(2, {radio: 'B', account: 'B', likes: 30, comments: 0}),
    many(3, {radio: 'B', account: 'B YT', platform: 'YouTube', likes: 5, comments: 0, reach: null, views: 50}));
  const m = model(c, [], P());
  eq(m.group.map((t) => t.radio).join(','), 'B,A'); eq(m.group[0].rank, 1); eq(m.group[0].inter, 75); eq(m.group[1].share, 40 / 115);
  eq(m.group[0].active, 2); eq(m.group[0].of, 2); eq(m.group[0].weeks.length, WEEKS);
  eq(model(c, [], P({station: 'A'})).group.length, 2);
  const ig = model(c, [], P({net: 'Instagram'}));
  eq(ig.group.find((t) => t.radio === 'B').inter, 60);
});
test('model: celá skupina má vývoj po stanicích, stanice po sítích', () => {
  const c = many(2, {radio: 'A', account: 'A'}).concat(many(2, {radio: 'B', account: 'B', platform: 'TikTok'}));
  const g = model(c, [], P());
  eq(g.split, 'stations'); eq(g.trend.map((t) => t.key).join(','), 'A,B');
  eq(model(c, [], P({split: 'nets'})).trend.map((t) => t.key).join(','), 'Instagram,TikTok');
  const a = model(c, [], P({station: 'A'}));
  eq(a.split, 'nets'); eq(a.trend.map((t) => t.key).join(','), 'Instagram,TikTok');
  ok(g.insights.items[0].html.indexOf('Nejvíc interakcí ve skupině') === 0);
});

// 10. Analytika a listening
test('prep: složky interakcí a hashtagy (z výřezu, jinak z textu)', () => {
  const r = prep(post({title: 'Léto #Rock a #rock, #2026 #Fajn_Rádio', saves: null}));
  eq(r.tags.join(','), 'rock,fajn_rádio'); eq(r.likes, 5); eq(r.saves, null);
  eq(prep(post({title: '#jiny', tags: ['Vyzva']})).tags.join(','), 'vyzva');
});
test('partWeeks: součty složek po týdnech, bez hodnot null', () => {
  const rs = [post({likes: 4, comments: 2, shares: 1, saves: null}), post({likes: 6, comments: null, shares: 0, saves: null})].map(prep);
  const w = partWeeks(rs, '2026-11-01'), last = w[WEEKS - 1];
  eq(last.likes, 10); eq(last.comments, 2); eq(last.shares, 1); eq(last.saves, null); eq(w[0].likes, null);
});
test('hourGrid a bestSlots: hodina potřebuje 10 příspěvků v 5 dnech a převahu dnů, nejvýš jeden čas za den', () => {
  const days = ['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30', '2026-04-06', '2026-04-13', '2026-04-20', '2026-04-27', '2026-05-04'];
  const base = ['2026-03-03', '2026-04-07', '2026-05-05'].flatMap((d) => many(12, {likes: 10, comments: 0, published: d, publishedAt: d + 'T09:00'}));
  const strong = days.flatMap((d) => many(2, {likes: 30, comments: 0, published: d, publishedAt: d + 'T19:30'}));
  const strong2 = days.flatMap((d) => many(2, {likes: 20, comments: 0, published: d, publishedAt: d + 'T20:10'}));
  const rs = base.concat(strong, strong2).map(prep), b = baselines(rs);
  const g = hourGrid(rs, b);
  eq(g.length, 7); eq(g[0].length, 24); eq(g[0][19].n, 20); eq(g[0][19].up, 10); ok(g[0][19].med > 1); eq(g[0][19].sure, true);
  eq(g[0][20].sure, false, 'převaha jen v jednom dni');
  const sl = bestSlots(g, 3);
  eq(sl.length, 1, 'pondělí jen jednou'); eq(sl[0].hour, 19); eq(sl[0].dow, 0); eq(sl[0].days, 10);
  const few = hourGrid(base.concat(strong.slice(0, 10)).map(prep), b);
  ok(few[0][19].med > 1); eq(few[0][19].sure, false, 'pět dnů na převahu nestačí'); eq(bestSlots(few, 3).length, 0);
});
test('časová mapa: čas nevyhraje jen skladbou typů obsahu', () => {
  const days = ['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30'];
  const at = (d, h, mt, likes, n) => many(n, {mediaType: mt, likes, comments: 0, published: d, publishedAt: `${d}T${h}:00`});
  const rs = days.flatMap((d) => [...at(d, '07', 'reel', 30, 2), ...at(d, '19', 'reel', 30, 1), ...at(d, '19', 'photo', 10, 2), ...at(d, '07', 'photo', 10, 1)]).map(prep), b = baselines(rs);
  eq(median(rs.filter((r) => r.hour === 7).map((r) => indexOf(r, b))), 1.5, 'proti účtu by ráno vyšlo lépe');
  const g = hourGrid(rs, b), h = heatGrid(rs, b);
  eq(g[0][7].med, 1); eq(g[0][19].med, 1); eq(h[0][2].med, 1); eq(g[0][7].sure, false); eq(bestSlots(g, 3).length, 0);
  eq(timeIndex(many(4, {likes: 10, comments: 0}).map(prep), new Map([['A|Instagram', 10]])).size, 0, 'malá vrstva se nehodnotí');
});
test('tagTable: aspoň dvakrát použité, trend proti minulému období', () => {
  const cur = many(3, {title: '#rock #nove'}).concat(many(1, {title: '#jednou'})).map(prep);
  const prev = many(1, {title: '#rock'}).map(prep);
  const t = tagTable(cur, prev, baselines(cur), true);
  eq(t.map((x) => x.tag).join(','), 'rock,nove'); eq(t[0].trend, 'up'); eq(t[1].trend, 'new'); eq(t[0].nPrev, 1);
  eq(tagTable(cur, [], baselines(cur), false)[0].trend, null);
});
test('videoStats: jen videa, mediány ze známých hodnot', () => {
  const cur = [post({mediaType: 'reel', views: 100, completion: 0.5}), post({mediaType: 'short', platform: 'YouTube', views: 300, avgWatchS: 20}), post({mediaType: 'photo', views: 999})].map(prep);
  const v = videoStats(cur, [], false);
  eq(v.n, 2); eq(v.medViews, 200); eq(v.completion, 0.5); eq(v.nComp, 1); eq(v.watch, 20); eq(v.top[0].views, 300); eq(v.dN, null);
});
test('talk: komentáře celkem, na příspěvek, podle sítí a nejdiskutovanější', () => {
  const cur = [post({radio: 'A', comments: 10, likes: 30}), post({radio: 'A', comments: 0}), post({radio: 'B', platform: 'YouTube', comments: 30, likes: 10}), post({radio: 'B', comments: null})].map(prep);
  const prev = [post({radio: 'A', comments: 5})].map(prep);
  const t = talk(cur, prev, cur, '2026-11-01', {keys: ['A', 'B'], field: 'radio'}, {keys: ['A', 'B'], field: 'radio'}, true);
  eq(t.total, 40); eq(t.posts, 3); eq(Math.round(t.avg * 100) / 100, 13.33); eq(t.dTotal, 7); eq(t.withC, 2 / 3);
  eq(t.per.map((x) => x.key).join(','), 'B,A'); eq(t.nets[0].platform, 'YouTube'); eq(t.nets[0].share, 0.75);
  eq(t.top[0].r.comments, 30); eq(t.top[0].ratio, 30 / 40); eq(t.weeks[0].points.length, WEEKS);
});
test('model: analytika a listening nad filtrem, neznámý pohled = přehled', () => {
  const c = many(6, {radio: 'A', account: 'A', comments: 2, title: '#a #b'}).concat(many(4, {radio: 'B', account: 'B', platform: 'TikTok', mediaType: 'short', views: 50, comments: 5}));
  const m = model(c, [], P({page: 'analytika'}));
  eq(m.page, 'analytika'); eq(m.an.nets.length, 2); eq(m.an.tagged, 6); eq(m.an.video.n, 4); eq(m.talk.per.length, 2);
  eq(model(c, [], P({station: 'A'})).talk.per[0].key, 'A', 'u stanice komentáře podle účtů');
  eq(model(c, [], P({page: 'nic'})).page, 'prehled');
});

// 11. Obsah a reporty
test('prep: klíč příspěvku je odkaz, bez odkazu účet, síť, čas a začátek textu', () => {
  eq(prep(post({url: 'https://x/1'})).key, 'https://x/1');
  eq(prep(post({url: null, account: 'A', title: 'Ahoj'})).key, 'A|Instagram|2026-11-01T10:00|Ahoj');
});
test('contentList: záložky jen neprázdných typů, hledání v hashtagu, řazení podle komentářů', () => {
  const rs = [post({mediaType: 'reel', comments: 3, title: 'Video #leto'}), post({mediaType: 'short', comments: 9}), post({mediaType: 'photo', comments: null}), post({mediaType: 'photo', comments: 1})].map(prep);
  const c = contentList(rs, baselines(rs), '2026-11-05', 'video', 'comments', '');
  eq(c.counts.map((x) => `${x.k}:${x.n}`).join(','), ':4,video:2,photo:2'); eq(c.ctype, 'video'); eq(c.list.map((x) => x.r.comments).join(','), '9,3');
  eq(contentList(rs, new Map(), '2026-11-05', 'link', 'x', '#LETO').ctype, '', 'prázdný typ = vše');
  eq(contentList(rs, new Map(), '2026-11-05', '', 'new', '#leto').list.length, 1);
  eq(contentList(rs, new Map(), '2026-11-05', '', 'comments', '').list.map((x) => x.r.comments).join(','), '9,3,1,');
});
test('postDetail: obvyklý příspěvek účtu, pořadí, míra interakce, další příspěvky; neznámý klíč = null', () => {
  const rs = many(11, {likes: 10, comments: 0}, (i) => ({url: 'u' + i, published: `2026-10-${String(10 + i).padStart(2, '0')}`, publishedAt: `2026-10-${String(10 + i).padStart(2, '0')}T10:00`}))
    .concat([post({url: 'top', likes: 40, comments: 0, reach: 200, published: '2026-11-01'})]).map(prep);
  const d = postDetail(rs, baselines(rs), '2026-11-02', 'top');
  eq(d.base, 10); eq(d.idx, 4); eq(d.rank, 1); eq(d.ranked, 12); eq(d.er, 0.2); eq(d.erBasis, 'dosah'); eq(d.fresh, true); eq(d.more.length, 5); eq(d.usual.reach, 100);
  eq(postDetail(rs, baselines(rs), '2026-11-02', 'nic'), null); eq(postDetail(rs, baselines(rs), '2026-11-02', ''), null);
});
test('typePerf a bestType: typ s nejvyšším výkonem potřebuje MIN_CMP hodnocených příspěvků', () => {
  const rs = many(40, {likes: 10, comments: 0}).concat(many(MIN_CMP, {mediaType: 'reel', likes: 30, comments: 0}), many(MIN_CMP - 1, {mediaType: 'carousel', likes: 90, comments: 0})).map(prep), b = baselines(rs);
  const t = typePerf(rs, b);
  eq(t[0].mt, 'photo'); eq(t[0].n, 40); eq(t.find((x) => x.mt === 'reel').med, 30);
  const bt = bestType(rs, b);
  eq(bt.mt, 'reel', 'carousel má o jeden méně než MIN_CMP'); eq(bt.platform, 'Instagram'); eq(bt.n, MIN_CMP);
  eq(bestType([], b), null);
});
test('reportData: měsíc = poslední celý měsíc, týden = 7 dní, neznámá šablona = null; doporučení jsou texty', () => {
  const c = many(20, {}, (i) => ({published: addDays('2026-09-01', i * 3), publishedAt: addDays('2026-09-01', i * 3) + 'T10:00'})).concat(many(3, {published: '2026-11-03'}));
  const m = model(c, [], P());
  const mo = reportData(c, [], P({rep: 'month'}), m);
  eq(mo.m.period.key, 'm2026-10'); eq(mo.title, 'Měsíční výkon'); ok(Array.isArray(mo.recs));
  eq(reportData(c, [], P({rep: 'week', period: '28'}), model(c, [], P({period: '28'}))).m.days, 7);
  eq(reportData(c, [], P({rep: 'nets'}), m).m, m, 'stejné období = stejný model');
  eq(reportData(c, [], P({rep: 'nic'}), m), null);
  eq(reportPeriod('month', model(c, [], P({period: 'm2026-09'}))), 'm2026-09');
});
test('export: CSV se středníkem a desetinnou čárkou, uvozovky jen když je třeba, report jako HTML', () => {
  eq(csvCell(1.5), '1,5'); eq(csvCell(null), ''); eq(csvCell('a;b'), '"a;b"'); eq(csvCell('řekl "ahoj"'), '"řekl ""ahoj"""'); eq(slug('Rádio Blaník / IG'), 'radio-blanik-ig');
  const c = many(12, {title: 'Text; s "uvozovkami"', url: null}, (i) => ({publishedAt: `2026-11-01T1${i % 10}:00`, likes: i}));
  const m = model(c, [], P());
  const f = exportFile('posts', m, null), lines = f.data.split('\r\n');
  eq(f.name, `radia-prispevky-skupina-${m.from}_${m.to}.csv`); eq(lines.length, 13); ok(lines[0].indexOf('﻿datum;cas;stanice') === 0); ok(lines[1].indexOf('"Text; s ""uvozovkami"""') > 0);
  eq(exportFile('accts', m, null).data.split('\r\n').length, 2); eq(exportFile('pairs', m, null).data.split('\r\n')[1].split(';')[0], 'A');
  eq(exportFile('report', m, null), null); eq(exportFile('posts', null, null), null);
  const rep = reportData(c, [], P({rep: 'audit'}), m), doc = exportFile('report', m, rep);
  ok(doc.name.indexOf('radia-report-audit-skupina-') === 0 && doc.name.endsWith('.html')); ok(doc.data.indexOf('<!doctype html>') === 0); ok(doc.data.indexOf('Audit obsahu') > 0);
  ['month', 'week', 'nets', 'stations', 'audit', 'exec'].forEach((id) => { const h = reportHtml(reportData(c, [], P({rep: id}), m), true); ok(h.indexOf('NaN') < 0 && h.indexOf('undefined') < 0, id); });
});

// 12. Celá stránka nad ukázkovými daty
test('vnořené hodnoty: runtime je dává jako JSON text, stránka přijme obě podoby', () => {
  eq(jsonCell('[1,2]').length, 2); eq(jsonCell('{"a":1}').a, 1); eq(jsonCell('[nesmysl'), '[nesmysl'); eq(jsonCell('text'), 'text'); eq(jsonCell(null), null);
  eq(jsonList('["a"]')[0], 'a'); eq(jsonList(['a'])[0], 'a'); eq(jsonList('[nesmysl').length, 0); eq(jsonList(null).length, 0); eq(jsonList('{"a":1}').length, 0);
  const post = {radio: 'R', account: 'A', platform: 'Facebook', mediaType: 'photo', published: '2026-11-01', likes: 1};
  eq(prep({...post, title: '#z_titulku', tags: '["Rock","Pop"]'}).tags.join(), 'rock,pop');
  eq(prep({...post, title: '#z_titulku', tags: null}).tags.join(), 'z_titulku');
  eq(prep({...post, quotes: '[{"t":"zle"}]'}).quotes[0].t, 'zle');
});
test('ContentBrain: verdikt trendu', () => {
  const t = (o) => Object.assign({status: 'scored', stage: 'emerging', confidence: 70, flags: []}, o), idea = {radio_concept: 'Nápad'};
  eq(cbVerdict(t(), idea).k, 'go'); eq(cbVerdict(t({stage: 'breakout'}), null).k, 'prep'); eq(cbVerdict(t({stage: 'breakout'}), {radio_concept: null}).k, 'prep');
  eq(cbVerdict(t({status: 'insufficient_data'}), idea).k, 'wait');
  eq(cbVerdict(t({stage: 'declining'}), idea).k, 'skip'); eq(cbVerdict(t({stage: 'saturated'}), idea).k, 'skip');
  eq(cbVerdict(t({flags: ['jeden_autor']}), idea).k, 'skip'); eq(cbVerdict(t({flags: ['placeny_obsah']}), idea).k, 'skip');
  eq(cbVerdict(t({flags: ['maly_vzorek']}), idea).k, 'watch'); eq(cbVerdict(t({confidence: 49}), idea).k, 'watch'); eq(cbVerdict(t({confidence: null}), idea).k, 'watch');
  eq(cbVerdict(t({stage: 'seed'}), idea).k, 'watch'); eq(cbVerdict(t({stage: 'mainstream'}), idea).k, 'watch');
  eq(cbVerdict(t({flags: ['bez_predchoziho_okna']}), idea).k, 'go');
});
test('ContentBrain: trendy se řadí podle verdiktu a skóre vzniku, trh se nemíchá', () => {
  const tr = (key, market, emergence, o) => Object.assign({key, name: key, market, days: 7, status: 'scored', stage: 'emerging', confidence: 70, flags: [], emergence}, o);
  const d = {cards: [{key: 'b', radio_concept: 'Nápad'}], transfers: [{key: 'b', market: 'CZ', status: 'local_origin'}], trends: [tr('a', 'CZ', 90), tr('b', 'CZ', 40), tr('c', 'CZ', 95, {stage: 'declining'}), tr('d', 'SK', 99)]};
  const list = cbTrends(d, 'CZ');
  eq(list.map((x) => x.t.key).join(), 'b,a,c'); eq(list[0].transfer.status, 'local_origin'); eq(list[1].transfer, null);
});
test('ContentBrain: krátká videa podle sítě, málo příspěvků a čerstvé se nepočítají', () => {
  const day = '2026-11-03', old = '2026-10-20', rows = [], add = (platform, n, inter, mt = 'reel', date = old) => { for (let i = 0; i < n; i++) rows.push({account: platform, platform, mt, date, inter, paid: false}); };
  add('Instagram', 10, 20); add('Facebook', 12, 10); add('YouTube', 9, 90); add('Instagram', 5, 900, 'photo'); add('Instagram', 5, 900, 'reel', day);
  const m = {scoped: rows, dataDay: day, base: new Map([['Instagram|Instagram', 10], ['Facebook|Facebook', 10], ['YouTube|YouTube', 10]])};
  const p = cbPlace(m);
  eq(p.map((x) => x.net).join(), 'Instagram,Facebook'); eq(p[0].med, 2); eq(p[0].n, 10);
  eq(cbPlace({scoped: [], dataDay: day, base: new Map()}).length, 0);
});
test('ContentBrain: tagy nedoporučí úmrtí ani chybějící výzvu, za stanici bez výsledku bere skupinu', () => {
  const rows = [], add = (radio, n, hit, spou, cta = 'bez výzvy') => { for (let i = 0; i < n; i++) rows.push({acc: 'A', net: 'Facebook', radio, mt: 'photo', hit, tema: 'x', zab: 'y', spou, cta}); };
  ['novinka', 'úmrtí'].forEach((s) => { add('R', 60, 1, s); add('R', 15, 0, s); });
  add('R', 120, 0, 'pořad'); add('R', 30, 1, 'pořad'); add('M', 5, 1, 'novinka'); add('M', 5, 0, 'pořad');
  const g = cbTags(rows, {station: '', net: '', account: ''});
  ok(g.plus.some((t) => t.v === 'novinka'), 'novinka se doporučí'); ok(!g.plus.some((t) => t.v === 'úmrtí'), 'úmrtí ne');
  ok(![...g.plus, ...g.minus].some((t) => t.v === 'bez výzvy'), 'bez výzvy ne');
  const s = cbTags(rows, {station: 'M', net: '', account: ''});
  eq(s.plus[0].group, true); eq(g.plus[0].group, false);
  eq(cbTags([], {station: '', net: '', account: ''}).plus.length, 0);
});
test('ContentBrain: recept bez soutěže, doporučení s upozorněním', () => {
  const b = {mt: 'reel', net: 'Instagram', slot: 5, rate: 0.2, hits: 10, n: 50, lift: 2, accs: 3};
  const tag = (k, v, or) => ({k, v, or, lo: or - 0.5, hi: or + 0.5, rare: true, share: 0.05, group: false, small: false});
  const tags = {plus: [tag('spou', 'soutěž, výhra', 2), tag('tema', 'region', 1.8)], minus: [tag('zab', 'věcné', 0.6)]};
  const r = cbRecipe([b], tags);
  ok(r[0].indexOf('Instagram') > 0, 'formát je první'); ok(r.some((x) => x === 'téma: region'), 'téma v receptu'); ok(!r.some((x) => x.indexOf('soutěž') >= 0), 'soutěž ne');
  const a = cbActions([b], tags, {all: {sure: true, ig: 30, fb: 10, even: 5}});
  eq(a.length, 5); ok(a[1].why.indexOf('podmínkou') > 0, 'soutěž má upozornění'); ok(a[4].title.indexOf('Instagram') > 0, 'vede Instagram');
  eq(cbRecipe([], {plus: [], minus: []}).length, 0); eq(cbActions([], {plus: [], minus: []}, null).length, 0);
});
test('ContentBrain: karty doporučení mají hlavní číslo a soutěž upozornění', () => {
  const b = {mt: 'reel', net: 'Instagram', slot: 5, rate: 0.2, hits: 10, n: 50, accs: 3, comparisonN: 50, referenceN: 200};
  const a = cbActions([b], {plus: [{k: 'spou', v: 'soutěž, výhra', or: 2, lo: 1.5, hi: 2.5, share: 0.04, rare: true, group: false, small: false}], minus: []}, null);
  eq(a[0].num, '20 %'); eq(a[0].numLab, 'hitů (10 z 50)'); eq(a[1].num, '2,0×'); ok(a[1].flag.indexOf('soutěže') > 0, 'soutěž má upozornění na kartě');
});
test('ContentBrain: síť tagů jen z dvojic ve stejném příspěvku, bez chybějící výzvy', () => {
  const rows = [], add = (n, hit, tema, zab, cta = 'bez výzvy', acc = 'A') => { for (let i = 0; i < n; i++) rows.push({acc, net: 'Facebook', mt: 'photo', hit, tema, zab, spou: 'x', cta}); };
  add(60, 1, 'hudba', 'nostalgie'); add(15, 0, 'hudba', 'nostalgie'); add(20, 1, 'hudba', 'humor'); add(80, 0, 'region', 'humor'); add(25, 0, 'region', 'věcné', 'otázka');
  const g = cbTagNet(rows);
  ok(!g.nodes.some((n) => n.v === 'bez výzvy'), 'bez výzvy není uzel'); ok(g.nodes.some((n) => n.v === 'otázka'), 'otázka je uzel');
  const hn = g.links.find((l) => l.a === 'tema:hudba' && l.b === 'zab:nostalgie');
  eq(hn.n, 75); eq(hn.hits, 60); ok(hn.or > 1, 'hudba + nostalgie u hitů častější');
  ok(!g.links.some((l) => l.a.split(':')[0] === l.b.split(':')[0]), 'hrana jen mezi různými dimenzemi');
  ok(!g.links.some((l) => l.n < 30), 'dvojice pod 30 příspěvků se nekreslí');
  const svg = cbTagNetSvg(g, 'top', 800);
  ok(svg.svg.indexOf('<svg') === 0 && svg.shown === g.links.slice(0, 40).length, 'SVG s hranami');
  eq(cbTagNetSvg(g, 'sure', 800).shown, g.links.filter((l) => l.sure).length);
});
test('ContentBrain: přenos, životní cyklus a autoři jen z řádků TrendWatcheru', () => {
  const d = {meta: {at: '2026-11-04T10:00:00Z'}, cards: [], trends: [
      {key: 'a', name: 'A', market: 'CZ', days: 7, status: 'scored', stage: 'emerging', emergence: 60, confidence: 80, creators: 5, flags: []},
      {key: 'b', name: 'B', market: 'CZ', days: 7, status: 'scored', stage: 'unverified', emergence: null, confidence: 80, creators: 1, flags: ['jeden_autor']}],
    transfers: [{key: 'a', name: 'A', market: 'CZ', status: 'early_local_adoption', worldFirst: '2026-10-20T10:00:00Z', localFirst: '2026-10-25T10:00:00Z', lagDays: 5},
      {key: 'a', name: 'A', market: 'SK', status: 'potential_transfer', worldFirst: '2026-10-20T10:00:00Z', localFirst: null, lagDays: null},
      {key: 'c', name: 'C', market: 'CZ', status: 'local_origin', worldFirst: null, localFirst: '2026-10-28T10:00:00Z', lagDays: null}],
    outliers: [{market: 'CZ', creator: 'X', trend: 'A'}, {market: 'CZ', creator: 'X', trend: 'B'}, {market: 'CZ', creator: 'Y', trend: 'A'}, {market: 'SK', creator: 'Z', trend: 'A'}, {market: 'CZ', creator: null, trend: 'A'}]};
  const f = cbFlow(d);
  eq(f.map((x) => x.key).join(), 'a,c'); eq(f[0].world, '2026-10-20'); eq(f[0].CZ.lag, 5); eq(f[0].SK.first, null); eq(f[1].world, null);
  const svg = cbFlowSvg(f, '2026-11-04', 800);
  ok(svg.indexOf('rn-cbf-wait') > 0, 'čárkovaně k trhu, kde trend není'); eq(cbFlowSvg([], null, 800), '');
  const life = cbLife(cbTrends(d, 'CZ'));
  eq(life.pts.length, 1); eq(life.out, 1); ok(cbLifeSvg(life, 800).indexOf('data-v="go"') < 0 && cbLifeSvg(life, 800).indexOf('data-v="prep"') > 0, 'barva podle verdiktu');
  const g = cbAuthors(d, 'CZ');
  eq(g.creators.map((c) => c.name).join(), 'X,Y'); eq(g.trends[0].name, 'A'); eq(g.trends[0].authors, 2); eq(g.trends[1].single, true); eq(g.links.length, 3);
  ok(cbAuthorsSvg(g, 800).indexOf('data-single="true"') > 0, 'jeden autor vyznačený'); eq(cbAuthorsSvg({creators: [], trends: [], links: []}, 800), '');
});
test('ContentBrain: stránka se vykreslí s trendy, bez nich i ve všech pohledech', () => {
  eq(renderTool('cb'), 'cb');
  ['plan', 'trends', 'links', 'gaps', 'how'].forEach((v) => ['CZ', 'WORLD'].forEach((k) => { dash.setParams({tool: 'cb', cbv: v, cbm: k}); render(); }));
  dash.setParams({tool: 'rn', cbv: 'plan', cbm: 'CZ'}); render();
});
test('TrendWatcher: vnořené hodnoty jako JSON text nezastaví stránku', () => {
  const use = (set) => { DATA.trendwatcher = set; delete CACHE.trendwatcher; };
  const cov = [{market: 'WORLD', posts: 5, gap: false, countries: ['US', 'GB']}];
  const trend = {t: 'trend', market: 'WORLD', days: 7, name: 'Vlna', status: 'scored', stage: 'seed', emergence: 60, confidence: 50, volume: 3, creators: 3, first_observed: '2026-11-01', flags: ['low_sample'], countries: ['US'], series: [['2026-11-01', 2]], origins: {first_country: 'US'}, examples: [{platform: 'YouTube', url: 'https://a.cz/x', title: 'x'}], analysis: null};
  const text = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === 'object' ? JSON.stringify(v) : v]));
  const rows = [{t: 'meta', at: '2026-11-04T10:30:03+00:00', demo: true, coverage: cov, windows: [7]}, trend, {t: 'source', label: 'Zdroj', status: 'ACTIVE', records: {'2026-11-01': 3}}];
  try {
    [rows, rows.map(text)].forEach((set) => {
      use(set);
      const d = twData();
      eq(d.meta.coverage[0].countries.length, 2); eq(d.meta.windows[0], 7);
      eq(d.trends[0].flags[0], 'low_sample'); eq(d.trends[0].series[0][1], 2); eq(d.trends[0].examples.length, 1); eq(d.trends[0].origins.first_country, 'US'); eq(d.trends[0].analysis, null);
      eq(d.sources[0].records['2026-11-01'], 3);
      ['trends', 'sources'].forEach((v) => { dash.setParams({tool: 'tw', twv: v, twm: 'WORLD'}); render(); });
    });
    use([{t: 'meta', at: '2026-11-04', coverage: null, windows: null}]);
    eq(twData().meta.coverage.length, 0);
    dash.setParams({tool: 'tw', twv: 'trends', twm: 'WORLD'}); render();
  } finally {
    delete DATA.trendwatcher; delete CACHE.trendwatcher;
    dash.setParams({tool: 'rn', twv: 'trends', twm: 'WORLD'});
  }
});
test('horní menu: neznámý nástroj vede na Rádia na sítích, TrendWatcher se vybere', () => {
  eq(renderTool('tw'), 'tw'); eq(renderTool('nesmysl'), 'rn'); eq(renderTool(undefined), 'rn');
  dash.setParams({tool: 'tw'}); render(); dash.setParams({tool: 'rn'}); render();
});
test('TrendWatcher: neohlášená sada je prázdno, trhy se nemíchají, skórované jdou první, odkaz jen http', () => {
  eq(twData().meta, null); eq(twData().trends.length, 0);
  const d = {trends: [{market: 'CZ', status: 'scored', emergence: 10}, {market: 'SK', status: 'scored', emergence: 90}, {market: 'CZ', status: 'insufficient_data', emergence: null}, {market: 'CZ', status: 'scored', emergence: 50}]};
  eq(twTrends(d, 'CZ').map((t) => t.emergence).join(), '50,10,');
  eq(twTrends(d, 'SK').length, 1); eq(twTrends(d, 'WORLD').length, 0);
  eq(httpUrl('javascript:alert(1)'), null); eq(httpUrl('https://a.cz/x'), 'https://a.cz/x');
  ok(twCard({name: '<b>x</b>', stage: 'seed', flags: [], examples: [], first_observed: '2026-11-01', status: 'scored', emergence: null, confidence: 50, volume: 3, creators: 3, acceleration: null}).indexOf('<b>x</b>') < 0, 'text se escapuje');
  ['sources', 'youtube', 'transfer', 'outliers', 'creators', 'ideas', 'trends'].forEach((v) => { dash.setParams({tool: 'tw', twv: v, twm: 'CZ'}); render(); });
  dash.setParams({tool: 'rn', twv: 'trends', twm: 'WORLD'});
});
test('TrendWatcher: okna, neobvyklá videa, karta a odstup mezi Českem a Slovenskem', () => {
  const trends = [{market: 'CZ', days: 3, status: 'scored', emergence: 1}, {market: 'CZ', days: 7, status: 'scored', emergence: 2}];
  eq(twTrends({trends}, 'CZ', 7).length, 1); eq(twTrends({trends}, 'CZ', 7)[0].emergence, 2);
  const outliers = [{market: 'CZ', ageDays: 2, ratio: 3, viewsPerHour: 900}, {market: 'CZ', ageDays: 20, ratio: 9, viewsPerHour: 10}, {market: 'SK', ageDays: 1, ratio: 50, viewsPerHour: 1}];
  eq(twOutliers({outliers}, 'CZ', 7, 'ratio').length, 1);
  eq(twOutliers({outliers}, 'CZ', 30, 'ratio')[0].ratio, 9);
  eq(twOutliers({outliers}, 'CZ', 30, 'vph')[0].ratio, 3);
  eq(twOutliers({outliers}, 'CZ', 30, 'new')[0].ageDays, 2);
  eq(twSpark([]), ''); ok(twSpark([['2026-11-01', 0], ['2026-11-02', 3]]).indexOf('<rect') > 0, 'den s příspěvky má sloupec');
  ok(twSpark([['2026-11-01', 0], ['2026-11-02', 3]]).split('<rect').length === 2, 'prázdný den sloupec nemá');
  ok(twDetail({hook: '<img src=x onerror=1>'}).indexOf('<img') < 0, 'rozbor se escapuje');
  ok(twPeer({market: 'CZ', peerLagDays: 2}).indexOf('Slovensko o 2,0 dne dříve') >= 0, 'Česko později znamená Slovensko dříve');
  eq(twPeer({market: 'SK', peerLagDays: null}), '');
  eq(twSize(null), 'velikost neznámá');
  eq(twOrigins({original: 2, unknown: 5}), '<p>Původ příkladů: originál 2.</p>');
});
test('TrendWatcher: fáze, mapa trendů, bodové grafy a přenos', () => {
  const list = [{name: 'A', stage: 'emerging', emergence: 70, confidence: 60, creators: 4}, {name: 'B', stage: 'emerging', emergence: 20, confidence: 30, creators: 1},
    {name: 'C', stage: 'unverified', emergence: null, confidence: 10, creators: 1}, {name: 'D', stage: 'breakout', emergence: 90, confidence: 80, creators: 9}];
  const c = twStageCounts(list);
  eq(c.map((x) => `${x.s}:${x.n}`).join(), 'emerging:2,breakout:1,unverified:1', 'pořadí cyklu, neověřené na konci, prázdné fáze vynechané');
  const bar = twStageBar(c, 'emerging');
  ok(bar.indexOf('data-v="" aria-pressed="true"') > 0, 'zvolená fáze se druhým klikem zruší'); eq(twStageBar([], ''), '');
  const map = twMapSvg(list, 800);
  eq(map.split('class="rn-tw-pt"').length - 1, 3, 'trend bez skóre se nekreslí'); ok(map.indexOf('data-card="3"') > 0, 'bod odkazuje na kartu podle pořadí v seznamu');
  eq(twMapSvg([{name: 'X', emergence: null, confidence: null}], 800), '');
  ok(twMapSvg([{name: '<i>', stage: 'seed', emergence: 99, confidence: 99, creators: 1}], 800).indexOf('<i>') < 0, 'název se escapuje');
  const op = twOutlierPts([{ratio: 3, ageDays: 2, views: 100, platform: 'TikTok', title: 'a'}, {ratio: 0, ageDays: 1}, {ratio: 5, ageDays: null}]);
  eq(op.length, 1); eq(op[0].col, '#199e70', 'barva podle sítě');
  const op2 = twOutlierPts([{ratio: 0, ageDays: 1}, {ratio: 3, ageDays: 2, title: 'b'}]);
  eq(op2[0].i, 1, 'bod odkazuje na kartu podle pořadí v seznamu, i když se video před ním nekreslí');
  const narrow = twScatterSvg([{i: 0, x: 1, y: 3, r: 1, col: 'red', label: 'a', tip: 'a'}], {xMax: 7, xLab: 'x', yLab: 'y', xFmt: String, yFmt: String, aria: 'a'}, 800);
  ok(narrow.indexOf('>2.4<') > 0 && narrow.indexOf('>4.6<') > 0, 'úzký rozsah má popsané okraje osy');
  const cp = twCreatorPts([{name: 'a', followers: 1000, bestRatio: 4, posts: 3}, {name: 'b', followers: null, bestRatio: 4}, {name: 'c', followers: 5, bestRatio: null}]);
  eq(cp.length, 1); eq(cp[0].i, 0);
  const svg = twScatterSvg(cp.concat([{i: 1, x: 2000000, y: 30, r: 1, col: 'red', label: 'b', tip: 'b'}]), {xLog: true, xLab: 'x', yLab: 'y', xFmt: String, yFmt: String, yGuide: 2, aria: 'a'}, 800);
  ok(svg.indexOf('NaN') < 0, 'logaritmické osy bez NaN'); eq(twScatterSvg([], {}, 800), '');
  ok(twScatterSvg(op, {xMax: 7, xLab: 'x', yLab: 'y', xFmt: String, yFmt: String, aria: 'a'}, 320).indexOf('NaN') < 0, 'jediný bod bez NaN');
  const f = twFlow({transfers: [{key: 'a', name: 'A', market: 'SK', status: 'potential_transfer', worldFirst: '2026-10-20T10:00:00Z', localFirst: null}]});
  eq(f[0].SK.first, null); ok(twFlowSvg(f, '2026-11-04', 800).indexOf('rn-cbf-wait') > 0);
});
test('Grafy TW: rozbalovací tabulka se stejnými čísly jako graf', () => {
  eq(twMapTable([]), '', 'prázdný výběr tabulku nemá');
  const map = twMapTable([{name: 'Bez skóre', stage: 'unverified', emergence: null, confidence: null, creators: 2}, {name: 'A <b>', stage: 'breakout', emergence: 71.5, confidence: 80, creators: 12}, {name: 'B', stage: 'seed', emergence: 40, confidence: 55, creators: null}]);
  ok(map.indexOf('<details class="rn-tw-tbl">') === 0 && map.indexOf('Čísla v tabulce (3)') > 0, 'tabulka je sbalená a uvádí počet řádků');
  ok(map.indexOf('A &lt;b&gt;') > 0 && map.indexOf('<b>') < 0, 'názvy jsou escapované');
  ok(map.indexOf('A &lt;b&gt;') < map.indexOf('>B<') && map.indexOf('>B<') < map.indexOf('Bez skóre'), 'řazení podle skóre vzniku, trend bez skóre na konci');
  ok(map.indexOf('>71,5<') > 0 && map.indexOf('>Průlom<') > 0, 'čísla a fáze v češtině');
  eq(map.split('<td>—</td>').length - 1, 3, 'chybějící skóre, důvěra a autoři jsou pomlčka, ne nula');
  const out = twOutlierTable([{title: 'Video', creator: 'Autor', platform: 'TikTok', ageDays: 2, ratio: 14.4, views: 300000}]);
  ok(out.indexOf('>14,4×<') > 0 && out.indexOf('>2,0<') > 0, 'neobvyklá videa: násobek normálu a stáří');
  const cr = twCreatorTable([{name: 'X', platform: 'Instagram', followers: null, bestRatio: 3, posts: 4}]);
  ok(cr.indexOf('<td>—</td>') > 0 && cr.indexOf('3,0× normál') > 0, 'autor bez sledujících má pomlčku');
  const fl = twFlowTable([{name: 'T', world: '2026-10-22', CZ: {status: 'potential_transfer', first: null, lag: null}, SK: {status: 'early_local_adoption', first: '2026-10-25', lag: 3}}]);
  ok(fl.indexOf('zatím ne') > 0 && fl.indexOf('(+3,0 d)') > 0, 'přenos: trh bez výskytu „zatím ne“, jinak datum a odstup');
});

test('Grafy TW a CB: body, které jdou fokusovat, mají roli a popis pro čtečky', () => {
  eq(tipText('<b>A &amp; B</b><div>téma, 4 příspěvky</div><div>x &lt; y</div>'), 'A & B. téma, 4 příspěvky. x < y');
  eq(twAria('<b>T</b><div>Průlom</div>', 'button'), ' role="button" aria-label="T. Průlom. Přejít na kartu níže"');
  eq(twAria('<b>"q"</b>'), ' role="img" aria-label="&quot;q&quot;"', 'popis je escapovaný pro atribut');
  const rows = [], add = (n, hit, tema, zab) => { for (let i = 0; i < n; i++) rows.push({acc: 'A', net: 'Facebook', mt: 'photo', hit, tema, zab, spou: 'x', cta: 'otázka'}); };
  add(60, 1, 'hudba', 'nostalgie'); add(15, 0, 'hudba', 'nostalgie'); add(80, 0, 'region', 'humor');
  const svgs = [twMapSvg([{name: 'A', stage: 'seed', emergence: 50, confidence: 60, creators: 3}], 800), cbTagNetSvg(cbTagNet(rows), 'top', 800).svg];
  svgs.forEach((svg, i) => {
    const focus = svg.match(/<(g|circle)[^>]*tabindex="0"[^>]*>/g) || [];
    ok(focus.length > 0 && focus.every((t) => / role="(img|button)"/.test(t) && / aria-label="[^"]+"/.test(t)), `graf ${i}: každý fokusovatelný bod má roli a popis`);
  });
});

test('Grafy TW a CB: popisky a klik zachytávají posluchače dokumentu', () => {
  const on = {}, add = document.addEventListener, byId = document.getElementById;
  document.addEventListener = (type, fn) => { on[type] = (on[type] || 0) + 1; on['_' + type] = fn; };
  const tip = {hidden: true, style: {}, innerHTML: '', offsetWidth: 20, offsetHeight: 10};
  const box = {style: {}, dataset: {}, querySelector: (q) => (q === '.rn-tip' ? tip : q === 'svg' ? {classList: {toggle: () => {}}} : null),
    querySelectorAll: () => [], getBoundingClientRect: () => ({left: 0, top: 0, width: 400, height: 200})};
  const pt = {dataset: {tip: 'Bod A', card: '2'}, getBoundingClientRect: () => ({right: 50, top: 40}),
    closest: (q) => (q === '.rn-cb-viz' ? box : pt)};
  const out = {closest: () => null};
  let opened = '';
  document.getElementById = (id) => ({querySelector: () => null, classList: {add: () => {}, remove: () => {}}, scrollIntoView: () => { opened = id; }});
  try {
    twHover(box); twHover(box);
    ['pointermove', 'pointerout', 'focusin', 'focusout', 'click', 'keydown'].forEach((k) => eq(on[k], 1, `${k} na dokumentu jen jednou`));
    ok(box.onpointermove == null && box.onclick == null, 'obal grafu nemá vlastní obsluhu');
    on._pointermove({target: pt, clientX: 10, clientY: 10});
    ok(!tip.hidden && tip.innerHTML === 'Bod A', 'najetí na bod ukáže popisek');
    on._pointermove({target: out, clientX: 0, clientY: 0});
    ok(tip.hidden, 'odjetí mimo graf popisek skryje');
    on._focusin({target: pt}); ok(!tip.hidden, 'fokus klávesnicí ukáže popisek');
    on._focusout({target: pt}); ok(tip.hidden, 'ztráta fokusu popisek skryje');
    on._click({target: pt}); eq(opened, '', 'graf bez výběru karet na klik nereaguje (ContentBrain)');
    box.twViz.pick = true;
    on._click({target: pt}); eq(opened, 'rn-tw-c2', 'klik na bod otevře kartu');
    opened = ''; let prevented = false;
    on._keydown({target: pt, key: 'Enter', preventDefault: () => { prevented = true; }});
    ok(opened === 'rn-tw-c2' && prevented, 'Enter na bodu otevře kartu');
  } finally { document.addEventListener = add; document.getElementById = byId; }
});

test('Přehled: rozcestník pod souhrnem', () => {
  const none = {alerts: {rising: [], silent: [], weaker: [], fewer: []}, top: [], scoped: [], base: {}, dataDay: '2026-11-03'};
  const c0 = nextCards(none);
  eq(c0.length, 1, 'bez příspěvků a hitů zůstane jen upozornění'); eq(c0[0].title, 'Nic neobvyklého');
  const m = Object.assign({}, none, {alerts: {rising: [{idx: 4, r: {title: 'Hit dne', account: 'A'}}, {idx: 3, r: {title: 'Druhý', account: 'B'}}], silent: [{account: 'S', silentDays: 9}], weaker: [], fewer: []}, top: [{idx: 3.2, r: {account: 'A', platform: 'TikTok', date: '2026-11-01'}}, {idx: 2.5, r: {account: 'B', platform: 'Facebook', date: '2026-11-02'}}]});
  const c = nextCards(m);
  eq(c[0].title, '3 věci k pohledu'); eq(c[0].text, 'rozjíždí se 2 · ztichlé účty 1'); eq(c[1].sub, 'top5'); ok(c[1].text.indexOf('A · TikTok') === 0, 'účet a síť nejlepšího příspěvku');
  eq(c[0].rows.length, 2, 'řádek za každý druh s položkami'); eq(c[0].rows[0].join('|'), 'up|Rozjíždí se|Hit dne|4,0×'); eq(c[0].rows[1].join('|'), 'warn|Ztichlý účet|S|před 9 dny');
  eq(c[1].next.length, 1, '2. a 3. příspěvek'); eq(c[1].next[0].r.account, 'B');
  const mf = Object.assign({}, none, {bestType: {platform: 'YouTube', mt: 'short', med: 3, n: 19}, typePerf: [{mt: 'photo', n: 300, share: 0.8, idx: 1.1}, {mt: 'short', n: 19, share: 0.05, idx: 3}, {mt: 'reel', n: 3, share: 0.01, idx: 9}]});
  const cf = nextCards(mf), f = cf.find((x) => x.sub === 'types');
  ok(f && f.big === '3,0×', 'karta Formáty s nejsilnějším formátem'); eq(f.types.map((x) => x.mt).join(','), 'short,photo', 'typy s aspoň 5 příspěvky podle výkonu');
});
test('Mapa stránek: živé údaje Přehledu', () => {
  const m = {accts: [{posts: 3, inter: 60}, {posts: 2, inter: 30}, {posts: 1, inter: 10}, {posts: 0, inter: 0}], group: [{posts: 5}, {posts: 0}], netPerf: [{platform: 'Facebook', n: 40, hit: 0.4}, {platform: 'YouTube', n: MIN_CMP, hit: 0.7}, {platform: 'TikTok', n: MIN_CMP - 1, hit: 0.9}], counts: {evaluated: 12}, daily: [{date: '2026-11-01', inter: 5}, {date: '2026-11-02', inter: 9}], insights: [1, 2]};
  eq(subStat('prehled', 'struct', m), 'polovinu interakcí dělá 1 z 3 účtů');
  eq(subStat('prehled', 'nets', m), 'nejvíc nad obvyklým YouTube 70 %', 'jen sítě s aspoň MIN_CMP hodnocenými');
  eq(subStat('prehled', 'table', m), '1 stanice × 3 sítě');
  eq(subStat('prehled', 'map', m), '12 hodnocených příspěvků');
  eq(subStat('prehled', 'kv', m), 'nejsilnější den 2. 11. · 9 interakcí');
  eq(subStat('prehled', 'story', m), '2 postřehy');
});
test('Rozcestníky: karty bez dat se vynechají, mapa bere skupiny', () => {
  const an = {slots: [], dow: [], tags: [], video: {n: 0}, er: {v: null}};
  eq(analyticsCards({an, bestType: null}).length, 0, 'analytika bez dat');
  eq(listeningCards({talk: {weeks: [], top: [], nets: [], per: []}}).length, 0, 'listening bez dat');
  eq(contentCards({top: [], worst: [], bestType: null, cur: [], dataDay: '2026-11-03'}).length, 0, 'obsah bez dat');
  const c = analyticsCards({an: Object.assign({}, an, {tags: [{tag: 'a', n: 2, idx: 3}, {tag: 'b', n: 3, idx: 1.3}]}), bestType: {platform: 'Instagram', mt: 'reel', med: 1.4, n: 9}});
  eq(c.map((x) => x.sub).join(), 'types,tags', 'formát a hashtag nad prahem'); eq(c[1].title, '#b', 'hashtag s aspoň 3 použitími');
  eq(HUB_GROUPS.analytika.flatMap(([, s]) => s).sort().join(), SUBS.analytika.map(([k]) => k).filter((k) => k !== 'kpi').sort().join(), 'mapa analytiky má všechny podstránky');
  eq(HUB_GROUPS.listening.flatMap(([, s]) => s).sort().join(), SUBS.listening.map(([k]) => k).filter((k) => k !== 'kpi').sort().join(), 'mapa Listeningu má všechny podstránky');
});
test('render nad ukázkovými daty nespadne a model nemá NaN', () => {
  render();
  ['7', '28', '56'].forEach((period) => ['new', 'best', 'worst', 'inter', 'comments'].forEach((csort) => {
    const m = model(rowsOf('content'), rowsOf('accounts'), P({period, csort}));
    ok(m, 'model ' + period);
    JSON.stringify(m, (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(period + '.' + k + ' = ' + x); return x; });
  }));
  dash.setParams({station: 'Neexistuje', metric: 'views'}); render();
  dash.setParams({station: '', view: 'accounts', asort: 'silent', cq: 'a', cN: '60'}); render();
  const st = model(rowsOf('content'), rowsOf('accounts'), P()).stations;
  dash.setParams({station: st[0], view: 'pairs', period: 'm' + model(rowsOf('content'), [], P()).dataDay.slice(0, 7)}); render();
  dash.setParams({station: '', split: 'nets'}); render();
  dash.setParams({split: 'stations', vmet: 'med'}); render();
  dash.setParams({split: 'total', vmet: 'views'}); render();
  dash.setParams({page: 'analytika', sub: 'sum'}); render();
  dash.setParams({page: 'listening', station: st[1]}); render();
  dash.setParams({page: 'analytika', net: 'Instagram'}); render();
  const key = prep(rowsOf('content')[0]).key;
  dash.setParams({page: 'obsah', station: '', net: '', ctype: 'video', csort: 'comments', cq: 'a', cN: '60', post: key}); render();
  dash.setParams({page: 'obsah', ctype: 'nic', post: 'neexistuje'}); render();
  ['month', 'week', 'nets', 'stations', 'audit', 'exec', 'nic'].forEach((rep) => { dash.setParams({page: 'reporty', rep}); render(); });
  dash.setParams({page: 'reporty', rep: 'exec', station: st[0], net: 'Instagram'}); render();
  dash.setParams({page: 'prehled', period: 'r2026-09-01_2026-09-20', station: st[0], net: 'Instagram'}); render();
  const acc0 = rowsOf('content').find((r) => r.radio === st[0]).account;
  ['', acc0].forEach((account) => { dash.setParams({page: 'prehled', sub: 'group', station: st[0], net: '', account}); render(); });
  dash.setParams({account: ''});
  Object.keys(SUBS).forEach((page) => SUBS[page].concat([['about']]).forEach(([sub]) => { dash.setParams({page, sub}); render(); }));
  dash.setParams({sub: ''});
  dash.setParams({page: 'prehled', station: '', net: '', period: '7', rep: '', post: ''}); render();
  model(rowsOf('content'), rowsOf('accounts'), P()).periods.forEach((o) => JSON.stringify(model(rowsOf('content'), rowsOf('accounts'), P({period: o.key})), (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(o.key + '.' + k + ' = ' + x); return x; }));
});

test('Síť hashtagů: značky, tvary a dvojice', () => {
  const r = (tags, account) => ({radio: 'Fajn rádio', account: account || 'Fajn Radio', platform: 'Instagram', inter: 10, tags});
  const cur = [r(['fajnradio', 'zrádci', 'podcast']), r(['zradci', 'podcast']), r(['zrádci', 'podcast']), r(['solo', 'jednou'])];
  const clean = tagGraph(cur, new Map(), 'clean');
  eq(clean.nodes.map((n) => n.tag).sort().join(), 'podcast,zrádci');
  eq(clean.links.length, 1); eq(clean.links[0].w, 3); eq(clean.nodes[0].n, 3);
  const all = tagGraph(cur, new Map(), 'all');
  eq(all.nodes.some((n) => n.tag === 'fajnradio'), false);  // s ostatními je jen jednou
  eq(tagGraph([], new Map(), 'clean').nodes.length, 0);
});

test('Stáří dat: upozornění od 3 dnů', () => {
  eq(staleDays('2026-11-03', '2026-11-05'), null); eq(staleDays('2026-11-03', '2026-11-06'), 3);
  eq(staleDays('2026-10-30', '2026-11-06'), 7); eq(staleDays(null, '2026-11-06'), null);
});

test('Anatomie hitu: práh, podíly, malé N, mladé příspěvky', () => {
  const base = new Map([['A|Instagram', 10]]), at = (h) => `2026-10-20T${String(h).padStart(2, '0')}:00`;
  const rows = [
    ...many(30, {likes: 30, comments: 0, mediaType: 'reel', published: '2026-10-20', publishedAt: at(16)}),   // 30 hitů
    ...many(70, {likes: 10, comments: 0, mediaType: 'photo', published: '2026-10-20', publishedAt: at(8)}),   // obvyklé
    ...many(5, {likes: 50, comments: 0, mediaType: 'photo', published: '2026-10-20', publishedAt: at(16)}),   // málo dat v buňce
    post({likes: 999, comments: 0, mediaType: 'reel', published: '2026-11-03', publishedAt: '2026-11-03T16:00'}),  // moc mladý
  ].map(prep);
  const s = hitStats(rows, base, '2026-11-03'), P = s.panels[0];
  eq(s.n, 105); eq(s.hits, 35); eq(s.top[0].idx, 5);
  eq(Math.round(s.interShare * 100), Math.round(1150 / 1850 * 100));
  const reel = P.types.find((t) => t.mt === 'reel'), photo = P.types.find((t) => t.mt === 'photo');
  eq(reel.cells[hitSlot(16)].rate, 1); eq(reel.cells[hitSlot(16)].sure, false);  // chybí srovnávací čas ve stejném typu média
  eq(photo.cells[hitSlot(16)].rate, null); eq(photo.cells[hitSlot(16)].n, 5);
  eq(s.best.length, 0);
  eq(hitStats([], base, '2026-11-03').n, 0);
});
test('Anatomie hitu: malé číslo není hit', () => {
  const base = new Map([['A|Instagram', 1]]);
  const s = hitStats(many(10, {likes: 5, comments: 0, published: '2026-10-20'}).map(prep), base, '2026-11-03');
  eq(s.n, 10); eq(s.hits, 0);  // 5× obvyklého, ale jen 5 interakcí
});
test('Anatomie hitu: rámeček nedostane buňka jednoho účtu ani jednoho měsíce', () => {
  const base = new Map(['A', 'B', 'C'].map((a) => [a + '|Instagram', 10]));
  const mk = (n, account, likes, published, h) => many(n, {account, likes, comments: 0, mediaType: 'reel', published, publishedAt: `${published}T${h}:00`});
  const fill = ['A', 'B', 'C'].flatMap((a) => ['2026-08-10', '2026-09-10', '2026-10-10'].flatMap((d) => mk(40, a, 10, d, '08')));
  const oneAcc = ['2026-08-11', '2026-09-11', '2026-10-11'].flatMap((d) => mk(10, 'A', 60, d, '16'));
  const c1 = hitStats([...fill, ...oneAcc].map(prep), base, '2026-11-03').panels[0].types[0].cells[hitSlot(16)];
  eq(c1.rate, 1); eq(c1.accs, 1); eq(c1.sure, false);
  const oneMon = ['A', 'B', 'C'].flatMap((a) => mk(10, a, 60, '2026-08-11', '16'));
  const c2 = hitStats([...fill, ...oneMon].map(prep), base, '2026-11-03').panels[0].types[0].cells[hitSlot(16)];
  eq(c2.accs, 3); eq(c2.sure, false);
  const wide = ['A', 'B', 'C'].flatMap((a) => ['2026-08-11', '2026-09-11', '2026-10-11'].flatMap((d) => mk(10, a, 60, d, '16')));
  eq(hitStats([...fill, ...wide].map(prep), base, '2026-11-03').panels[0].types[0].cells[hitSlot(16)].sure, true);
});
test('Anatomie hitu: čas a spolehlivost', () => {
  eq(hitSlot(0), 0); eq(hitSlot(5), 0); eq(hitSlot(6), 1); eq(hitSlot(23), 6); eq(hitSlot(null), -1);
  eq(hitLow(0, 0), 0); eq(hitLow(30, 30) > 0.7, true); eq(hitLow(3, 10) < 0.3, true);
});
test('Anatomie hitu: Simpsonův paradox nevytváří doporučení času', () => {
  const rows = [], add = (account, n, hits, hour) => {
    for (let i = 0; i < n; i++) {
      const day = ['2026-08-10', '2026-09-10', '2026-10-10'][i % 3];
      rows.push(post({account, published: day, publishedAt: `${day}T${hour}:00`, likes: i < hits ? 350 : 100, comments: 0}));
    }
  };
  add('A', 100, 40, '07'); add('A', 100, 40, '16');
  add('B', 50, 0, '07'); add('B', 950, 0, '16'); add('C', 50, 0, '07'); add('C', 950, 0, '16');
  const preparedRows = rows.map(prep), S = hitStats(preparedRows, baselines(preparedRows), '2026-11-03');
  const cell = S.panels[0].types[0].cells[hitSlot(7)];
  eq(cell.rate, 0.2); eq(cell.accs, 3); eq(cell.sure, false); eq(S.best.length, 0);
  ok(cell.adjustedLift < 1.02 && cell.adjustedLift > 0.98, 'po zohlednění účtu je násobek kolem 1');
});
test('Anatomie hitu: bez srovnávacího času není doporučení, placený obsah se nehodnotí', () => {
  const known = many(30, {likes: 100, comments: 0, published: '2026-10-10', publishedAt: '2026-10-10T07:00'}).map(prep);
  eq(hitStats(known, new Map([['A|Instagram', 10]]), '2026-11-03').best.length, 0);
  eq(hitStats(known.map((r) => ({...r, paid: null})), new Map([['A|Instagram', 10]]), '2026-11-03').n, 30);
  eq(hitStats(known.map((r) => ({...r, paid: true})), new Map([['A|Instagram', 10]]), '2026-11-03').n, 0);
  const c = hitContrast(known.map((r) => ({r, idx: 10})), 'photo', hitSlot(7), 100);
  eq(c.referenceN, 0); eq(c.screened, false);
});

const tagRow = (hit, tema, acc = 'A', extra = {}) => Object.assign({url: tema + hit + acc, net: 'Facebook', acc, radio: 'R', mt: 'photo', hit, tema, zab: 'humor', spou: 'zajímavost', cta: 'bez výzvy'}, extra);
const tagRows = (n, hit, tema, acc, extra) => Array.from({length: n}, () => tagRow(hit, tema, acc, extra));
test('Témata: poměr šancí se počítá uvnitř účtu, velký účet ho nezkreslí', () => {
  // Účet A má hodně hitů i hodně tagu X, uvnitř účtu ale tag s hitem nesouvisí; prostý poměr by ukázal silný rozdíl
  const rows = [...tagRows(40, 1, 'X', 'A'), ...tagRows(10, 1, 'Y', 'A'), ...tagRows(8, 0, 'X', 'A'), ...tagRows(2, 0, 'Y', 'A'),
    ...tagRows(2, 1, 'X', 'B'), ...tagRows(8, 1, 'Y', 'B'), ...tagRows(10, 0, 'X', 'B'), ...tagRows(40, 0, 'Y', 'B')];
  eq(Math.round(tagOdds(rows, (e) => e.tema === 'X').or * 100), 100);
  const t = tagStats(rows).dims[0].tags.find((x) => x.v === 'X');
  eq(t.hits, 42); eq(t.plain, 18); eq(t.sure, false);
});
test('Témata: spolehlivý rozdíl a málo dat', () => {
  const rows = [...tagRows(60, 1, 'X'), ...tagRows(20, 1, 'Y'), ...tagRows(20, 0, 'X'), ...tagRows(60, 0, 'Y'), ...tagRows(3, 1, 'Z'), ...tagRows(3, 0, 'Z')];
  const d = tagStats(rows).dims[0];
  eq(d.tags[0].v, 'X'); eq(d.tags[0].sure, true); eq(d.tags[0].lo > 1, true);
  eq(d.tags.some((t) => t.v === 'Z'), false); eq(d.few, 1);
  eq(tagOdds(tagRows(5, 1, 'X'), (e) => e.tema === 'X'), null);
});
test('Témata: výběr a matice stanic', () => {
  const rows = [tagRow(1, 'X', 'A', {radio: 'R', net: 'Facebook'}), tagRow(0, 'X', 'B', {radio: 'S', net: 'Instagram'})];
  eq(tagScope(rows, {station: 'S'}).length, 1); eq(tagScope(rows, {net: 'Facebook'}).length, 1); eq(tagScope(rows, {account: 'B'})[0].radio, 'S'); eq(tagScope(rows, {}).length, 2);
  const M = tagMatrix([...tagRows(25, 1, 'X'), ...tagRows(25, 0, 'Y'), ...tagRows(5, 1, 'Y')], 'tema');
  eq(M.st[0].n, 55);
  const x = M.rows.find((r) => r.v === 'X').cells[0], y = M.rows.find((r) => r.v === 'Y').cells[0];
  eq(x.rate, 1); eq(y.n, 30); eq(Math.round(y.rate * 100), 17);
  eq(tagMatrix(tagRows(5, 1, 'X'), 'tema').rows[0].cells[0].rate, null);
});
test('Témata: kombinace až od 30 příspěvků', () => {
  const rows = [...tagRows(20, 1, 'X', 'A', {zab: 'humor', spou: 'zákulisí'}), ...tagRows(10, 0, 'X', 'A', {zab: 'humor', spou: 'zákulisí'}), ...tagRows(29, 1, 'X', 'A', {zab: 'věcné', spou: 'zákulisí'})];
  const p = tagStats(rows).pairs;
  eq(p.length, 1); eq(p[0].n, 30); eq(p[0].hits, 20);
});

const sameBase = new Map(['A', 'B'].flatMap((a) => [[a + '|Facebook', 10], [a + '|Instagram', 10]]));
const samePost = (o) => prep(Object.assign({radio: 'R', account: 'A', platform: 'Facebook', mediaType: 'photo', paid: false, published: '2026-10-10', title: 'Dnes je krásný den a hrajeme vaše oblíbené písničky', likes: 10, comments: 0}, o));
test('Stejný obsah: klíč ignoruje háčky, velikost, emoji a hashtagy', () => {
  eq(sameKey('Příliš ŽLUŤOUČKÝ 😀 kůň #radio https://x.cz/a'), 'prilis zlutoucky kun');
  eq(sameKey('Ahoj\nsvete'), 'ahoj svete'); eq(sameKey(null), '');
});
test('Stejný obsah: vede síť s aspoň dvojnásobným výkonem proti svému obvyklému', () => {
  const s = sameStats([samePost({likes: 10}), samePost({platform: 'Instagram', likes: 40})], sameBase, '2026-11-03');
  eq(s.n, 1); eq(s.all.ig, 1); eq(s.all.fb, 0); eq(s.ig.length, 1);
  const e = sameStats([samePost({likes: 10}), samePost({platform: 'Instagram', likes: 15})], sameBase, '2026-11-03');
  eq(e.all.even, 1);
  const small = sameStats([samePost({likes: 1}), samePost({platform: 'Instagram', likes: 10})], sameBase, '2026-11-03');
  eq(small.all.ig, 0); eq(small.all.even, 1);  // 10× obvyklého, ale jen 10 interakcí
  const z = sameStats([samePost({likes: 0}), samePost({platform: 'Instagram', likes: 0})], sameBase, '2026-11-03');
  eq(z.all.even, 1);
});
test('Stejný obsah: víc účtů jedné sítě nerozhoduje, bere se medián', () => {
  const s = sameStats([samePost({likes: 200}), samePost({account: 'B', likes: 10}), samePost({account: 'B', likes: 10, published: '2026-10-11'}), samePost({platform: 'Instagram', likes: 30})], sameBase, '2026-11-03');
  eq(s.n, 1); eq(s.all.ig, 1);
});
test('Stejný obsah: jiná stanice, velký odstup, krátký text a čerstvý příspěvek se nepárují', () => {
  const ig = {platform: 'Instagram'};
  eq(sameStats([samePost({}), samePost({...ig, radio: 'S'})], sameBase, '2026-11-03').n, 0);
  eq(sameStats([samePost({}), samePost({...ig, published: '2026-10-18'})], sameBase, '2026-11-03').n, 0);
  eq(sameStats([samePost({}), samePost({...ig, published: '2026-10-17'})], sameBase, '2026-11-03').n, 1);
  eq(sameStats([samePost({title: 'Krátký text'}), samePost({...ig, title: 'Krátký text'})], sameBase, '2026-11-03').n, 0);
  eq(sameStats([samePost({published: '2026-11-03'}), samePost({...ig, published: '2026-11-03'})], sameBase, '2026-11-03').n, 0);
});

const kvBase = new Map([['A|Facebook', 10]]);
const kvPost = (published, likes) => prep({radio: 'R', account: 'A', platform: 'Facebook', mediaType: 'photo', paid: false, published, title: 'X', likes, comments: 0});
test('Kalendář: pondělí je první den, medián dne a součty', () => {
  eq(kvDow('2026-11-02'), 0); eq(kvDow('2026-11-08'), 6);
  const s = kvStats([kvPost('2026-10-14', 10), kvPost('2026-10-14', 30), kvPost('2026-10-14', 50), kvPost('2026-10-20', 20)], kvBase, '2026-11-03');
  const d = s.days[0];
  eq(d.posts, 3); eq(d.inter, 90); eq(d.idx, 3); eq(d.rows[0].likes, 50);
  eq(s.days[1].idx, null); eq(s.days[1].rated, 1);  // jeden příspěvek den neurčí
  eq(s.weeks[0].from, '2026-10-12'); eq(s.weeks[0].days[0], null); eq(s.weeks[0].days[2].date, '2026-10-14');
  eq(s.weeks[s.weeks.length - 1].from, '2026-11-02'); eq(s.weeks[s.weeks.length - 1].days[2], null);
  eq(s.max.posts, 3); eq(s.max.inter, 90);
});
test('Kalendář: den bez příspěvků je prázdný, čerstvý příspěvek se do výkonu nepočítá', () => {
  const s = kvStats([kvPost('2026-11-02', 10), kvPost('2026-11-02', 10), kvPost('2026-11-02', 10), kvPost('2026-10-30', 10)], kvBase, '2026-11-03');
  eq(s.days[1].posts, 3); eq(s.days[1].idx, null);
  const empty = s.weeks[0].days.find((d) => d && d.date === '2026-10-31');
  eq(empty.posts, 0);
  eq(kvStats([], kvBase, '2026-11-03').days.length, 0);
  const cut = kvStats([kvPost('2026-11-02', 10), kvPost('2026-11-03', 10)], kvBase, '2026-11-03', '2026-11-02');
  eq(cut.days.length, 1, 'neúplný den exportu se nekreslí'); eq(cut.weeks[cut.weeks.length - 1].days[1], null);
});

const rkPost = (account, published, likes, platform = 'Facebook') => prep({radio: 'R', account, platform, mediaType: 'photo', published, title: 'X', likes, comments: 0});
const rkWeek = (account, published, likes, n = 3) => Array.from({length: n}, () => rkPost(account, published, likes));
test('Vývoj pořadí: pořadí po týdnech, změna proti 4 týdnům', () => {
  const day = '2026-11-03', now = addDays(day, -1), ago = addDays(day, -29);
  const s = rankStats([...rkWeek('A', now, 10), ...rkWeek('B', now, 30), ...rkWeek('A', ago, 30), ...rkWeek('B', ago, 10)], day, 'inter');
  eq(s.ends.length, 12); eq(s.ends[11], day);
  eq(s.lines.map((a) => a.account).join(), 'B,A');
  eq(s.lines[0].ranks[11], 1); eq(s.lines[0].ranks[7], 2);
  eq(s.up[0].account, 'B'); eq(s.up[0].d, 1); eq(s.down[0].account, 'A'); eq(s.down[0].d, -1);
});
test('Vývoj pořadí: málo příspěvků se neřadí, běžný příspěvek je medián', () => {
  const day = '2026-11-03', now = addDays(day, -1);
  const s = rankStats([...rkWeek('A', now, 100, 2), ...rkWeek('B', now, 5)], day, 'inter');
  eq(s.ranked, 1); eq(s.lines[0].account, 'B');
  const m = rankStats([rkPost('A', now, 1), rkPost('A', now, 2), rkPost('A', now, 90), ...rkWeek('B', now, 5)], day, 'med');
  eq(m.lines[0].account, 'B'); eq(m.lines[1].vals[11], 2);
  eq(rankStats([], day, 'inter').lines.length, 0);
});
test('Vývoj pořadí: stejný název účtu na dvou sítích jsou dva účty', () => {
  const day = '2026-11-03', now = addDays(day, -1);
  const rows = [...rkWeek('A', now, 5), ...[1, 2, 3].map(() => rkPost('A', now, 9, 'Instagram'))];
  eq(rankStats(rows, day, 'inter').ranked, 2);
});

test('retence: model z délky a průměrné doby, plocha pod křivkou je průměrná doba', () => {
  const yt = (o) => prep(post(Object.assign({platform: 'YouTube', mediaType: 'long', views: 100}, o)));
  const m = retModel(yt({durationS: 300, avgWatchS: 120}));
  eq(m.cls, 'avg');
  let s = 0; const n = 20000; for (let i = 0; i < n; i++) s += m.at((i + 0.5) * 300 / n) * 300 / n;
  eq(Math.abs(s - 120) < 0.01, true, 'plocha ' + s);
  eq(m.at(0), 1); eq(m.end > 0 && m.end < 1, true);
  eq(retModel(prep(post({mediaType: 'photo'}))), null, 'fotka nemá retenci');
  eq(retModel(yt({avgWatchS: 120})).cls, 'none', 'bez délky');
  eq(retModel(yt({durationS: 300})).cls, 'none', 'bez průměrné doby');
  eq(retModel(yt({durationS: 3, avgWatchS: 1})).cls, 'none', 'video do 3 s');
  eq(retModel(yt({durationS: 20, avgWatchS: 25})).cls, 'odd', 'smyčky: průměr delší než video');
  eq(retModel(yt({durationS: 20, avgWatchS: 19.99})).cls, 'avg');
});

test('retence: dvoufázový model s mírou přeskočení odpovídá referenčnímu vstupu návrhu', () => {
  const ig = (o) => prep(post(Object.assign({platform: 'Instagram', mediaType: 'reel', views: 100}, o)));
  const m = retModel(ig({durationS: 30, avgWatchS: 12, skipRate: 0.35}));
  eq(m.cls, 'basic');
  eq(Math.abs(m.a - 0.1435943054) < 1e-8, true, 'alfa ' + m.a);
  eq(Math.abs(m.k - 0.0506658585) < 1e-8, true, 'lambda ' + m.k);
  eq(Math.abs(m.at(3) - 0.65) < 1e-9, true); eq(Math.abs(m.end - 0.1655) < 5e-5, true, 'konec ' + m.end);
  let s = 0; const n = 30000; for (let i = 0; i < n; i++) s += m.at((i + 0.5) * 30 / n) * 30 / n;
  eq(Math.abs(s - 12) < 0.01, true, 'plocha ' + s);
  eq(retModel(ig({durationS: 30, avgWatchS: 12})).cls, 'avg', 'bez přeskočení jednofázový model');
  eq(retModel(ig({durationS: 30, avgWatchS: 25, skipRate: 0.6})).cls, 'odd', 'průměr neslučitelný s přeskočením');
  eq(retModel(ig({durationS: 30, avgWatchS: 1, skipRate: 0.1})).cls, 'odd', 'průměr kratší než první fáze');
  eq(retModel(ig({durationS: 30, avgWatchS: 5, skipRate: 1})).cls, 'none', 'přeskočeno vše');
  eq(retModel(ig({})).cls, 'none'); eq(retModel(ig({})).fix.includes('Míra přeskočení'), true, 'radí, co doplnit');
  eq(retModel(prep(post({platform: 'Facebook', mediaType: 'reel', views: 10, avgWatchS: 5}))).fix.includes('Délka (s)'), true);
});

test('retence: rozřazení videí podle sítě a formátu, filtr seznamu podle třídy', () => {
  const rows = [post({platform: 'YouTube', mediaType: 'short', views: 9, durationS: 30, avgWatchS: 10}), post({platform: 'YouTube', mediaType: 'short', views: 9}),
    post({platform: 'Instagram', mediaType: 'reel', views: 9, durationS: 30, avgWatchS: 12, skipRate: 0.35}), post({platform: 'Facebook', mediaType: 'reel', views: 9, avgWatchS: 4}),
    post({mediaType: 'photo'})].map(prep);
  const sm = retSummary(rows);
  eq(sm.length, 3);
  const yt = sm.find((x) => x.platform === 'YouTube');
  eq([yt.n, yt.avg, yt.none, yt.basic], [2, 1, 1, 0]);
  eq(sm.find((x) => x.platform === 'Instagram').basic, 1); eq(sm.find((x) => x.platform === 'Facebook').none, 1);
  const c = contentList(rows, new Map(), '2026-11-05', 'video', 'new', '', 'none');
  eq(c.list.length, 2); eq(c.ret.cls, 'none');
  eq(contentList(rows, new Map(), '2026-11-05', 'photo', 'new', '', 'none').ret, null, 'mimo videa se neřadí');
});

test('karta formátu: poměry jen ze známých čísel, obvykle ze stejného formátu účtu', () => {
  const rows = [post({likes: 8, comments: 2, saves: 5, shares: 1, reach: 100, views: 150}), post({likes: 4, comments: 0, saves: 1, shares: 0, reach: 100, views: 120}),
    post({mediaType: 'carousel', likes: 50, comments: 0, saves: 50, shares: 0, reach: 100})].map(prep);
  const c = fmtCard(rows[0], rows);
  eq(c.peers, 1, 'carousel není stejný formát');
  eq(c.tiles.includes('Uložení na dosah'), true); eq(c.tiles.includes('obvykle 1'), true);
  const fb = prep(post({platform: 'Facebook', mediaType: 'link', reach: null, likes: 3, comments: 1, shares: null, linkClicks: 6}));
  const f = fmtCard(fb, [fb]);
  eq(f.tiles.includes('Prokliky na dosah'), false, 'bez dosahu se poměr na dosah nevykreslí');
  eq(f.tiles.includes('Prokliky ze všech akcí'), true);
  const reel = (o) => prep(post(Object.assign({mediaType: 'reel'}, o)));
  eq(fmtCard(reel({}), []).miss.includes('doplňková tabulka'), true, 'bez doby sledování nápověda');
  eq(fmtCard(reel({avgWatchS: 9, skipRate: 0.2, durationS: 20}), []).miss, '', 'vyplněná data nápovědu nepotřebují');
  eq(fmtCard(reel({platform: 'Facebook', durationS: 20}), []).miss, '');
});

test('náhledy: jen obrázky jako data URI, jinak karta bez obrázku', () => {
  setThumbs({status: 'ok', data: [{url: 'https://y/1', img: 'data:image/jpeg;base64,AAAA'}, {url: 'https://y/2', img: 'javascript:alert(1)'}, {url: 'https://y/3', img: 'https://cizi.cz/a.jpg'}]});
  eq(previewHtml(prep(post({url: 'https://y/1'}))).includes('<img'), true);
  eq(previewHtml(prep(post({url: 'https://y/2'}))).includes('<img'), false);
  eq(previewHtml(prep(post({url: 'https://y/3'}))).includes('<img'), false);
  eq(previewHtml(prep(post({url: 'https://y/9', platform: 'Instagram'}))).includes('Náhled'), true);
  eq(previewHtml(prep(post({url: 'https://y/9', platform: 'Instagram'}))).includes('doplňková tabulka'), true);
  setThumbs({status: 'ok', data: [{url: '#', vypadlo: 3, od: '2026-10-20'}, {url: 'https://y/1', img: 'data:image/jpeg;base64,AAAA'}]});
  eq(previewHtml(prep(post({url: 'https://y/8', published: '2026-10-01'}))).includes('nevešel'), true, 'starší než zkrácená sada');
  eq(previewHtml(prep(post({url: 'https://y/8', published: '2026-10-25'}))).includes('nevešel'), false);
  eq(previewHtml(prep(post({url: 'https://y/1'}))).includes('<img'), true, 'řádek „#“ nevadí');
  setThumbs(null);
  eq(previewHtml(prep(post({url: 'https://y/1'}))).includes('<img'), false);
  eq(previewHtml(prep(post({url: 'https://y/8', published: '2026-10-01'}))).includes('nevešel'), false);
});

test('experimenty: verdikt B proti A až od minimálního N dozrálých příspěvků, rozptyl a referenční skupina', () => {
  let u = 0;
  const p = (date, shares, o) => prep(post(Object.assign({url: 'https://x/' + (++u), mediaType: 'carousel', published: date, publishedAt: date + 'T10:00', reach: 100, shares}, o)));
  const A = [p('2026-10-20', 5), p('2026-10-21', 6), p('2026-10-22', 7)], B = [p('2026-10-20', 10), p('2026-10-21', 12), p('2026-10-22', 14)];
  const ref = Array.from({length: 10}, (_, i) => p('2026-10-1' + (i % 9), 8));
  const all = A.concat(B, ref), keys = (rs) => rs.map((r) => r.key);
  const e = {account: 'A', platform: 'Instagram', mt: A[0].mt, goal: 'discovery', dist: 'organic', metric: 'shareRate', a: keys(A), b: keys(B), status: 'open', aLabel: 'Oznámení', bLabel: 'Otázka'};
  let ev = evalExp(e, all, '2026-11-03');
  eq(ev.status, 'due'); eq(ev.verdict.res, 'win', 'B je test, vyšší medián B = WIN'); eq([ev.A.med, ev.B.med], [0.06, 0.12]); eq(ev.verdict.d, 1);
  eq([ev.ref.n, ev.ref.med], [10, 0.08]); eq([ev.B.sp.min, ev.B.sp.max, ev.B.sp.q1, ev.B.sp.q3], [0.1, 0.14, 0.11, 0.13]); eq(ev.cov, 1); eq(ev.weak, false);
  eq(reasonText(e, ev).includes('N 10'), true);
  eq(evalExp(Object.assign({}, e, {a: keys(B), b: keys(A)}), all, '2026-11-03').verdict.res, 'fail');
  eq(evalExp(e, all.slice(0, 15), '2026-11-03').ref.med, null, 'referenční skupina pod 10 příspěvků medián nemá');
  ev = evalExp(Object.assign({}, e, {b: keys(B).slice(0, 2)}), all, '2026-11-03');
  eq(ev.verdict, null, 'N < 3 bez verdiktu'); eq(ev.status, 'run'); eq(ev.need, 1);
  eq(evalExp(Object.assign({}, e, {minN: 4}), all, '2026-11-03').verdict, null, 'vlastní minimální N');
  ev = evalExp(e, all, '2026-10-27');
  eq(ev.verdict, null, 'mladší než 7 dní nedozrály'); eq(ev.readyOn, '2026-10-29'); eq(ev.need, 0);
  const B2 = [p('2026-10-20', 5.2), p('2026-10-21', 6.3), p('2026-10-22', 7.1)];
  eq(evalExp(Object.assign({}, e, {b: keys(B2)}), all.concat(B2), '2026-11-03').verdict.res, 'neutral', 'rozdíl pod 10 %');
  const vid = p('2026-10-20', 50, {mediaType: 'reel'}), paid = p('2026-10-20', 50, {paid: true});
  ev = evalExp(Object.assign({}, e, {a: keys(A).concat([vid.key, paid.key, A[0].key])}), all.concat([vid, paid]), '2026-11-03');
  eq(ev.A.wrong, 2, 'video ani placený do organického testu carouselu nejdou'); eq(ev.A.keys.length, 5, 'stejný příspěvek se nezdvojí'); eq(ev.verdict, null);
  eq(evalExp(Object.assign({}, e, {dist: 'paid'}), all, '2026-11-03').A.wrong, 3, 'placený test bere jen placené');
  const noShare = [p('2026-10-20', null), p('2026-10-21', null)];
  ev = evalExp(Object.assign({}, e, {a: keys(A).concat(keys(noShare))}), all.concat(noShare), '2026-11-03');
  eq(ev.weak, true, 'coverage pod 80 % = slabá data'); eq(ev.A.vals.length, 3, 'N/A se nepočítá jako 0');
  eq(evalExp(Object.assign({}, e, {metric: 'inter'}), all, '2026-11-03').problems[0], 'Primární metrika není v povoleném seznamu.');
  eq(evalExp(Object.assign({}, e, {status: 'closed'}), all, '2026-11-03').status, 'closed');
});

test('experimenty: povolený seznam metrik podle sítě, formátu a cíle a dostupnost v archivu', () => {
  let u = 0;
  const p = (o) => prep(post(Object.assign({url: 'https://y/' + (++u), shares: 1, saves: 1}, o)));
  const rows = [p({}), p({}), p({mediaType: 'reel', views: 200}), p({platform: 'Facebook', reach: null, shares: 2}), p({platform: 'Facebook', reach: null, shares: null})];
  const cov = coverage(rows), ig = rows[0].mt;
  eq(allowedFor('Instagram', ig, 'discovery').keys, ['shareRate']); eq(allowedFor('Instagram', ig, 'attention').keys, ['saveRate']);
  eq(allowedFor('Instagram', ig, 'traffic').keys.length, 0, 'IG fotka nemá klikatelný odkaz'); eq(allowedFor('Instagram', ig, 'signup').why.includes('odkaz'), true);
  eq(allowedFor('Instagram', 'reel', 'discovery').keys, ['shareRate', 'shareRateViews']); eq(allowedFor('Instagram', 'story', 'discovery').keys.length, 0);
  eq(allowedFor('Facebook', 'photo', 'attention').keys, ['commentRate'], 'Facebook nemá Saves'); eq(allowedFor('Facebook', 'long', 'attention').keys, ['hold1m']);
  eq(Object.values(ALLOWED).every((pl) => Object.values(pl).every((g) => Object.values(g).every((c) => typeof c === 'string' || !c.some((k) => ['carouselDepth', 'distribution', 'sends', 'search', 'retention', 'fbSaves', 'thruplay'].includes(k))))), true);
  const mo = metricOptions(cov, 'Instagram', ig, 'discovery');
  eq([mo.list[0].met.k, mo.list[0].ok], ['shareRate', true]);
  const fb = metricOptions(cov, 'Facebook', 'photo', 'discovery');
  eq(fb.list[0].ok, false, 'Facebook bez dosahu: N/A'); eq(fb.list[0].why.includes('dosah jen u 0 %'), true);
  eq(metricOptions(cov, 'Instagram', 'reel', 'attention').list[0].ok, false, 'IG Reels bez doby sledování: Attention Rate N/A');
  eq(secondaryOptions(cov, 'Instagram', ig, 'shareRate').map((x) => x.met.k), ['saveRate', 'commentRate']);
  eq(secondaryOptions(cov, 'Facebook', 'photo', 'shareRate').some((x) => x.met.k === 'saveRate'), false, 'Save Rate jen Instagram');
});

test('experimenty: kontrola formuláře a uzavření verdiktu', () => {
  let u = 0;
  const p = (date) => prep(post({url: 'https://z/' + (++u), published: date, publishedAt: date + 'T10:00', shares: 2, saves: 1}));
  const rows = [p('2026-10-20'), p('2026-10-21')], cov = coverage(rows), ig = rows[0].mt;
  const d = {title: 'T', hyp: 'H', acc: 'A|Instagram', mt: ig, goal: 'discovery', metric: 'shareRate', secondary: ['saveRate'], owner: 'Jana', minN: '', due: '2026-12-07', utm: '', a: [rows[0].key], b: [rows[1].key]};
  eq(draftErr(d, cov, rows), '');
  eq(draftErr(Object.assign({}, d, {hyp: ' '}), cov, rows), 'Doplňte hypotézu.');
  eq(draftErr(Object.assign({}, d, {goal: 'traffic'}), cov, rows).startsWith('Pro tuto kombinaci Meta neposkytuje měřitelnou primární metriku'), true);
  eq(draftErr(Object.assign({}, d, {metric: 'saveRate'}), cov, rows).startsWith('Meta tuto metriku neposkytuje'), true, 'Save Rate není povolená pro Objevování');
  eq(draftErr(Object.assign({}, d, {secondary: ['saveRate', 'commentRate', 'watch']}), cov, rows), 'Sekundární metriky: nejvýš 2 z povoleného seznamu.');
  eq(draftErr(Object.assign({}, d, {owner: ''}), cov, rows), 'Doplňte vlastníka testu.');
  eq(draftErr(Object.assign({}, d, {minN: '2'}), cov, rows), 'Minimální N je aspoň 3.');
  eq(draftErr(Object.assign({}, d, {due: '2026-10-25'}), cov, rows).startsWith('Termín verdiktu je nejdřív'), true);
  eq(draftErr(Object.assign({}, d, {b: [rows[0].key]}), cov, rows), 'Příspěvek nemůže být v obou variantách.');
  const reel = [prep(post({url: 'https://z/r', mediaType: 'reel', reach: 100, clicks: 3}))], rc = coverage(reel);
  eq(draftErr(Object.assign({}, d, {mt: 'reel', goal: 'signup', metric: 'ctrReg', secondary: [], a: [], b: []}), rc, reel).includes('N/A'), true, 'registrace z webu dashboard nemá');
  const ev = {verdict: {res: 'win', d: 0.2}, minN: 3, ref: {med: 0.1}, A: {need: 0}, B: {need: 0}};
  const c = {result: 'win', reasonKey: 'shareHigh', note: '', next: 'Zařadit do playbooku: 3× týdně carousel s otázkou.'};
  eq(closeErr(c, ev, 'Instagram'), '');
  eq(closeErr(c, Object.assign({}, ev, {verdict: null}), 'Instagram').includes('prodloužit sběr'), true, 'při N < min jen prodloužení');
  eq(closeErr(Object.assign({}, c, {reasonKey: 'saveHigh'}), ev, 'Facebook'), 'Vyberte důvod z povoleného seznamu.', 'Save Rate důvod jen u IG');
  eq(closeErr(Object.assign({}, c, {reasonKey: 'other'}), ev, 'Instagram'), 'U důvodu „Jiný“ doplňte text z dat.');
  eq(closeErr(Object.assign({}, c, {note: 'asi shadowban'}), ev, 'Instagram').startsWith('Shadowban'), true);
  eq(closeErr(Object.assign({}, c, {next: 'Nahradit variantou C: [popis].'}), ev, 'Instagram'), 'Další krok má nevyplněné místo v hranatých závorkách.');
  eq(nextTemplate({mt: 'carousel', bLabel: 'Otázka', metric: 'shareRate', platform: 'Instagram'}, ev, 'win', '2026-11-30').startsWith('Zařadit do playbooku: 3× týdně Carousel s variantou „Otázka“'), true);
  const closed = {id: 'x1', status: 'closed', result: 'fail', metric: 'shareRate', platform: 'Instagram', mt: 'carousel', aLabel: 'A1', bLabel: 'B1', closed: '2026-08-01', stats: {a: 0.1, b: 0.05, na: 3, nb: 3, d: -0.5}};
  const L = learnings([closed, {id: 'x2', status: 'open'}], '2026-11-30');
  eq(L.length, 1); eq(L[0].expired, true, 'poznatek platí 90 dní'); eq(L[0].text.startsWith('„B1“ má nižší Share Rate'), true);
  const st = strip([{e: closed, ev: {status: 'closed'}}, {e: {created: '2026-11-25'}, ev: {status: 'due'}}], '2026-11-30');
  eq([st.due, st.fail, st.velocity], [1, 0, 0.25], 'uzavřené před víc než 30 dny se do Prohráno nepočítá');
});

// Navigace (balík B): Zpět, Zavřít na místo původu, paměť výběru účtu, mezipaměť modelu
test('navigace: Zpět vrací předchozí místo i s posunem, Zavřít detailu vede na místo původu', () => {
  navStack = []; navLast = null; navBack = null; navY = null;
  const at = (o) => Object.assign({page: 'prehled', sub: 'kpi', post: '', rep: '', exp: '', station: '', net: '', account: '', accFrom: '', period: '7'}, o);
  navY0 = 0; navTrack(at({}));
  navY0 = 640; navTrack(at({sub: 'top5'}));
  navY0 = 1200; navTrack(at({page: 'obsah', sub: 'detail', post: 'u1'}));
  navY0 = 0; navTrack(at({page: 'obsah', sub: 'detail', post: 'u1'}));
  eq(navStack.map((e) => [e.nav.sub, e.y]), [['kpi', 640], ['top5', 1200]], 'obnovení dat bez změny místa nic nepřidá');
  navY0 = 300; navTrack(at({page: 'obsah', sub: 'detail', post: 'u2'}));
  eq(navStack.length, 3);
  navClose();
  eq([PARAMS.page, PARAMS.sub, PARAMS.post], ['prehled', 'top5', ''], 'Zavřít přeskočí předchozí detail a vrátí se na Nejlepší příspěvky');
  navTrack(at({sub: 'top5'}));
  eq(navStack.length, 1); eq(navY, 1200, 'posun stránky z doby odchodu');
  navY = null; navGo(0); navTrack(at({}));
  eq([navStack.length, navY, PARAMS.sub], [0, 640, 'kpi']);
  navY = null; PARAMS = {}; navClose();
  eq([PARAMS.post, PARAMS.sub], ['', 'list'], 'bez historie Zavřít vede na seznam příspěvků');
  for (let i = 0; i < 40; i++) navTrack(at({period: String(i)}));
  eq(navStack.length, NAV_MAX);
  eq(navLabel(at({sub: 'top5'}), at({page: 'obsah', sub: 'detail'})), 'Přehled · Nejlepší příspěvky');
  eq(navLabel(at({station: 'Fajn rádio', net: 'Instagram'}), at({})), 'Fajn rádio · Instagram');
  eq(navLabel(at({period: '30'}), at({})), 'předchozí období');
});
test('výběr účtu: zrušení vrátí stanici a síť z doby před výběrem', () => {
  PARAMS = {station: 'Hitrádio', net: ''};
  setP({station: 'Fajn rádio', net: 'Instagram', account: 'fajnradio'});
  eq(PARAMS.accFrom, 'Hitrádio|');
  setP({station: 'Fajn rádio', net: 'Facebook', account: 'Fajn rádio FB'});
  eq(PARAMS.accFrom, 'Hitrádio|', 'přepnutí na jiný účet paměť nechá');
  setP({account: ''});
  eq([PARAMS.station, PARAMS.net, PARAMS.account, PARAMS.accFrom], ['Hitrádio', '', '', '']);
  PARAMS = {};
  setP({station: 'A', net: 'Instagram', account: 'a1'}); eq(PARAMS.accFrom, '|');
  setP({account: ''}); eq([PARAMS.station, PARAMS.net], ['', ''], 'z celé skupiny zpět na celou skupinu');
  setP({station: 'A', net: 'Instagram', account: 'a1'}); setP({station: 'B', account: ''});
  eq([PARAMS.station, PARAMS.accFrom], ['B', ''], 'přímá volba stanice paměť smaže');
  PARAMS = {station: 'A', net: 'Instagram', account: 'a1'}; setP({account: ''});
  eq([PARAMS.station, PARAMS.net, PARAMS.account], ['A', 'Instagram', ''], 'bez paměti stanice a síť zůstanou');
  eq(accBackTo({accFrom: '|Instagram'}), 'celou skupinu · Instagram'); eq(accBackTo({accFrom: ''}), '');
});
test('model se přepočítá jen při změně dat nebo filtrů, ne při změně stránky', () => {
  modelCache = [];
  const rows = many(12, {likes: 10, comments: 0}), acc = [];
  const a = modelFor(rows, acc, P({page: 'prehled'})), b = modelFor(rows, acc, P({page: 'obsah', sub: 'list', metric: 'views', vmet: 'reach'}));
  ok(a === b, 'změna stránky a metriky grafu použije stejný model'); eq(b.page, 'obsah');
  ok(modelFor(rows, acc, P({station: 'A'})) !== a, 'změna stanice přepočítá');
  ok(modelFor(rows.slice(), acc, P({page: 'prehled'})) !== a, 'nová data přepočítají');
  eq(modelFor(rows, acc, P({page: 'prehled'})).page, 'prehled');
  const read = [...new Set((model.toString().match(/\bp\.[a-zA-Z]+/g) || []).map((x) => x.slice(2)))];
  eq(read.filter((k) => k !== 'page' && !MODEL_KEYS.includes(k)), [], 'každý parametr, který model čte, je v klíči mezipaměti');
});
test('Čas publikace: dny v týdnu stejným oknem a metodou jako mapa, stará stránka Nejlepší časy vede sem', () => {
  const days = ['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30', '2026-04-06', '2026-04-13', '2026-04-20', '2026-04-27', '2026-05-04'];
  const base = ['2026-03-03', '2026-04-07', '2026-05-05'].flatMap((d) => many(12, {likes: 10, comments: 0, published: d, publishedAt: d + 'T09:00'}));
  const strong = days.flatMap((d) => many(2, {likes: 30, comments: 0, published: d, publishedAt: d + 'T19:30'}));
  const rs = base.concat(strong).map(prep), b = baselines(rs);
  const d = dowGrid(rs, b), h = timeGrid(rs, b, 1, () => 0);
  eq(d.length, 7); eq(d[0].idx, h[0][0].med); eq([d[0].n, d[0].days, d[0].sure], [h[0][0].n, h[0][0].days, h[0][0].sure]);
  eq(d[0].sure, true, 'pondělí: převaha dnů nad 1×'); eq(d[1].sure, false);
  const m = model(base.concat(strong), [], P({period: '7'}));
  eq(m.an.dow[0].n, 20, 'dny v týdnu berou celé okno dat, ne jen zvolené období');
  PARAMS = {page: 'analytika', sub: 'times'}; eq([params().page, params().sub], ['prehled', 'heat']);
  PARAMS = {page: 'analytika', sub: 'tags'}; eq([params().page, params().sub], ['analytika', 'tags']);
});
test('Nejlepší příspěvky: jediný seznam se záložkami, Upozornění a postřeh jen odkazují', () => {
  const el = {}, byId = document.getElementById;
  document.getElementById = (id) => (el[id] = el[id] || {innerHTML: '', textContent: ''});
  try {
    const r = (t) => ({key: t, title: t, account: 'A', platform: 'Facebook', mt: 'photo', date: '2026-11-01', inter: 10});
    const m = {top: [{r: r('Hit'), idx: 9}, {r: r('Druhý'), idx: 3}], worst: [{r: r('Slabý'), idx: 0.1}], alerts: {rising: [{r: r('Nový'), idx: 4}], silent: [], weaker: [], fewer: []}, counts: {evaluated: 40}, period: {span: 'za 7 dní'}, hasPrev: true};
    renderTop(m, 'best'); const t = el['rn-top5'].innerHTML;
    ok(t.indexOf('Hit') > 0 && t.indexOf('Druhý') > 0 && t.indexOf('Slabý') < 0, 'Nejlepší = m.top');
    ok(el['rn-f-tps'].innerHTML.indexOf('Rozjíždí se (1)') > 0, 'záložka Rozjíždí se ukazuje počet');
    renderTop(m, 'worst'); ok(el['rn-top5'].innerHTML.indexOf('Slabý') > 0 && el['rn-top5'].innerHTML.indexOf('rn-down') > 0, 'Nejslabší = m.worst');
    renderTop(m, 'rise'); ok(el['rn-top5'].innerHTML.indexOf('Nový') > 0, 'Rozjíždí se = m.alerts.rising');
    ok(el['rn-top5-sub'].textContent.indexOf('bez ohledu na zvolené období') > 0);
    renderTop(m, 'nic'); ok(el['rn-f-tps'].innerHTML.indexOf('data-v="best" aria-pressed="true"') > 0, 'neznámá záložka = Nejlepší');
    renderTop(Object.assign({}, m, {alerts: {rising: []}}), 'rise'); ok(el['rn-top5'].innerHTML.indexOf('nic nad 3×') > 0, 'prázdná záložka');
    renderAlerts(m); const al = el['rn-alerts'].innerHTML;
    ok(al.indexOf('Nový') < 0, 'Upozornění příspěvky nevypisuje');
    ok(al.indexOf('1 příspěvek z posledních 3 dní nad 3× obvyklého, nejvíc 4,0×.') > 0 && al.indexOf('rise') > 0, 'počet a odkaz na záložku');
  } finally { document.getElementById = byId; }
  const rows = many(20, {likes: 10, published: '2026-10-20', publishedAt: '2026-10-20T10:00'}).concat([post({likes: 80, published: '2026-10-27', publishedAt: '2026-10-27T10:00'})], many(3, {likes: 10, published: '2026-10-30', publishedAt: '2026-10-30T10:00'}));
  const mm = model(rows, [], P({period: '7'})), star = mm.insights.items.find((x) => x.ic === '★');
  ok(star && mm.top[0] && star.html.indexOf(mm.top[0].r.title.slice(0, 20)) > 0, 'postřeh Nejlepší příspěvek = první řádek seznamu');
  eq(star.go, {page: 'prehled', sub: 'top5', tps: 'best'}); ok(star.html.indexOf('data-go') < 0, 'odkaz není v textu (report ho nevypíše)');
  eq(params().tps, 'best');
});
test('Seznam příspěvků je jen v Obsahu: řazení Nejslabší, stará stránka Všechny příspěvky vede sem', () => {
  ok(CSORT.some(([k]) => k === 'worst'), 'Obsah umí řadit od nejslabšího');
  const rs = ['2026-10-20', '2026-10-21', '2026-10-22'].flatMap((d) => many(5, {published: d, publishedAt: d + 'T10:00'}, (i) => ({likes: 5 + i * 10}))).concat([post({likes: 1, published: '2026-11-04', publishedAt: '2026-11-04T10:00'})]).map(prep), b = baselines(rs);
  const w = contentList(rs, b, '2026-11-05', '', 'worst', '');
  eq(w.sort, 'worst'); ok(w.list.length && w.list.every((x) => !x.fresh && x.idx != null), 'bez čerstvých a nehodnocených');
  ok(w.list.every((x, i) => !i || w.list[i - 1].idx <= x.idx), 'od nejnižšího výkonu');
  eq(w.list[0].idx, Math.min(...w.list.map((x) => x.idx)), 'první je nejslabší');
  PARAMS = {page: 'prehled', sub: 'feed', station: 'A'}; eq([params().page, params().sub, params().station], ['obsah', 'list', 'A']);
  ok(!SUBS.prehled.some(([k]) => k === 'feed'), 'Přehled stránku nemá');
  setP({csort: 'worst'}); eq([PARAMS.page, PARAMS.sub, PARAMS.csort], ['obsah', 'list', 'worst'], 'první změna přepíše starou adresu na novou');
  PARAMS = {page: 'analytika', sub: 'times'}; setP({sub: 'kv'}); eq([params().page, params().sub], ['prehled', 'kv'], 'klik v Přehledu po přesměrování zůstane v Přehledu');
  PARAMS = {page: 'prehled', sub: 'kpi'}; setP({sub: 'top5'}); eq([PARAMS.page, PARAMS.sub], ['prehled', 'top5'], 'bez přesměrování se adresa nemění');
});
test('Typy obsahu po sítích jen v Přehledu: Analytika je bez typů a odkazuje sem', () => {
  ok(typeof renderATypes === 'undefined', 'graf typů v Analytice je pryč');
  const m = model(many(12, {}, (i) => ({mediaType: i % 2 ? 'photo' : 'reel', likes: 5 + i})), [], P());
  ok(m.types.length && m.types[0].types.every((t) => t.share != null && 'med' in t), 'Přehled · Typy obsahu: podíl a medián po sítích');
  ok(m.an.types.length, 'data pro report zůstávají');
  const card = analyticsCards(Object.assign({}, m, {bestType: {mt: 'reel', platform: 'Instagram', med: 2, n: 9}})).find((c) => c.lab === 'Nejsilnější formát');
  eq([card.page, card.sub], ['prehled', 'types'], 'karta formátu vede na Typy obsahu');
});
test('Souhrn podle sítí je jediná tabulka sítí: Nad obvyklým, filtr klikem, stará stránka Sítě vede sem', () => {
  const el = {}, byId = document.getElementById;
  document.getElementById = (id) => (el[id] = el[id] || {innerHTML: '', textContent: ''});
  try {
    const m = {period: {span: 'za 7 dní', vs: 'proti 7 dnům předtím'}, hasPrev: true, net: 'YouTube', reachNets: ['Instagram'],
      an: {nets: [{platform: 'Instagram', posts: 40, inter: 900, dInter: 0.1, small: false, views: null, reach: 5000, er: 0.18, erBasis: 'dosah', followers: null}, {platform: 'YouTube', posts: 5, inter: 90, dInter: null, small: true, views: 800, reach: null, er: null, erBasis: null, followers: null}]},
      netPerf: [{platform: 'Instagram', posts: 40, n: 36, hit: 0.61}, {platform: 'YouTube', posts: 5, n: 4, hit: 0.25}]};
    renderASum(m); const t = el['rn-a-sum'].innerHTML;
    ok(t.indexOf('Nad obvyklým') > 0 && t.indexOf('61,0 %') > 0 && t.indexOf('25,0 %') > 0, 'sloupec Nad obvyklým z netPerf');
    ok(/rn-up">61,0 %/.test(t) && /rn-d ">25,0 %/.test(t), 'malý vzorek bez barvy');
    ok(t.indexOf('data-set="net" data-v="Instagram"') > 0 && t.indexOf('data-set="net" data-v="" aria-current="true"') > 0, 'klik nastaví nebo zruší filtr sítě');
    ok(el['rn-a-sum-sub'].textContent.indexOf('Dosah má Instagram') > 0);
  } finally { document.getElementById = byId; }
  ok(!SUBS.analytika.some(([k]) => k === 'nets'), 'Analytika · Sítě je pryč');
  PARAMS = {page: 'analytika', sub: 'nets'}; eq([params().page, params().sub], ['analytika', 'sum']);
  ok(typeof renderANets === 'undefined');
});
test('Vývoj je rozšířený hlavní graf: Celkem je stejná řada jako velín, metrika je sdílená', () => {
  const rows = ['2026-10-06', '2026-10-13', '2026-10-20', '2026-10-27'].flatMap((d, w) => many(6, {published: d, publishedAt: d + 'T10:00'}, (i) => ({radio: i % 2 ? 'A' : 'B', account: i % 2 ? 'A' : 'B', likes: 4 + i + w, platform: i % 3 ? 'Instagram' : 'Facebook'})));
  const m = model(rows, [], P({period: '28'}));
  eq(m.trendAll.points.length, WEEKS);
  // Stejný součet, jaký dřív hlavní graf skládal z řad stanic (týden bez hodnot zůstane prázdný)
  const old = (i, k) => { const vs = m.trend.map((t) => t.points[i][k]).filter((v) => v != null); return vs.length ? sum(vs) : null; };
  m.trendAll.points.forEach((pt, i) => ['inter', 'posts', 'views'].forEach((k) => eq(pt[k] || null, old(i, k) || null, 'týden ' + i + ' ' + k)));
  const wk = m.trendAll.points.find((pt) => pt.posts), inWk = rows.map(prep).filter((r) => inRange(r, addDays(wk.from, -1), wk.to));
  eq(wk.med, median(inWk.map((r) => r.inter)), 'medián celku je medián všech příspěvků týdne');
  eq(params().split, 'total', 'Vývoj začíná pohledem Celkem');
  eq(Object.keys(METRICS).join(), 'inter,views,posts,med');
  PARAMS = {split: 'total'}; eq(model(rows, [], P({period: '28', split: 'total'})).split, 'stations', 'model a Listening dál dělí po stanicích');
});
test('Jak číst čísla: jedna stránka metodiky s kotvami, karty a Souhrn na ni odkazují', () => {
  ok(HOW_KEYS.length >= 10, 'karty mají odkazy na metodiku: ' + HOW_KEYS.join());
  HOW_KEYS.forEach((k) => ok(aboutName(k), 'kotva ' + k + ' na stránce metodiky existuje'));
  const keys = []; ABOUT.forEach(([k, , terms]) => { keys.push(k); terms.forEach(([tk]) => keys.push(tk)); });
  eq(new Set(keys).size, keys.length, 'kotvy jsou jedinečné'); ok(keys.indexOf('chybi') < 0, 'chybi patří jen seznamu chybějících dat');
  const el = {}, byId = document.getElementById;
  document.getElementById = (id) => (el[id] = el[id] || Object.assign(fakeEl(), {innerHTML: '', textContent: ''}));
  try {
    renderAbout({counts: {organic: 120, paid: 3, distributionUnknown: 7}});
    const b = el['rn-m-body'].innerHTML, toc = el['rn-m-toc'].innerHTML;
    ['vykon', 'prispevky', 'listening', 'reporty', 'chybi'].forEach((k) => ok(toc.indexOf('&quot;term&quot;:&quot;' + k + '&quot;') > 0, 'rozcestník ' + k));
    keys.forEach((k) => ok(b.indexOf('id="rn-m-' + k + '"') > 0, 'kotva ' + k));
    ok(b.indexOf('organických 120, placených 3 a s neznámou distribucí 7') > 0 && b.indexOf('může zahrnovat placenou podporu') > 0, 'počty placených a organických z výběru');
    renderAbout({counts: {organic: 5, paid: 0, distributionUnknown: 0}}); ok(el['rn-m-body'].innerHTML.indexOf('může zahrnovat placenou podporu') < 0, 'bez neznámé distribuce bez upozornění');
    ok(howBtn('hit').indexOf('aria-label="Jak číst: Nad obvyklým"') > 0, 'otazník má popis pojmu');
    const rows = many(20, {likes: 10, published: '2026-10-27', publishedAt: '2026-10-27T10:00'});
    renderKpis(model(rows, [], P({period: '7'})));
    const k = el['rn-kpis'].innerHTML;
    ok(k.indexOf('<details') < 0 && k.indexOf('&quot;term&quot;:&quot;period&quot;') > 0, 'Souhrn má místo bloku odkaz na Stav období');
    setData({content: rows}); dash.setParams({page: 'listening', sub: 'about', term: ''}); render();
    eq(el['rn-title'].textContent, 'Jak číst čísla', 'nadpis bez jména pohledu');
  } finally { document.getElementById = byId; }
  setP({sub: 'about', term: 'sent'}); eq(params().term, 'sent');
  setP({station: ''}); eq(params().term, 'sent', 'změna výběru kotvu nechá');
  setP({sub: 'kpi'}); eq(params().term, '', 'přechod na jinou stránku kotvu smaže');
  eq(navLabel({page: 'analytika', sub: 'about'}, {page: 'analytika', sub: 'kpi'}), 'Jak číst čísla');
});
test('Barvy: stanice, sítě a škála výkonu nesdílejí odstíny; typy obsahu jsou neutrální', () => {
  const nets = Object.values(NET_COL).map((c) => c.toLowerCase()), st = STATION_COL.map((c) => c.toLowerCase());
  eq(new Set(st).size, st.length, 'stanice mají různé barvy');
  st.forEach((c) => ok(nets.indexOf(c) < 0, 'barva stanice ' + c + ' není barva sítě'));
  const hex = (a) => '#' + a.map((x) => x.toString(16).padStart(2, '0')).join('');
  [hex(POS_RGB), hex(NEG_RGB)].forEach((c) => { ok(nets.indexOf(c) < 0 && st.indexOf(c) < 0, 'pól škály ' + c + ' není síť ani stanice'); });
  eq(heatColor(2), 'rgb(' + POS_RGB.join(',') + ')', '2× = plně nad obvyklým'); eq(heatColor(0.5), 'rgb(' + NEG_RGB.join(',') + ')', '0,5× = plně pod obvyklým');
  eq(heatColor(1), 'rgb(' + MID_RGB.join(',') + ')', '1× = běžná úroveň');
  MIX_TONE.forEach((c) => ok(nets.indexOf(c) < 0 && st.indexOf(c) < 0, 'tón typu obsahu je neutrální'));
  const el = {}, byId = document.getElementById;
  document.getElementById = (id) => (el[id] = el[id] || Object.assign(fakeEl(), {innerHTML: '', textContent: ''}));
  try {
    const rows = many(12, {radio: 'Hitrádio', account: 'Hitrádio Zlín', likes: 10, published: '2026-10-28', publishedAt: '2026-10-28T10:00'}).concat(many(12, {radio: 'Hitrádio', account: 'Hitrádio', likes: 20, published: '2026-10-28', publishedAt: '2026-10-28T11:00'}));
    const m = model(rows, [], P({period: '7', station: 'Hitrádio'}));
    renderShare(m);
    const sc = stCol(m, 'Hitrádio'), h = el['rn-share'].innerHTML;
    ok(m.shareKind !== 'stanice' && h.indexOf('color-mix(in srgb, ' + sc + ' 100%') > 0 && h.indexOf('color-mix(in srgb, ' + sc + ' 87%') > 0, 'účty stanice v barvě stanice, slabší tlumeněji');
    ok(el['rn-mix'].innerHTML.indexOf(MIX_TONE[0]) > 0, 'mix obsahu v neutrálních tónech');
  } finally { document.getElementById = byId; }
});
test('Typografie: velikosti písma jdou ze stupnice, nic pod 11 px', () => {
  const tok = {};
  STYLE_CSS.replace(/--fs-(\d+):\s*(\d+(?:\.\d+)?)px/g, (_, n, px) => { tok[n] = +px; return ''; });
  eq(Object.keys(tok).sort((a, b) => a - b).join(','), '11,12,13,14,16,20,24,32,44,60', 'stupnice');
  Object.keys(tok).forEach((n) => eq(tok[n], +n, 'token --fs-' + n + ' odpovídá názvu'));
  const sizes = STYLE_CSS.match(/font-size:\s*[^;}]+/g) || [];
  ok(sizes.length > 300, 'velikosti nalezeny');
  sizes.forEach((v) => { const m = /font-size:\s*(?:max\()?var\(--fs-(\d+)\)/.exec(v); ok(m && tok[m[1]], 'velikost ze stupnice: ' + v); });
  (STYLE_CSS.match(/font:[^;}]+/g) || []).forEach((v) => ok(!/\d+(?:\.\d+)?px/.test(v), 'zkratka font bez pevné velikosti: ' + v));
  ok(/\.rn small \{ font-size: max\(var\(--fs-11\)/.test(STYLE_CSS), 'small nejméně 11 px');
  const rep = (REP_CSS.match(/font-size:(\d+)px/g) || []).map((v) => +v.slice(10, -2));
  ok(rep.length > 10, 'report má velikosti');
  rep.forEach((v) => ok(tok[v] === v, 'report ze stupnice: ' + v + ' px'));
});
test('Mobil: ovládací prvky mají na dotyk aspoň 32 px, Kalendář výkonu jde po týdnech, názvy na dva řádky', () => {
  const i = STYLE_CSS.indexOf('@media (max-width: 900px), (pointer: coarse) {');
  ok(i > 0, 'blok dotykových cílů'); const blk = STYLE_CSS.slice(i, STYLE_CSS.indexOf('\n  }\n', i));
  ok(/\.rn-seg button, \.rn-nav button, \.rn-tw-chip,[^{]*\{ min-height: 32px; \}/.test(blk), 'přepínače a tlačítka 32 px');
  ok(/\.rn-golink, \.rn-tp-go[^{]*\{ padding-block: 8px; margin-block: -8px; \}/.test(blk), 'odkazy mají větší plochu bez posunu rozložení');
  ok(/\.rn-how::before \{ content: ""; position: absolute; inset: -8px; \}/.test(blk), 'otazník 32 × 32 px');
  ok(/\.rn-tnhit, \.rn-tw-hit, \.rn-cbn-hit \{ r: 16px; \}/.test(blk), 'body grafů s větším zásahem');
  ok(/\.rn-kv \{ display: grid; grid-template-columns: 22px repeat\(var\(--kvw\)/.test(STYLE_CSS), 'kalendář: sloupec = týden');
  ok(/@media \(max-width: 700px\) \{ \.rn-kv \{ grid-auto-flow: column; grid-template-columns: 30px repeat\(7, minmax\(0, 44px\)\); grid-template-rows: auto repeat\(var\(--kvw\), auto\); \} \}/.test(STYLE_CSS), 'kalendář na úzké obrazovce: řádek = týden');
  const j = STYLE_CSS.lastIndexOf('@media (max-width: 600px) {'), m = STYLE_CSS.slice(j, STYLE_CSS.indexOf('\n  }\n', j));
  ['.rn-pmrow b', '.rn-ctext b', '.rn-nc-rows span', '.rn-dsrow .rn-rname b'].forEach((s) => ok(m.indexOf(s) > 0, 'dva řádky: ' + s));
  ok(m.indexOf('-webkit-line-clamp: 2') > 0, 'nejvýš dva řádky');
  const map = twMapSvg([{name: 'A', stage: 'seed', emergence: 50, confidence: 50, creators: 1}], 800);
  const hit = /<circle class="rn-tw-hit"[^>]* r="([\d.]+)"\/>/.exec(map); ok(hit && +hit[1] >= 12, 'bod mapy trendů má zásahový kruh aspoň 12');
  ok(twScatterSvg([{i: 0, x: 1, y: 3, r: 1, col: 'red', label: 'a', tip: 'a'}], {xMax: 7, xLab: 'x', yLab: 'y', xFmt: String, yFmt: String, aria: 'a'}, 800).indexOf('class="rn-tw-hit"') > 0, 'bod bodového grafu má zásahový kruh');
});
test('Kontrast: text splňuje 4,5 : 1 na kartách, zvýrazněném podkladu i v buňkách škály', () => {
  const tok = {}; STYLE_CSS.slice(0, STYLE_CSS.indexOf('}')).replace(/--([\w-]+):\s*(#[0-9a-f]{6})/gi, (_, k, v) => { tok[k] = v; return ''; });
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), mixc = (a, b, p) => a.map((x, i) => x * p + b[i] * (1 - p));
  const cr = (a, b) => contrast(rgb(tok[a]), typeof b === 'string' ? rgb(tok[b]) : b);
  ['panel', 'raised', 'bg', 'deep'].forEach((b) => ok(cr('muted', b) >= 4.5, '--muted na --' + b + ': ' + cr('muted', b).toFixed(2)));
  ['panel', 'raised', 'bg'].forEach((b) => ok(cr('bad-text', b) >= 4.5, '--bad-text na --' + b));
  ok(cr('bg', 'bad') >= 4.5, 'tmavý text na červeném odznaku'); ok(/\.rn-badge \{[^}]*color: var\(--bg\)/.test(STYLE_CSS), 'odznak s tmavým textem');
  ok(/\.rn-al-down \{ --c: var\(--bad-text\); \}/.test(STYLE_CSS) && /li\[data-tone="down"\]::before \{ color: var\(--bad-text\); \}/.test(STYLE_CSS), 'červený text je --bad-text');
  ok(/\.rn-v-code \{[^}]*background: color-mix\(in srgb, var\(--code, var\(--cyan\)\) 90%, var\(--panel\)\)/.test(STYLE_CSS), 'kód karty 90 % barvy kontextu');
  ['cyan', 'muted', 'ok', 'bad-text', 'warn'].forEach((k) => ok(contrast(rgb(tok.bg), mixc(rgb(tok[k]), rgb(tok.panel), 0.9)) >= 4.5, 'tmavý text na kódu v barvě --' + k));
  ok(!/\.rn-hub > h3, \.rn-hubmap > h2 \{[^}]*color/.test(STYLE_CSS), 'nadpis rozcestníku nepřebíjí tmavý text štítku');
  eq(tok.neg.toLowerCase(), '#a04a96'); eq(NEG_RGB.join(), rgb(tok.neg).join(), '--neg a NEG_RGB jsou stejná barva');
  let worst = 99;
  for (let k = -24; k <= 24; k++) { const v = 2 ** (k / 12), c = heatRgb(v), ink = heatInk(v) === 'var(--bg)' ? INK_DARK : INK_LIGHT, other = ink === INK_DARK ? INK_LIGHT : INK_DARK;
    ok(contrast(c, ink) >= contrast(c, other), 'buňka ' + v.toFixed(2) + '×: zvolený text má vyšší kontrast'); worst = Math.min(worst, contrast(c, ink)); }
  ok(contrast(heatRgb(2), INK_DARK) >= 4.5 && contrast(heatRgb(0.5), INK_LIGHT) >= 4.5, 'oba konce škály 4,5 : 1');
  ok(worst >= 3.9, 'nejhorší buňka (kolem 1,5×) aspoň 3,9 : 1: ' + worst.toFixed(2));
  eq(heatInk(null), 'var(--fg)');
  const el = {}, byId = document.getElementById;
  document.getElementById = (id) => (el[id] = el[id] || Object.assign(fakeEl(), {innerHTML: '', textContent: ''}));
  try {
    const rows = many(12, {radio: 'Hitrádio', account: 'Hitrádio Zlín', likes: 10, published: '2026-10-28', publishedAt: '2026-10-28T10:00'}).concat(many(12, {radio: 'Hitrádio', account: 'Hitrádio', likes: 20, published: '2026-10-28', publishedAt: '2026-10-28T11:00'}));
    const m = model(rows, [], P({period: '7', station: 'Hitrádio'}));
    renderShare(m);
    const sc = stCol(m, 'Hitrádio'), h = el['rn-share'].innerHTML;
    eq(h.split('--cr:' + sc + ';').length - 1, 2, 'štítek pořadí účtu má plnou barvu stanice');
  } finally { document.getElementById = byId; }
});
