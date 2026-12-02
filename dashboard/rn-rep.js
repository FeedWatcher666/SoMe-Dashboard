// Reporty a export dat: šablony reportů, report na stránce i ke stažení (HTML), export CSV a uložení souboru.
// Samostatný soubor kvůli limitu 256 kB na rn.js. Běží po rn.js, pomůcky a výpočet reportu (reportData) má z globalThis.RN.
(function () {
  const {$, ago, cap, dLong, DOW, DOW_LONG, dShort, esc, fmtN, fmtPct, fmtPp, fmtRel, fmtX, indexOf, MT, NET_COL, nf, pctR, periodRange, REPORTS, reportPeriod, scopeTxt, stCol, toast} = globalThis.RN;

  // ---------- export ----------
  // CSV pro český Excel: středník, desetinná čárka, BOM kvůli diakritice
  const csvCell = (v) => {
    if (v == null) return '';
    if (typeof v === 'number') return String(Math.round(v * 1e4) / 1e4).replace('.', ',');
    const s = String(v);
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const toCsv = (head, rows) => '﻿' + [head].concat(rows).map((r) => r.map(csvCell).join(';')).join('\r\n');
  const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const scopeSlug = (m) => `${slug(m.account || m.station || 'skupina')}${m.net ? '-' + slug(m.net) : ''}-${m.from}_${m.to}`;
  function exportFile(kind, m, rep) {
    if (!m) return null;
    const tag = scopeSlug(m);
    if (kind === 'posts') {
      return {name: `radia-prispevky-${tag}.csv`, data: toCsv(['datum', 'cas', 'stanice', 'ucet', 'sit', 'typ', 'text', 'odkaz', 'interakce', 'reakce', 'komentare', 'sdileni', 'ulozeni', 'zhlednuti', 'dosah', 'vykon_proti_obvyklemu', 'hashtagy', 'distribuce'],
        m.cur.slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).map((r) => [r.date, r.time, r.radio, r.account, r.platform, MT[r.mt] || r.mt, r.title, r.url,
          r.inter, r.likes, r.comments, r.shares, r.saves, r.views, r.reach, indexOf(r, m.base), r.tags.join(' '), r.paid === false ? 'organická' : r.paid === true ? 'placená' : 'neznámá']))};
    }
    if (kind === 'pairs') {
      return {name: `radia-stanice-a-site-${tag}.csv`, data: toCsv(['stanice', 'sit', 'prispevky', 'prispevky_minule', 'interakce', 'interakce_minule', 'median_na_prispevek', 'median_minule', 'mira_interakce', 'zaklad_miry', 'sledujici'],
        m.table.map((t) => [t.radio, t.platform, t.posts, m.hasPrev ? t.postsPrev : null, t.inter, m.hasPrev ? t.interPrev : null, t.med, m.hasPrev ? t.medPrev : null, t.er, t.erBasis, t.followers]))};
    }
    if (kind === 'accts') {
      return {name: `radia-ucty-${tag}.csv`, data: toCsv(['stanice', 'ucet', 'sit', 'prispevky', 'prispevky_minule', 'interakce', 'median_na_prispevek', 'zmena_medianu', 'mira_interakce', 'zaklad_miry', 'posledni_prispevek', 'dni_od_posledniho', 'ztichly'],
        m.accts.map((a) => [a.radio, a.account, a.platform, a.posts, m.hasPrev ? a.postsPrev : null, a.inter, a.med, a.dmed, a.er, a.erBasis, a.last, a.silentDays, a.silent ? 'ano' : 'ne']))};
    }
    if (kind === 'report' && rep) return {name: `radia-report-${rep.id}-${scopeSlug(rep.m)}.html`, data: reportDoc(rep)};
    return null;
  }

  // ---------- vykreslení: reporty ----------
  // Styl reportu je společný pro stránku i stažený soubor; barvy dodá obal (--rp-*)
  const RP_CSS = `.rp{display:grid;gap:18px;color:var(--rp-fg);font-size:14px;line-height:1.45}
.rp *{box-sizing:border-box}.rp h2,.rp h3,.rp p{margin:0}
.rp-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px 20px;align-items:flex-start;border-bottom:2px solid var(--rp-acc);padding-bottom:12px}
.rp-head small{color:var(--rp-acc);font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:11px}
.rp-head h2{font-size:22px;margin:2px 0 4px}.rp-head p{color:var(--rp-fg2);font-size:13px}
.rp-actions{display:flex;flex-wrap:wrap;gap:8px}
.rp section{display:grid;gap:8px;break-inside:avoid}
.rp h3{font-size:13px;letter-spacing:.05em;text-transform:uppercase}
.rp-note{color:var(--rp-mute);font-size:12px}.rp-lead{font-size:15px}
.rp-kpis{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}
.rp-kpis>div{border:1px solid var(--rp-line);border-radius:10px;padding:10px 12px;display:grid;gap:2px;background:var(--rp-box)}
.rp-kpis span{font-size:11px;color:var(--rp-fg2);text-transform:uppercase;letter-spacing:.05em;font-weight:600}
.rp-kpis b{font-size:20px;font-variant-numeric:tabular-nums}
.rp em{font-style:normal;font-size:12px;color:var(--rp-mute)}.rp em.up{color:var(--rp-ok)}.rp em.down{color:var(--rp-bad)}
.rp-wrap{overflow-x:auto}
.rp-table{width:100%;border-collapse:collapse;font-size:12px}
.rp-table th{text-align:right;font-size:10px;letter-spacing:.05em;text-transform:uppercase;color:var(--rp-mute);padding:6px 8px;border-bottom:1px solid var(--rp-line);white-space:nowrap}
.rp-table td{text-align:right;padding:6px 8px;border-bottom:1px solid var(--rp-line);font-variant-numeric:tabular-nums;white-space:nowrap}
.rp-table th:first-child,.rp-table td:first-child,.rp-table td.l{text-align:left;white-space:normal}
.rp-bars{display:grid;gap:4px}
.rp-bars>div{display:grid;grid-template-columns:120px minmax(0,1fr) 150px;gap:10px;align-items:center;font-size:12px}
.rp-bars i{display:block;height:10px;border-radius:5px;background:var(--rp-box);overflow:hidden}
.rp-bars i b{display:block;height:100%;border-radius:0 5px 5px 0}
.rp-bars>div>span:last-child{text-align:right;color:var(--rp-fg2);font-variant-numeric:tabular-nums}
.rp-list{margin:0;padding-left:18px;display:grid;gap:4px}
.rp-posts{margin:0;padding-left:22px;display:grid;gap:6px}
.rp-posts small{display:block;color:var(--rp-mute);font-size:11px}.rp-posts a{color:inherit}
.rp-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--rp-fg2)}
.rp-legend span{display:inline-flex;align-items:center;gap:6px}.rp-legend i{width:10px;height:10px;border-radius:50%;display:inline-block}
.rp svg{max-width:100%;height:auto}.rp svg text{fill:var(--rp-fg2);font-size:11px}
.rp-foot{color:var(--rp-mute);font-size:11px;border-top:1px solid var(--rp-line);padding-top:8px}`;
  const RP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>';
  const DL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';

  function radarSvg(axes, items) {
    const W = 380, H = 300, cx = W / 2, cy = H / 2 + 4, R = 100, N = axes.length;
    const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / N, pt = (i, f) => [cx + Math.cos(ang(i)) * R * f, cy + Math.sin(ang(i)) * R * f], fx = (a) => a.map((v) => v.toFixed(1)).join(',');
    let g = '';
    [0.25, 0.5, 0.75, 1].forEach((f) => { g += `<polygon points="${axes.map((_, i) => fx(pt(i, f))).join(' ')}" fill="none" stroke="var(--rp-line)"/>`; });
    axes.forEach((label, i) => {
      const [x2, y2] = pt(i, 1), [lx, ly] = pt(i, 1.12), c = Math.cos(ang(i));
      g += `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--rp-line)"/><text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${Math.abs(c) < 0.2 ? 'middle' : c > 0 ? 'start' : 'end'}">${label}</text>`;
    });
    items.forEach((it) => { g += `<polygon points="${it.vals.map((v, i) => fx(pt(i, Math.max(0, Math.min(1, v || 0))))).join(' ')}" fill="${it.color}" fill-opacity=".12" stroke="${it.color}" stroke-width="2" stroke-linejoin="round"><title>${esc(it.title)}</title></polygon>`; });
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" role="img" aria-label="Radar výkonu sítí">${g}</svg>`;
  }

  function reportHtml(rep, inPage) {
    const m = rep.m, k = m.kpi, id = rep.id, na = '—';
    const em = (v, f) => (v == null ? '' : `<em class="${v > 0.005 ? 'up' : v < -0.005 ? 'down' : ''}">${f(v)}</em>`);
    const kpis = (list) => `<div class="rp-kpis">${list.map(([l, v, dv, f]) => `<div><span>${l}</span><b>${v}</b>${em(dv, f || fmtRel)}</div>`).join('')}</div>`;
    const sec = (t, body, note) => (body ? `<section><h3>${t}</h3>${note ? `<p class="rp-note">${note}</p>` : ''}${body}</section>` : '');
    const td = (c) => (c && typeof c === 'object' ? `<td class="l">${c.l}</td>` : `<td>${c}</td>`);
    const tbl = (head, rows) => (rows.length ? `<div class="rp-wrap"><table class="rp-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</tbody></table></div>` : '');
    const bars = (items) => { const max = Math.max(1e-9, ...items.map((x) => x.v || 0)); return items.length ? `<div class="rp-bars">${items.map((x) => `<div><span>${x.label}</span><i><b style="width:${Math.round(100 * (x.v || 0) / max)}%;background:${x.color}"></b></i><span>${x.txt}</span></div>`).join('')}</div>` : ''; };
    const posts = (list) => (list.length ? `<ol class="rp-posts">${list.map(({r, idx}) => `<li>${r.url ? `<a href="${esc(r.url)}">${esc(r.title)}</a>` : esc(r.title)}<small>${esc(r.account)} · ${esc(r.platform)} · ${esc(MT[r.mt] || r.mt || '')} · ${dShort(r.date)} · ${fmtN(r.inter)} interakcí${idx != null ? ` · ${fmtX(idx)} obvyklého` : ''}</small></li>`).join('')}</ol>` : '');
    const list = (items) => (items.length ? `<ul class="rp-list">${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');
    const dch = (v) => (v == null ? na : em(v, fmtRel));
    const main = kpis([['Příspěvky', nf.format(k.posts.v), k.posts.d], ['Interakce', fmtN(k.inter.v), k.inter.d], ['Běžný příspěvek', fmtN(k.med.v), k.med.d], ['Zhlédnutí', fmtN(k.views.v), k.views.d],
      ['Nad obvyklým', pctR(k.hit.v), k.hit.d, fmtPp], ['Aktivní účty', `${k.active.v} z ${k.active.of}`, null], ['Míra interakce podle dosahu', fmtPct(m.an.er.v), m.an.er.d, fmtPp]]);
    const G = m.group.filter((t) => t.posts);
    const groupT = G.length > 1 ? tbl(['Stanice', 'Interakce', 'Podíl', 'Změna', 'Příspěvky', 'Běžný příspěvek', 'Nad obvyklým', 'Aktivní účty'],
      G.map((t) => [`${t.rank}. ${esc(t.radio)}`, fmtN(t.inter), pctR(t.share), dch(t.dInter), nf.format(t.posts), fmtN(t.med), pctR(t.hit), `${t.active} z ${t.of}`])) : '';
    const shareBars = bars(G.map((t) => ({label: esc(t.radio), v: t.share, color: stCol(m, t.radio), txt: `${pctR(t.share)} · ${fmtN(t.inter)}`})));
    const erB = (n, b) => (n.er != null && n.erBasis === b ? fmtPct(n.er) : na);
    const netsT = tbl(['Síť', 'Sledující', 'Příspěvky', 'Interakce', 'Změna', 'Zhlédnutí', 'Dosah', 'Míra z dosahu', 'Míra ze zhlédnutí'],
      m.an.nets.map((n) => [esc(n.platform), fmtN(n.followers), nf.format(n.posts), fmtN(n.inter), dch(n.dInter), fmtN(n.views), fmtN(n.reach), erB(n, 'dosah'), erB(n, 'zhlédnutí')]));
    const story = `<p class="rp-lead">${m.insights.headline}</p>${list(m.insights.items.map((x) => x.html))}`, recs = list(rep.recs);
    const best = 'Podle výkonu proti obvyklému příspěvku stejného účtu.';
    let body = '';
    if (id === 'month') {
      body = sec('Hlavní čísla', main) + sec('Co se stalo', story) + sec('Stanice', groupT) + sec('Sítě', netsT) + sec('Nejlepší příspěvky', posts(m.top), best) + sec('Doporučení', recs);
    } else if (id === 'week') {
      const daily = bars(m.daily.map((d) => ({label: `${DOW[(new Date(d.date + 'T00:00:00Z').getUTCDay() + 6) % 7]} ${dShort(d.date)}`, v: d.inter, color: '#22b8cf', txt: `${fmtN(d.inter)} · ${d.posts} přísp.`})));
      const silent = tbl(['Účet', 'Síť', 'Stanice', 'Poslední příspěvek'], m.alerts.silent.map((a) => [esc(a.account), esc(a.platform), esc(a.radio), `${dShort(a.last)} (${ago(a.silentDays)})`]));
      body = sec('Hlavní čísla', main) + sec('Interakce po dnech', daily, 'Podle dne publikace; poslední dny ještě sbírají.') + sec('Co se stalo', story)
        + sec('Rozjíždí se', posts(m.alerts.rising.slice(0, 6)), 'Příspěvky z posledních 3 dní s aspoň 3× víc interakcemi, než je u účtu obvyklé.') + sec('Ztichlé účty', silent) + sec('Doporučení', recs);
    } else if (id === 'nets') {
      const N = m.an.nets.filter((n) => n.posts), perf = new Map(m.netPerf.map((x) => [x.platform, x]));
      const AX = [['Příspěvky', (n) => n.posts, (v) => nf.format(v)], ['Interakce', (n) => n.inter, fmtN], ['Běžný příspěvek', (n) => n.med, fmtN], ['Zhlédnutí', (n) => n.views, fmtN],
        ['Nad obvyklým', (n) => (perf.get(n.platform) || {}).hit, pctR], ['Sledující', (n) => n.followers, fmtN]];
      const max = AX.map(([, f]) => Math.max(0, ...N.map((n) => f(n) || 0)));
      const cmp = tbl(['Metrika'].concat(N.map((n) => esc(n.platform))), AX.map(([l, f, fm]) => [l].concat(N.map((n) => (f(n) == null ? na : fm(f(n))))))
        .concat(['dosah', 'zhlédnutí'].map((b) => [`Míra ${b === 'dosah' ? 'z dosahu' : 'ze zhlédnutí'}`].concat(N.map((n) => erB(n, b)))), [['Změna interakcí'].concat(N.map((n) => dch(n.dInter)))]));
      const radar = N.length > 1 ? radarSvg(AX.map(([l]) => l), N.map((n) => ({color: NET_COL[n.platform] || '#888', title: n.platform, vals: AX.map(([, f], i) => (max[i] ? (f(n) || 0) / max[i] : 0))})))
        + `<div class="rp-legend">${N.map((n) => `<span><i style="background:${NET_COL[n.platform] || '#888'}"></i>${esc(n.platform)}</span>`).join('')}</div>` : '';
      const types = tbl(['Typ'].concat(N.map((n) => esc(n.platform))), m.an.types.slice(0, 6).map((t) => [esc(MT[t.mt] || t.mt)].concat(N.map((n) => { const b = t.by.find((z) => z.platform === n.platform); return b && b.med != null ? `${fmtN(b.med)} <em>${b.n}×</em>` : na; }))));
      body = sec('Hlavní čísla', main) + sec('Metriky po sítích', cmp, 'Sledující jsou jeden snímek, zatím jen z Instagramu.') + sec('Radar výkonu', radar, 'Každá osa je poměr k nejlepší síti (okraj = nejlepší).')
        + sec('Typy obsahu po sítích', types, 'Medián interakcí na příspěvek; hodnota se ukáže při aspoň 3 příspěvcích.') + sec('Doporučení', recs);
    } else if (id === 'stations') {
      const extra = tbl(['Stanice', 'Nejsilnější síť', 'Nejlepší příspěvek'], G.map((t) => [esc(t.radio), t.bestNet ? `${esc(t.bestNet.platform)} (${fmtX(t.bestNet.medIdx)})` : na, {l: t.top ? `${esc(t.top.r.title)} <em>${fmtX(t.top.idx)}</em>` : na}]));
      body = sec('Pořadí stanic', groupT || '<p class="rp-note">Ve výběru je jen jedna stanice s příspěvky.</p>', `Interakce ${m.period.span}${m.net ? ' na síti ' + esc(m.net) : ''}.`) + sec('Podíl na interakcích', shareBars)
        + sec('Nejsilnější síť a nejlepší příspěvek', extra) + sec('Doporučení', recs);
    } else if (id === 'audit') {
      const types = tbl(['Typ', 'Příspěvky', 'Podíl', 'Medián interakcí', 'Výkon proti obvyklému'], m.typePerf.map((t) => [esc(MT[t.mt] || t.mt), nf.format(t.n), pctR(t.share), fmtN(t.med), fmtX(t.idx)]));
      const dow = bars(m.an.dow.map((d) => ({label: cap(DOW_LONG[d.dow]), v: d.idx, color: '#22b8cf', txt: `${fmtX(d.idx)} · ${nf.format(d.n)} přísp.`})));
      const slots = list(m.an.slots.map((s) => `<b>${cap(DOW_LONG[s.dow])} ${s.hour}:00–${s.hour + 1}:00</b>: ${fmtX(s.med)} proti stejnému účtu, typu a měsíci (${s.n} příspěvků, nad 1× v ${s.up} z ${s.days} dnů)`));
      const tags = tbl(['Hashtag', 'Použito', 'Medián interakcí', 'Výkon'], m.an.tags.slice(0, 10).map((t) => [`#${esc(t.tag)}`, `${t.n}×`, fmtN(t.med), fmtX(t.idx)]));
      body = sec('Hlavní čísla', main) + sec('Typy obsahu', types) + sec('Dny v týdnu', dow, 'Medián výkonu podle dne publikace za 120 dní proti příspěvkům stejného účtu, typu obsahu a měsíce.')
        + sec('Nejlepší časy publikace', slots || '<p class="rp-note">Žádná hodina po srovnání se stejným účtem, typem obsahu a měsícem spolehlivě nevyčnívá.</p>') + sec('Hashtagy', tags, `Hashtag má ${pctR(m.counts.cur ? m.an.tagged / m.counts.cur : null)} příspěvků období.`)
        + sec('Nejlepší příspěvky', posts(m.top), best) + sec('Nejslabší příspěvky', posts(m.worst), best) + sec('Doporučení', recs);
    } else {
      body = sec('Hlavní čísla', main) + sec('Co se stalo', story) + (G.length > 1 ? sec('Podíl stanic na interakcích', shareBars) : '')
        + sec('Doporučení', recs || '<p class="rp-note">Čísla období nenabízí žádné výrazné doporučení.</p>');
    }
    const when = m.period.kind === 'month' ? `${cap(m.period.label)} (${dShort(m.from)} – ${dLong(m.to)})` : `${dShort(m.from)} – ${dLong(m.to)} (${m.days} dní)`;
    const head = `<header class="rp-head"><div><small>Report · ${rep.kind}</small><h2>${rep.title}</h2><p>${esc(cap(scopeTxt(m)))} · ${esc(when)}${m.hasPrev ? ' · změny ' + esc(m.period.vs) : ''}</p></div>${inPage
      ? `<div class="rp-actions"><button type="button" class="rn-btn" data-export="report">${DL_ICON}Stáhnout report</button><button type="button" class="rn-btn rn-btn-ghost" data-set="rep" data-v="">Zavřít</button></div>` : ''}</header>`;
    const foot = `<p class="rp-foot">Rádia na sítích · data k ${dLong(m.dataDay)} · archiv příspěvků. Interakce = reakce a lajky + komentáře + sdílení + uložení. Výkon vynechává prokazatelně placené příspěvky, u neznámé distribuce není organika ověřená; měřítko je medián celého aktuálního výřezu, ne historický ani stejně starý snímek. Součty zahrnují všechny distribuce; organických ${m.counts.organic}, placených ${m.counts.paid}, distribuce neznámá ${m.counts.distributionUnknown}.${inPage ? ' Stažený report je stránka HTML; do PDF ji uložíte tiskem z prohlížeče.' : ' Do PDF: Soubor → Tisk → Uložit jako PDF.'}</p>`;
    return `<article class="rp">${head}${body}${foot}</article>`;
  }
  function reportDoc(rep) {
    return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(rep.title)} · ${esc(cap(scopeTxt(rep.m)))}</title><style>body{margin:0;padding:32px;background:#fff;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}.rp{--rp-fg:#111827;--rp-fg2:#374151;--rp-mute:#6b7280;--rp-line:#e5e7eb;--rp-box:#f3f4f6;--rp-ok:#15803d;--rp-bad:#b91c1c;--rp-acc:#d9590b;max-width:960px;margin:0 auto}@page{margin:14mm}@media print{body{padding:0}}${RP_CSS}</style></head><body>${reportHtml(rep, false)}</body></html>`;
  }

  function renderReports(m, rep) {
    const nl = document.querySelector('.rn-nav [data-v="doc"]');
    $('rn-r-sub').textContent = `Report se sestaví z dat dashboardu pro výběr ${scopeTxt(m)}. Měsíční výkon bere vybraný nebo poslední celý měsíc, týdenní souhrn posledních 7 dní, ostatní zvolené období. Reporty kampaní, konkurence a publika tu nejsou, protože k nim chybí data.`;
    $('rn-r-tpls').innerHTML = REPORTS.map(([id, title, kind, desc]) => {
      const on = rep && rep.id === id;
      return `<div class="rn-rtpl"${on ? ' aria-current="true"' : ''}><div class="rn-rtpl-head">${RP_ICON}<div><b>${title}</b><small>${kind}</small></div></div><p>${desc}</p>
        <span class="rn-rtpl-when">Období: ${esc(cap(periodRange(reportPeriod(id, m), m.endDay).label))}</span>
        <button type="button" class="rn-btn${on ? ' rn-btn-ghost' : ''}" data-set="rep" data-v="${on ? '' : id}">${on ? 'Zavřít report' : 'Sestavit'}</button></div>`;
    }).join('');
    if (nl) nl.hidden = !rep;
    $('rn-r-doc').innerHTML = rep ? `<style>${RP_CSS}</style>${reportHtml(rep, true)}` : '';
    $('rn-r-exp-sub').textContent = `Data ${m.period.span} (${dShort(m.from)} – ${dLong(m.to)}), ${scopeTxt(m)}. CSV má středník a desetinnou čárku, otevře se rovnou v českém Excelu.`;
    const ex = (kind, title, desc) => `<div class="rn-rtpl"><div class="rn-rtpl-head">${DL_ICON}<div><b>${title}</b><small>CSV</small></div></div><p>${desc}</p><button type="button" class="rn-btn rn-btn-ghost" data-export="${kind}">Stáhnout</button></div>`;
    $('rn-r-exp').innerHTML = [ex('posts', 'Příspěvky', `Každý příspěvek období (${nf.format(m.cur.length)}): metriky, výkon proti obvyklému, hashtagy a odkaz.`),
      ex('pairs', 'Stanice a sítě', `Tabulka stanice × síť (${nf.format(m.table.length)} řádků) se srovnáním s minulým obdobím.`),
      ex('accts', 'Účty', `Všechny účty ve výběru (${nf.format(m.accts.length)}) s rytmem publikace a posledním příspěvkem.`)].join('');
  }

  async function saveFile(f) {
    toast(`Připravuji ${f.name}…`);
    let dl = null;
    try { dl = typeof window !== 'undefined' && window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (err) { dl = null; }
    if (dl) {
      try { await dl.save({filename: f.name, data: f.data}); toast(`Uloženo: ${f.name}`); } catch (err) {
        const code = err && err.code;
        toast(code === 'declined' ? 'Stažení zrušeno.' : code === 'rate_limited' ? 'Už čeká jiný dotaz na uložení, zkuste to za chvíli.' : `Soubor se nepodařilo uložit (${code || 'chyba'}).`);
      }
      return;
    }
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([f.data], {type: f.name.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'text/html;charset=utf-8'}));
      a.download = f.name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast(`Stahuji ${f.name}. Když se nic nestáhne, prostředí dashboardu stahování nedovolilo.`);
    } catch (err) { toast('Stahování tady není dostupné.'); }
  }

  globalThis.RNREP = {renderReports, exportFile, saveFile, reportHtml, reportDoc, csvCell, toCsv, slug};
  // Stránka Reporty se mohla vykreslit dřív, než se tento soubor načetl
  const p = dash.params();
  if (p.page === 'reporty' && p.tool !== 'tw' && p.tool !== 'cb') globalThis.RN.render();
})();
