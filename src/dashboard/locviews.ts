// @ts-nocheck
/* eslint-disable */
/* =========================================================================
   LOCATION LOGINS: Reviews & Ratings, 3rd Party Delivery and Loyalty
   The shared tabs are built for comparing seven restaurants; with one restaurant they would be a table with a single row.
   For a location login these three tabs are drawn as one-restaurant pages instead: tiles, charts and "vs the Company" rows.
   Same figures as the shared tabs (same data, same sums); company totals come from BOOT.company (totals only).
   Admin and Client logins never reach this file's output.
   ========================================================================= */
import { BOOT, Chart, DATA, DONUT_COLS, LOCATIONS, MONTHS, PERIODS, css, grid, money, pct, pill, sum, varPct, view, weekLabels } from './core';
import { RW_COL, RW_INTEG, RW_ORDER, fr, ratingCard, rwRows, rwStats } from './reviews';
import { DASH, ezBy, tpExt, vsLW, vsLY, T_m0, T_ms, T_n, T_p1, WAIT_BAD, WAIT_GOOD, div, noEm, noOther, note, tpTable, vp } from './tpd';
import { LY_C, nfmt, pf1, rtnPill, usd0, usd2 } from './loyalty';
import { CHANNELS, donutLabels, renderRevenue } from './revenue';
import { render as renderShared } from './overview';
import { locCalc, locSel } from './location';
import { NEW_FROM, scoreLocations, scoreLocationsOld } from './scorecard';
import { withLeague, withPrevWeek } from './league';

// the company totals the one-store pages compare against: sent by the server to location logins; an owner (client) login already has every store's data, so they are added up here
function clientCompany() {
  const c = {}, R = DATA.reviews;
  if (R) {
    const sumRows = rows => { const m = new Map(); for (const r of rows || []) { const key = r[0] + '|' + r[2], t = m.get(key) ?? [r[0], 'All Locations', r[2], 0, 0, 0, 0, 0]; for (let i = 3; i < 8; i++) t[i] += r[i] || 0; m.set(key, t); } return [...m.values()]; };
    c.reviews = { so7_90: sumRows(R.so7_90), so30: sumRows(R.so30) };
  }
  const rows = Object.values(DATA.loyalty?.locations || {});
  if (rows.length) {
    const t = {}; rows.forEach(r => Object.entries(r).forEach(([k, v]) => { if (typeof v === 'number') t[k] = (t[k] || 0) + v; }));
    const prior = rows.reduce((s, d) => s + (d.salesVar == null ? 0 : d.sales / (1 + d.salesVar / 100)), 0);
    c.loyalty = { ...t, salesVar: prior ? ((t.sales || 0) / prior - 1) * 100 : null };
  }
  if (DATA.catering) c.catering = { total: DATA.catering.location?.total ?? null };
  return c;
}
const IS_CLIENT = BOOT.user?.role === 'client' || BOOT.user?.role === 'admin';   // owners, and the admin who wants to see what an owner sees
// A location-scoped manager with more than one store behaves like an owner over just their stores:
// the same header store-toggle ("All Locations" + each of their stores) and the same view-switching.
// (The GR Benchmark column still compares against the week's #1 store across every location.)
const OWNERISH = IS_CLIENT || (BOOT.user?.role === 'location' && LOCATIONS.length > 1);
const CO = BOOT.company || (IS_CLIENT ? clientCompany() : null);
const PUR = '#9f7cef', GREY = '#9ca3af';

// GR Benchmark: one store is compared against that week's #1-ranked scorecard location, not the company average.
// The #1 is found by scoring every store exactly as the Scorecard tab does. withLeague() runs the scoring on all
// stores' figures: for an owner/admin that is just their data, and for a location login it is BOOT.league (the
// all-stores figures the server already sends for the Scorecard). benchLookup() likewise reads the #1 store's own
// figures from the league. When the chosen store IS the #1, the benchmark is itself and every comparison reads equal.
// The label becomes "GR Benchmark" (or "All Locations" only when no store is scored yet).
function benchName() {
  const oldW = (DATA.weekly?.meta?.weekStart || '9') < NEW_FROM;
  const rows = withLeague(() => (oldW ? scoreLocationsOld : scoreLocations)(LOCATIONS));
  return rows.filter(r => r.score != null)[0]?.loc ?? null;
}
// read the benchmark store's own figures (from the league for a location login; a no-op for an owner): the fn must
// return a plain snapshot, because the league data is swapped back out as soon as withLeague returns.
const benchLook = fn => withLeague(fn);
const BLABEL = b => b ? 'GR Benchmark' : 'All Locations';
const STAR_COL = ['#86efac', '#bbf7d0', '#fde68a', '#fdba74', '#fca5a5'];        // 5 stars (green) ... 1 star (red)
const f2n = v => v == null ? 'NA' : v.toFixed(2);
const arrow = v => v == null ? '' : v >= 0 ? '▲' : '▼';
const chip = (t, tone) => `<span class="lc-chip ${tone}">${t}</span>`;
const varChip = (v, tail) => v == null ? chip('no LY', 'info') : chip(`${arrow(v)} ${pct(v)}${tail || ''}`, v >= 0 ? 'pos' : 'neg');
const delta2 = (d, tail) => d == null ? '' : chip(`${d >= 0 ? '▲ +' + d.toFixed(2) : '▼ (' + Math.abs(d).toFixed(2) + ')'}${tail || ''}`, d >= 0 ? 'pos' : 'neg');
const stars = r => `<span class="lc-stars" title="${r == null ? 'No rating' : r.toFixed(2) + ' out of 5 stars'}" style="--p:${r == null ? 0 : r / 5 * 100}%">★★★★★</span>`;
const tt = x => String(x).replace(/<.*?>/g, '').replace(/"/g, '&quot;');
const shortDate = iso => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

const charts = {};
function chart(id, cfg) {
  const el = document.getElementById(id); if (!el) return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(el, cfg);
}
function host(viewId) {
  const v = document.getElementById('view-' + viewId);
  v.classList.add('locmode');
  let h = v.querySelector(':scope > .lv');
  if (!h) { h = document.createElement('div'); h.className = 'lv'; v.appendChild(h); }
  return h;
}
const bar = (title, sub, right) => `<div class="lv-bar"><div><span class="eyebrow" style="margin:0">${title}</span><div class="muted-line" style="margin:2px 0 0">${sub}</div></div>${right || ''}</div>`;
const panel = (title, body, key) => `<section class="card panel"><div class="panel-h"><span class="t-title">${title}</span>${key ? `<span class="lc-key">${key}</span>` : ''}</div>${body}</section>`;
const tile = (k, v, extra) => `<div class="lc-tile"><div class="k">${k}</div><div class="v">${v}</div>${extra || ''}</div>`;
const wk = () => { const w = weekLabels(DATA.weekly?.meta?.weekStart); return `Week ${w.no} (${w.range})`; };

/** one row: this restaurant's bar against the company tick, value coloured by better / worse than the company */
function vsRow(label, v, c, fmt, best, opts = {}) {
  const nul = v == null || isNaN(v) || !isFinite(v), cn = c == null || isNaN(c) || !isFinite(c);
  const good = nul || cn ? null : (best === 'high' ? v >= c : v <= c), col = good == null ? '#9ca3af' : good ? '#86efac' : '#ef4444';
  const sc = opts.max || Math.max((c || 0) * 2, (v || 0) * 1.1, 0.001);
  const tip = tt(`${locSel}: ${nul ? '-' : fmt(v)}. All Locations: ${cn ? '-' : fmt(c)}`);
  return `<div class="lc-vr"><div class="lb">${label}${opts.hint ? `<small>${opts.hint}</small>` : ''}</div><div class="trk" title="${tip}"><div class="fill" style="left:0;width:${nul ? 0 : Math.min(100, Math.max(0, v) / sc * 100)}%;background:${PUR}"></div>${cn ? '' : `<b class="tick" style="left:${Math.min(100, Math.max(0, c) / sc * 100)}%"></b>`}</div><div class="val" style="color:${col}">${nul ? '-' : fmt(v)}</div><div class="co">All Locations ${cn ? '-' : fmt(c)}</div></div>`;
}
const vsKey = () => `<u class="a"></u>${locSel}<u class="co"></u>All Locations`;

/* =============================== REVIEWS & RATINGS =============================== */
// Same page structure as the shared Reviews tab: filter row, one KPI card per platform, table card, chart cards.
let rvDays = '7', rvMode = 'overall';
let ctSub = 'ops';   // store-view Catering sub-tab: 'ops' (outreach) or 'ezcater'
const RV_MODES = [['overall', 'Overall'], ['Google', 'Google'], ['Yelp', 'Yelp'], ['Uber Eats', 'Uber Eats'], ['DoorDash', 'DoorDash']];
const RV_WEEKS = { '7': 4, '30': 5, '90': 13 };
const LOC_COL = '#9f7cef', ALL_COL = 'rgba(209,213,219,0.7)';
const coRows = (days) => {
  const R = CO?.reviews || {};
  if (days === '30') return { cur: R.so30 || [], prev: null };
  const rows = R.so7_90 || [];
  if (days === '90') return { cur: rows, prev: null };
  const ws = [...new Set(rows.map(r => r[2]))].sort(), last = ws[ws.length - 1], pw = ws[ws.length - 2];
  return { cur: rows.filter(r => r[2] === last), prev: pw ? rows.filter(r => r[2] === pw) : null };
};
const starRating = rows => { const s = [0, 0, 0, 0, 0]; rows.forEach(r => { for (let i = 0; i < 5; i++) s[i] += r[3 + i]; }); const n = s.reduce((a, b) => a + b, 0); return n ? (5 * s[0] + 4 * s[1] + 3 * s[2] + 2 * s[3] + s[4]) / n : null; };
const kcard = (k, v, d) => `<div class="card kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
const dlBtn = (id, what) => `<button class="dl" title="Download ${what}"${id ? ` data-dl="${id}"` : ''}>⤓</button>`;
const chartCard = (title, id, right) => `<section class="card panel"><div class="panel-h"><h3>${title}</h3><span style="display:flex;gap:10px;align-items:center">${right || ''}${dlBtn(id, 'chart')}</span></div><div class="chartbox"><canvas id="${id}"></canvas></div></section>`;
const segHtml = (id, items, cur, attr) => `<div class="seg" id="${id}" style="margin:0">${items.map(([k, l]) => `<button ${attr}="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
function wireDownloads(h) {
  h.querySelectorAll('.dl[data-dl]').forEach(b => b.addEventListener('click', () => { const c = document.getElementById(b.dataset.dl), a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = b.dataset.dl + '.png'; a.click(); }));
}

function renderReviews() {
  const loc = locSel, h = host('reviews'), lw = rvDays === '7', D = { '7': '7 Days', '30': '30 Days', '90': '90 Days' }[rvDays];
  const connected = RW_ORDER.filter(p => (RW_INTEG[p] || []).includes(loc));
  rvMode = 'overall';   // one page with everything: no platform filter
  const overall = rvMode === 'overall', plats = overall ? connected : [rvMode];
  const bm = benchName(), COL = BLABEL(bm);
  const R = rwRows(rvDays), cur = R.cur.filter(r => r[1] === loc), prev = R.prev ? R.prev.filter(r => r[1] === loc) : null, C = coRows(rvDays);
  const bRev = bm ? benchLook(() => ({ cur: rwRows(rvDays).cur.filter(r => r[1] === bm), all: (DATA.reviews?.so7_90 || []).filter(r => r[1] === bm) })) : null;   // the #1 store's review rows (from the league for a location login)
  const Ccur = bm ? bRev.cur : C.cur;   // benchmark: the week's #1 store's rows for this window; else the company aggregate
  const delta = (a, b) => !lw ? '' : (a == null || b == null) ? '<span>- vs LW</span>' : `<span style="color:${a - b >= 0 ? '#16a34a' : '#dc2626'}">${a - b >= 0 ? '+' + (a - b).toFixed(2) : '(' + Math.abs(a - b).toFixed(2) + ')'} vs LW</span>`;
  const sub = (...p) => p.filter(Boolean).join('<br>');
  const platKpi = p => { const x = rwStats(cur, [p], loc), pv = prev ? rwStats(prev, [p], loc) : null, c = rwStats(Ccur, [p], null);   // rich card: rating + stars + "vs LW" (7 Days) + benchmark, and the star-distribution histogram
    return ratingCard(`${p} Rating (${D})`, x.rating, x.n, x.s, { showLw: lw, lwRating: pv?.rating ?? null, benchRating: c.rating, benchLabel: COL }); };
  const all = rwStats(cur, plats, loc), co = rwStats(Ccur, plats, null);
  const share = (a, n) => n ? (a / n * 100).toFixed(1) + '%' : '-';
  const kpis = overall ? plats.map(platKpi).join('') :
    platKpi(rvMode) +
    kcard('5-Star Reviews', all.s[0].toLocaleString('en-US'), sub(`${share(all.s[0], all.n)} of ${loc}'s reviews`, `${COL} ${share(co.s[0], co.n)}`)) +
    kcard('1 and 2 Star Reviews', String(all.s[3] + all.s[4]), sub(`${share(all.s[3] + all.s[4], all.n)} of ${loc}'s reviews`, `${COL} ${share(co.s[3] + co.s[4], co.n)}`));

  // table: one row per platform (Overall) or one row per week (single platform)
  const mineAll = (DATA.reviews?.so7_90 || []).filter(r => r[1] === loc), coAll = bm ? bRev.all : (CO?.reviews?.so7_90 || []);
  const weeks = [...new Set(mineAll.map(r => r[2]))].sort().slice(-RV_WEEKS[rvDays]);
  const starCells = s => s.map(v => `<td>${v}</td>`).join('');
  // RYG on the store's Google review count, 30 Days view only: >=35 green (good), <=14 red (bad), 15-34 amber (watch)
  const gCount = n => {
    if (rvDays !== '30' || n == null) return `${n}`;
    const [bg, fg] = n >= 35 ? ['#dcfce7', '#15803d'] : n <= 14 ? ['#fee2e2', '#b91c1c'] : ['#fef3c7', '#b45309'];
    return `<span style="display:inline-block;min-width:30px;padding:2px 9px;border-radius:999px;background:${bg};color:${fg};font-weight:600">${n}</span>`;
  };
  let head, body, title;
  if (overall) {
    title = `Reviews & Ratings by Platform (${D})`;
    head = `<tr><th>Platform</th><th># Reviews</th>${lw ? '<th>vs LW</th>' : ''}<th>5★</th><th>4★</th><th>3★</th><th>2★</th><th>1★</th><th>${loc} Rating</th><th>${COL} Rating</th></tr>`;
    const row = (name, x, pv, c, cls) => { const d = lw && x.rating != null && pv?.rating != null ? x.rating - pv.rating : null;
      return `<tr class="${cls || ''}"><td>${name}</td><td>${name === 'Google' ? gCount(x.n) : x.n}</td>${lw ? `<td>${d == null ? '-' : vp(d > 0 ? '+' + d.toFixed(2) : d < 0 ? '(' + Math.abs(d).toFixed(2) + ')' : d.toFixed(2), d > 0 ? 'pos' : d < 0 ? 'neg' : 'flat')}</td>` : ''}${starCells(x.s)}<td>${fr(x.rating)}</td><td>${f2n(c.rating)}</td></tr>`; };
    body = connected.map(p => row(p, rwStats(cur, [p], loc), prev ? rwStats(prev, [p], loc) : null, rwStats(Ccur, [p], null))).join('') + row('All Platforms', rwStats(cur, connected, loc), prev ? rwStats(prev, connected, loc) : null, rwStats(Ccur, connected, null), 'tot');
  } else {
    title = `${rvMode} Reviews by Week`;
    head = `<tr><th>Week</th><th># Reviews</th><th>5★</th><th>4★</th><th>3★</th><th>2★</th><th>1★</th><th>${loc} Rating</th><th>${COL} Rating</th></tr>`;
    body = [...weeks].reverse().map(w => { const x = rwStats(mineAll.filter(r => r[2] === w), [rvMode], loc), c = rwStats(coAll.filter(r => r[2] === w), [rvMode], null);
      return `<tr><td>${shortDate(w)}</td><td>${x.n}</td>${starCells(x.s)}<td>${fr(x.rating)}</td><td>${f2n(c.rating)}</td></tr>`; }).join('');
  }

  const showTrend = overall && rvDays !== '7';   // a trend needs more than the current week
  const trendCard = showTrend ? `<section class="card panel"><div class="panel-h"><h3>Rating Trend by Week (last ${RV_WEEKS[rvDays]} weeks)</h3>${dlBtn('lvRvTrend', 'chart')}</div><div class="chartbox"><canvas id="lvRvTrend"></canvas></div></section>` : '';
  h.innerHTML = `<div class="filters" style="justify-content:space-between"><span class="eyebrow" style="margin:0">Reviews · ${loc}</span><div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:flex-end">${segHtml('lvRvDays', [['7', '7 Days'], ['30', '30 Days'], ['90', '90 Days']], rvDays, 'data-d')}</div></div>` +
    `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(360px,1fr))">${kpis}</section>` +
    `<div class="ov-two">${chartCard(overall ? `Avg Rating by Platform (${D})` : `${rvMode} Avg Rating by Week`, 'lvRvAvg')}${chartCard(overall ? `Star Distribution by Platform (${D})` : `Star Distribution - ${rvMode} (${D})`, 'lvRvStars')}</div>` + trendCard +
    `<section class="card panel"><div class="panel-h"><span class="t-title">${title}</span>${dlBtn(null, 'table')}</div><div class="tablewrap"><table class="ctr"><thead>${head}</thead><tbody>${body}</tbody></table></div></section>` ;
  h.querySelector('#lvRvDays').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; rvDays = b.dataset.d; renderReviews(); });
  wireDownloads(h);

  const axes = (extra) => ({ y: { beginAtZero: true, grid: grid(), ticks: { color: css('--muted'), ...extra } }, x: { grid: grid(), ticks: { color: css('--muted') } } });
  const legend = { position: 'bottom', labels: { boxWidth: 36, boxHeight: 12, color: css('--muted') } };
  // average rating: this restaurant against all locations
  const avgLabels = overall ? plats : weeks.map(shortDate);
  const avgMine = overall ? plats.map(p => rwStats(cur, [p], loc).rating) : weeks.map(w => rwStats(mineAll.filter(r => r[2] === w), [rvMode], loc).rating);
  const avgAll = overall ? plats.map(p => rwStats(Ccur, [p], null).rating) : weeks.map(w => rwStats(coAll.filter(r => r[2] === w), [rvMode], null).rating);
  chart('lvRvAvg', { type: 'bar', data: { labels: avgLabels, datasets: [{ label: loc, data: avgMine, backgroundColor: LOC_COL, borderRadius: 4 }, { label: COL, data: avgAll, backgroundColor: ALL_COL, borderRadius: 4 }] },
    options: { maintainAspectRatio: false, plugins: { legend, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.parsed.y == null ? '-' : c.parsed.y.toFixed(2)}` } } }, scales: { x: axes().x, y: { min: 1, max: 5, grid: grid(), ticks: { color: css('--muted'), stepSize: 1 } } } } });
  // star distribution (counts)
  chart('lvRvStars', { type: 'bar', data: { labels: ['5 Star', '4 Star', '3 Star', '2 Star', '1 Star'], datasets: overall
      ? plats.map((p, i) => ({ label: p, backgroundColor: ['#9f7cef', 'rgba(209,213,219,0.7)', '#93c5fd', '#f9a8d4', '#86efac'][i % 5], borderRadius: 4, data: rwStats(cur, [p], loc).s }))
      : [{ label: loc, backgroundColor: LOC_COL, borderRadius: 4, data: rwStats(cur, plats, loc).s }] },
    options: { maintainAspectRatio: false, plugins: { legend }, scales: axes({ precision: 0 }) } });
  if (showTrend) {
    const mineW = weeks.map(w => starRating(mineAll.filter(r => r[2] === w && plats.includes(r[0])))), coW = weeks.map(w => starRating(coAll.filter(r => r[2] === w && plats.includes(r[0]))));
    const vals = [...mineW, ...coW].filter(v => v != null), lo = vals.length ? Math.max(1, Math.floor((Math.min(...vals) - 0.2) * 2) / 2) : 1;
    chart('lvRvTrend', { type: 'line', data: { labels: weeks.map(shortDate), datasets: [
      { label: loc, data: mineW, borderColor: LOC_COL, backgroundColor: LOC_COL, tension: .3, pointRadius: 4, borderWidth: 2.5, spanGaps: true },
      { label: COL, data: coW, borderColor: '#9ca3af', backgroundColor: '#9ca3af', tension: .3, pointRadius: 3, borderWidth: 2, spanGaps: true }] },
      options: { maintainAspectRatio: false, plugins: { legend, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.parsed.y == null ? '-' : c.parsed.y.toFixed(2)}` } } },
        scales: { y: { min: lo, max: 5, grid: grid(), ticks: { color: css('--muted'), stepSize: .5 } }, x: { grid: grid(), ticks: { color: css('--muted') } } } } });
  }
}

/* =============================== 3RD PARTY DELIVERY =============================== */
// Uber Eats is purple and DoorDash is blue on this whole page. Layout like the shared tabs: KPI cards, chart cards, table cards.
const UE_COL = '#9f7cef', DD_COL = '#93c5fd';
function renderTpdLoc() {
  const loc = locSel, h = host('tpd'), b = benchName(), c = locCalc(loc), co = b ? benchLook(() => locCalc(b)) : locCalc('All Locations'), COL = BLABEL(b), ue = c.ue, dd = c.dd;
  const sales = (ue.sales || 0) + (dd.sales || 0), orders = (ue.orders || 0) + (dd.orders || 0);
  const coSales = (co.ue.sales || 0) + (co.dd.sales || 0), aov = orders ? sales / orders : null;
  const coOrders = (co.ue.orders || 0) + (co.dd.orders || 0), coAov = coOrders ? coSales / coOrders : null;
  const dot = col => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${col};margin-right:6px"></span>`;
  const tot = sales || 1;
  // a purple / blue split line for any pair of Uber Eats / DoorDash values, with the values listed under it
  const split = (a, b, fmt) => { const t = (a || 0) + (b || 0) || 1; return `<div class="lc-split" style="margin:2px 0 8px"><i title="Uber Eats: ${fmt(a)}" style="width:${(a || 0) / t * 100}%;background:${UE_COL}"></i><i title="DoorDash: ${fmt(b)}" style="width:${(b || 0) / t * 100}%;background:${DD_COL}"></i></div>${dot(UE_COL)}Uber Eats ${fmt(a)}<br>${dot(DD_COL)}DoorDash ${fmt(b)}`; };
  // last week and last year of this restaurant's cards, as on the shared tabs: last week from the week before's upload, last year from the sales LY columns
  const PV = DATA.prev?.tpd, shRow = (tb, re) => { const i = tb ? tb.head.findIndex(x => re.test(x)) : -1, r = tb?.rows?.find(x => x[0] === loc), v = i >= 0 && r ? parseFloat(String(r[i]).replace(/[$,%\s]/g, '')) : NaN; return isNaN(v) ? null : v; };
  const pUe = tpExt(PV?.ue?.[loc] || {}), pDd = tpExt(PV?.dd?.[loc] || {});
  const lwOf = (u, d) => PV ? (u ?? 0) + (d ?? 0) : null;
  const lwSales = lwOf(shRow(PV?.sheet?.uePerf, /^total sales/i) ?? pUe.sales, pDd.sales), lwOrders = lwOf(shRow(PV?.sheet?.uePerf, /^order volume/i) ?? pUe.orders, pDd.orders);
  const lyUe = shRow(DATA.tpd?.sheet?.uePerf, /^sales ly$/i), lyDd = DATA.tpd?.dd?.[loc]?.salesLY ?? null, lySales = lyUe == null && lyDd == null ? null : (lyUe ?? 0) + (lyDd ?? 0);
  const cmpBox = x => `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--line)">${x}</div>`;   // the vs LW / vs LY lines sit apart from the Uber Eats / DoorDash split


  // table: this restaurant against all locations, side by side for each app; the restaurant's figure is green when better, red when worse
  const t = v => String(v).replace(/<.*?>/g, '');
  const wait = v => (v == null || isNaN(v)) ? '-' : t(T_ms(v)), pc = v => t(T_p1(v)), mon = v => v == null || isNaN(v) ? '-' : money(v), cnt = v => v == null || isNaN(v) ? '-' : nfmt(v), x2 = v => v == null || !isFinite(v) ? '-' : v.toFixed(2) + '×';
  const ok = v => v != null && !isNaN(v) && isFinite(v);
  const cell = (a, b, fmt, best) => ok(a) && ok(b) && best ? vp(fmt(a), (best === 'high' ? a >= b : a <= b) ? 'pos' : 'neg') : fmt(a);
  // one small table per app (3 columns each) instead of one wide 5-column table
  const allLoc = b ? locCalc('All Locations') : co;   // the all-stores totals for the "% of All Stores" row (co already is this when there is no benchmark)
  const rowsFor = (a, A, withRoas, total) => {
    const r = (label, key, fmt, best) => [label, cell(a[key], A[key], fmt, best), fmt(A[key])];
    const accM = ok(a.err) ? 100 - a.err : null, accA = ok(A.err) ? 100 - A.err : null;   // order accuracy = 100% - order error rate (higher is better)
    const accRow = ['Order Accuracy', accM == null ? '-' : cell(accM, accA, pc, 'high'), accA == null ? '-' : pc(accA)];
    const shM = ok(a.sales) && total ? a.sales / total * 100 : null, shA = ok(A.sales) && total ? A.sales / total * 100 : null;   // this store's share of the platform's all-stores sales
    const shareRow = ['% of All Stores', shM == null ? '-' : pc(shM), shA == null ? '-' : pc(shA)];
    return [r('Sales', 'sales', mon), shareRow, r('Orders', 'orders', cnt), r('Average Order', 'aov', mon, 'high'),
      r('Avoidable Wait', 'avoid', wait, 'low'), accRow, r('Store Uptime', 'up', pc, 'high'),
      ...(withRoas ? [r('Promo ROAS', 'promo', x2, 'high'), r('Sponsor ROAS', 'spons', x2, 'high')] : (ok(a.ads) ? [r('Ads ROAS', 'ads', x2, 'high')] : []))];
  };
  const table = `<div class="ov-two">${tpTable(`${dot(UE_COL)}Uber Eats: ${loc} vs ${COL}`, ['Metric', loc, COL], rowsFor(ue, co.ue, false, allLoc.ue.sales), null)}${tpTable(`${dot(DD_COL)}DoorDash: ${loc} vs ${COL}`, ['Metric', loc, COL], rowsFor(dd, co.dd, true, allLoc.dd.sales), null)}</div>`;

  const benchRow = v => `<div style="margin-top:2px">${COL} ${v}</div>`;   // the GR Benchmark line on a card
  // headline Sales / Orders / AOV are Uber Eats + DoorDash only; ezCater now lives on the Catering tab's ezCater sub-tab
  const salesAll = sales, ordersAll = orders, aovAll = aov;
  const lwSalesAll = lwSales, lwOrdersAll = lwOrders;
  const aovLW = lwOrdersAll ? lwSalesAll / lwOrdersAll : null;   // last week's average order, for the Average Order card's vs LW
  const wmean = parts => { const f = parts.filter(([v, n]) => v != null && isFinite(v) && n); const w = f.reduce((t, [, n]) => t + n, 0); return w ? f.reduce((t, [v, n]) => t + v * n, 0) / w : null; };   // weighted by order count
  const accOne = e => e == null || !isFinite(e) ? '-' : T_p1(100 - e);
  // avoidable wait, weighted by orders - Uber Eats and DoorDash only (ezCater has no wait data; noted in the card's info button)
  const avoidW = wmean([[ue.avoid, ue.orders], [dd.avoid, dd.orders]]);
  const wms = v => v == null || isNaN(v) ? '-' : T_ms(v);
  // Order Accuracy and Avoidable Wait, Uber Eats + DoorDash only, with the benchmark (COL) and the previous week for comparison
  const accUeDd = (() => { const e = wmean([[ue.err, ue.orders], [dd.err, dd.orders]]); return e == null ? null : 100 - e; })();
  const coAcc = (() => { const e = wmean([[co.ue.err, co.ue.orders], [co.dd.err, co.dd.orders]]); return e == null ? null : 100 - e; })();
  const coAvoid = wmean([[co.ue.avoid, co.ue.orders], [co.dd.avoid, co.dd.orders]]);
  const pw = withPrevWeek(() => locCalc(loc));   // this store's figures a week ago (null when there is no prior week)
  const lwAcc = pw ? (() => { const e = wmean([[pw.ue.err, pw.ue.orders], [pw.dd.err, pw.dd.orders]]); return e == null ? null : 100 - e; })() : null;
  const lwAvoid = pw ? wmean([[pw.ue.avoid, pw.ue.orders], [pw.dd.avoid, pw.dd.orders]]) : null;
  // vs-LW lines: accuracy is "higher is better" (green when up), avoidable wait is "lower is better" (green when down); negatives bracketed
  const accDelta = (cur, prev) => { if (!ok(cur) || !ok(prev)) return 'Var%: - vs LW'; const dv = cur - prev; return `Var: ${vp((dv < 0 ? `(${Math.abs(dv).toFixed(1)})` : dv.toFixed(1)) + ' pts', dv >= 0 ? 'pos' : 'neg')} vs LW`; };
  const waitDelta = (cur, prev) => { if (!ok(cur) || !ok(prev)) return 'Var: - vs LW'; const dv = cur - prev; return `Var: ${vp(dv < 0 ? `(${wms(Math.abs(dv))})` : wms(dv), dv <= 0 ? 'pos' : 'neg')} vs LW`; };
  const kpis = `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">
    ${kcard('Delivery App Sales', money(salesAll), split(ue.sales, dd.sales, money) + benchRow(money(coSales)) + cmpBox(vsLW('m', salesAll, lwSalesAll) + '<br>' + vsLY(salesAll, lySales)))}
    ${kcard('Orders', nfmt(ordersAll), split(ue.orders, dd.orders, nfmt) + benchRow(nfmt(coOrders)) + cmpBox(vsLW('n', ordersAll, lwOrdersAll)))}
    ${kcard('Average Order', money(aovAll), `${dot(UE_COL)}Uber Eats ${money(ue.aov)}<br>${dot(DD_COL)}DoorDash ${money(dd.aov)}<br>${COL} ${money(coAov)}` + cmpBox(vsLW('m', aovAll, aovLW)))}
    ${kcard('Order Accuracy', accUeDd == null ? '-' : T_p1(accUeDd), `${dot(UE_COL)}Uber Eats ${accOne(ue.err)}<br>${dot(DD_COL)}DoorDash ${accOne(dd.err)}<br>${COL} ${coAcc == null ? '-' : T_p1(coAcc)}` + cmpBox(accDelta(accUeDd, lwAcc)))}
    ${kcard('Avoidable Wait Time', wms(avoidW), `${dot(UE_COL)}Uber Eats ${wms(ue.avoid)}<br>${dot(DD_COL)}DoorDash ${wms(dd.avoid)}<br>${COL} ${wms(coAvoid)}` + cmpBox(waitDelta(avoidW, lwAvoid)))}
  </section>`;

  const tags = d => { const l = (d.top || '').split(',').map(x => x.trim()).filter(Boolean); return l.length ? `<div class="lc-tags" style="margin-top:0">${l.map(x => `<span class="lc-tag">${x}</span>`).join('')}</div>` : '<span class="mut" style="font-size:12px">No complaint themes this week</span>'; };
  const complaints = `<section class="card panel"><div class="panel-h"><span class="t-title">Top Complaints</span></div><div class="ov-two" style="margin:0">
    <div><div class="lv-h4" style="margin-top:0">${dot(UE_COL)}Uber Eats</div>${tags(ue)}</div><div><div class="lv-h4" style="margin-top:0">${dot(DD_COL)}DoorDash</div>${tags(dd)}</div></div></section>`;

  h.innerHTML = `<div class="filters" style="justify-content:space-between"><span class="eyebrow" style="margin:0">3rd Party Delivery · ${loc}</span></div>` + kpis +
    `<div class="ov-two">${chartCard('Sales by App', 'lvTpSales')}${chartCard('Orders by App', 'lvTpOrders')}</div>` + table + complaints;
  wireDownloads(h);

  const legend = { position: 'bottom', labels: { boxWidth: 36, boxHeight: 12, color: css('--muted') } };
  chart('lvTpSales', { type: 'bar', data: { labels: ['Sales'], datasets: [
    { label: 'Uber Eats', data: [ue.sales || 0], backgroundColor: UE_COL, borderRadius: 4 }, { label: 'DoorDash', data: [dd.sales || 0], backgroundColor: DD_COL, borderRadius: 4 }] },
    options: { maintainAspectRatio: false, plugins: { legend, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${money(c.parsed.y)}` } } },
      scales: { y: { beginAtZero: true, grid: grid(), ticks: { color: css('--muted'), callback: v => '$' + v.toLocaleString('en-US') } }, x: { grid: grid(), ticks: { color: css('--muted') } } } } });
  chart('lvTpOrders', { type: 'doughnut', plugins: [donutLabels], data: { labels: ['Uber Eats', 'DoorDash'], datasets: [{ data: [ue.orders || 0, dd.orders || 0], backgroundColor: DONUT_COLS.slice(0, 2), borderWidth: 2, borderColor: '#fff' }] },
    options: { maintainAspectRatio: false, cutout: '55%', plugins: { legend, tooltip: { callbacks: { label: c => `${c.label}: ${c.parsed} orders` } } } } });
}

/* =============================== LOYALTY =============================== */
// App is purple and Web is blue, as on the shared Loyalty tab. Layout like the shared tabs: KPI cards, chart cards, table card.
function renderLoyaltyLoc() {
  const loc = locSel, h = host('loyalty'), b = benchName(), c = locCalc(loc), co = b ? benchLook(() => locCalc(b)) : locCalc('All Locations'), COL = BLABEL(b), L = c.ly, K = co.ly;
  const raw = DATA.loyalty?.locations?.[loc] || {}, craw = b ? benchLook(() => DATA.loyalty?.locations?.[b] || {}) : (CO?.loyalty || {});
  const app = L.newApp || 0, web = L.newWeb || 0, nm = L.newMembers || 0, oth = Math.max(0, nm - app - web);
  const pa = nm ? app / nm * 100 : null, pw = nm ? web / nm * 100 : null, cApp = craw.newMembers ? (craw.newApp || 0) / craw.newMembers * 100 : null, cWeb = craw.newMembers ? (craw.newWeb || 0) / craw.newMembers * 100 : null;
  const act = raw.totalMembers ? raw.activeMembers / raw.totalMembers * 100 : null, cAct = craw.totalMembers ? craw.activeMembers / craw.totalMembers * 100 : null;
  const per1k = raw.totalMembers ? nm / raw.totalMembers * 1000 : null, cPer1k = craw.totalMembers ? craw.newMembers / craw.totalMembers * 1000 : null;
  const newPct = raw.activeMembers ? nm / raw.activeMembers * 100 : null, coNewPct = craw.activeMembers ? (craw.newMembers || 0) / craw.activeMembers * 100 : null;   // new loyalty members as a share of active members
  const dot = col => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${col};margin-right:6px"></span>`;
  const vTxt = L.v == null ? '- vs prior week' : `<span style="color:${L.v >= 0 ? '#16a34a' : '#dc2626'}">${pf1(L.v)} vs prior week</span>`;

  const kpis = `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">
    ${kcard('AppFront Sales', usd0(L.sales), `${vTxt}<br>${L.share == null ? '-' : L.share.toFixed(1) + '% of net sales'}<br>${COL} ${usd0(K.sales)}`)}
    ${kcard('New Loyalty Members %', pf1(newPct), `${nfmt(nm)} new members<br>${pf1(coNewPct)} ${COL}`)}
    ${kcard('Total Members', nfmt(raw.totalMembers), `${raw.totalUsers ? nfmt(raw.totalUsers) + ' app users<br>' : ''}${pf1(L.loyaltyPct)} of users are members<br>${COL} ${nfmt(craw.totalMembers)}`)}
    ${kcard('Active Members', nfmt(raw.activeMembers), `${act == null ? '-' : act.toFixed(1) + '% of members'}<br>${COL} ${cAct == null ? '-' : cAct.toFixed(1) + '%'}`)}
  </section>`;

  const ok = v => v != null && !isNaN(v) && isFinite(v);
  const good = (a, b, fmt) => ok(a) && ok(b) ? vp(fmt(a), a >= b ? 'pos' : 'neg') : fmt(a);
  const one = v => ok(v) ? v.toFixed(1) : '-';
  const rows = [
    ['AppFront Sales', usd0(L.sales), usd0(K.sales)],
    ['Var % vs Prior Period', L.v == null ? '-' : vp(pf1(L.v), L.v >= 0 ? 'pos' : 'neg'), K.v == null ? '-' : pf1(K.v)],
    ['AppFront % of Net Sales', good(L.share, K.share, pf1), pf1(K.share)],
    ['Total Members', nfmt(raw.totalMembers), nfmt(craw.totalMembers)],
    ['Active Members', nfmt(raw.activeMembers), nfmt(craw.activeMembers)],
    ['Active % of Members', good(act, cAct, pf1), pf1(cAct)],
    ['Loyalty % (Members / Users)', good(L.loyaltyPct, K.loyaltyPct, pf1), pf1(K.loyaltyPct)],
    ['New Members', nfmt(nm), nfmt(craw.newMembers)],
    ['New via App', `${nfmt(app)} (${pf1(pa)})`, `${nfmt(craw.newApp)} (${pf1(cApp)})`],
    ['New via Web', `${nfmt(web)} (${pf1(pw)})`, `${nfmt(craw.newWeb)} (${pf1(cWeb)})`],
    ['New Members per 1,000 Members', good(per1k, cPer1k, one), one(cPer1k)],
    ['New Loyalty Members %', good(newPct, coNewPct, pf1), pf1(coNewPct)]];
  const table = tpTable(`${loc} vs ${COL}`, ['Metric', loc, COL], rows, null);
  h.innerHTML = `<div class="filters" style="justify-content:space-between"><span class="eyebrow" style="margin:0">Loyalty · ${loc}</span></div>` + kpis +
    `<div class="ov-two">${chartCard('How New Members Joined', 'lvLyMix')}${chartCard(`Rates vs ${COL}`, 'lvLyBase')}</div>` + table;
  wireDownloads(h);

  const legend = { position: 'bottom', labels: { boxWidth: 36, boxHeight: 12, color: css('--muted') } };
  chart('lvLyMix', { type: 'doughnut', plugins: [donutLabels], data: { labels: ['App', 'Web', 'Other / unattributed'], datasets: [{ data: [app, web, oth], backgroundColor: DONUT_COLS.slice(0, 3), borderWidth: 2, borderColor: '#fff' }] },
    options: { maintainAspectRatio: false, cutout: '55%', plugins: { legend, tooltip: { callbacks: { label: c => `${c.label}: ${c.parsed} new members` } } } } });
  const rl = ['Loyalty % (members / users)', 'Active % of members', 'New members via app %', 'AppFront % of net sales'];
  chart('lvLyBase', { type: 'bar', data: { labels: rl, datasets: [
    { label: loc, data: [L.loyaltyPct, act, pa, L.share], backgroundColor: LY_C.app, borderRadius: 4 }, { label: COL, data: [K.loyaltyPct, cAct, cApp, K.share], backgroundColor: 'rgba(209,213,219,0.7)', borderRadius: 4 }] },
    options: { maintainAspectRatio: false, plugins: { legend, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + (c.parsed.y == null ? '-' : c.parsed.y.toFixed(1) + '%') } } },
      scales: { y: { beginAtZero: true, grid: grid(), ticks: { color: css('--muted'), callback: v => v + '%' } }, x: { grid: grid(), ticks: { color: css('--muted') } } } } });
}

/* =============================== MARKETING =============================== */
// The store's own loyalty campaigns (the "<Location>-AppFront Campagin" tab): the same cards, chart and table as Marketing > Loyalty Marketing, for this store.
function renderMarketingLoc() {
  const loc = locSel, h = host('marketing');
  const camps = (DATA.loyalty?.locCampaigns?.[loc] || []).map(c => ({ ...c, name: noEm(c.name) })).sort((a, b) => b.sales - a.sales);
  const ct = camps.reduce((a, c) => { ['generated', 'redeemed', 'discount', 'sales'].forEach(k => a[k] = (a[k] || 0) + c[k]); return a; }, {});
  const has = camps.length > 0;
  // last week's campaign totals for this store, for the cards' vs-LW line
  const pcamps = DATA.prev?.loyalty?.locCampaigns?.[loc] || [];
  const pct = pcamps.reduce((a, c) => { ['generated', 'redeemed', 'discount', 'sales'].forEach(k => a[k] = (a[k] || 0) + c[k]); return a; }, {});
  const hasP = pcamps.length > 0;
  const lw = (cur, prev) => hasP && prev ? `Var%: ${pill(varPct(cur, prev))} vs LW` : '&nbsp;';
  const cr = c => [nfmt(c.generated), nfmt(c.redeemed), usd2(c.discount), c.redeemed ? usd2(c.discount / c.redeemed) : DASH, usd2(c.sales), rtnPill(c.discount ? c.sales / c.discount : null)];
  const kpis = `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
    ${kcard('Offers Generated', nfmt(ct.generated), lw(ct.generated, pct.generated))}
    ${kcard('Redeemed', nfmt(ct.redeemed), `${pf1(div(ct.redeemed, ct.generated) * 100)} redemption${hasP && pct.redeemed ? `<br>Var%: ${pill(varPct(ct.redeemed, pct.redeemed))} vs LW` : ''}`)}
    ${kcard('Discount Given', has ? usd0(ct.discount) : '-', lw(ct.discount, pct.discount))}
    ${kcard('Sales Generated', has ? usd0(ct.sales) : '-', lw(ct.sales, pct.sales))}
    ${kcard('Sales per $1 Discount', has && ct.discount ? (ct.sales / ct.discount).toFixed(2) + '×' : '-', (has && hasP && pct.discount) ? `Var%: ${pill(varPct(ct.sales / ct.discount, pct.sales / pct.discount))} vs LW` : '&nbsp;')}
  </section>`;
  const chartPanel = `<section class="card panel"><div class="panel-h"><h3>Top Campaigns - Sales Generated vs Discount Given</h3>${dlBtn('lvMkCamp', 'chart')}</div><div class="chartbox" style="height:380px"><canvas id="lvMkCamp"></canvas></div></section>`;
  const table = has ? tpTable(`Loyalty Campaigns - ${loc}`, ['Campaign', 'Generated', 'Redeemed', 'Discount Amount', 'Discount per Redemption', 'Total Sales Generated', 'Sales per $1 Discount'], camps.map(c => [note(c.name), ...cr(c)]), ['Total', ...cr(ct)])
    : `<section class="card panel"><div class="panel-h"><span class="t-title">Loyalty Campaigns - ${loc}</span></div><div class="lc-empty big">No loyalty campaigns for ${loc} this week.</div></section>`;
  h.innerHTML = `<div class="filters" style="justify-content:space-between"><span class="eyebrow" style="margin:0">Marketing · ${loc}</span></div>` + kpis + chartPanel + table;
  wireDownloads(h);
  const top = camps.slice(0, 8);
  chart('lvMkCamp', { type: 'bar', data: { labels: top.map(c => c.name.length > 38 ? c.name.slice(0, 36) + '…' : c.name), datasets: [
    { label: 'Sales generated', data: top.map(c => c.sales), backgroundColor: '#9f7cef', borderRadius: 4 }, { label: 'Discount given', data: top.map(c => c.discount), backgroundColor: '#93c5fd', borderRadius: 4 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 30, boxHeight: 12, color: css('--muted') } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${usd2(c.parsed.x)}` } } },
      scales: { x: { beginAtZero: true, grid: grid(), ticks: { color: css('--muted'), callback: v => '$' + v.toLocaleString('en-US') } }, y: { grid: { display: false }, ticks: { color: css('--muted'), font: { size: 12 } } } } } });
}

/* =============================== CATERING =============================== */
// ezCater for one store (or, for a multi-store manager's "All Locations", the sum of their stores): the ezCater sub-tab
// of the store-view Catering tab. KPI cards compare the store against the GR Benchmark, with vs LW where the prior week
// is loaded, then the full ezCater-vs-benchmark table. Returns null when the week carries no ezCater data at all.
function ezStore(loc, b, COL) {
  const EZ = DATA.tpd?.ez || {}, ezP = EZ.perf, EZ_COL = '#f9a8d4';
  if (!ezP) return null;
  const dot = col => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${col};margin-right:6px"></span>`;
  const ok = v => v != null && !isNaN(v) && isFinite(v);
  const mon = v => ok(v) ? money(v) : '-', cnt = v => ok(v) ? nfmt(v) : '-', rt = v => ok(v) ? v.toFixed(2) : '-', pc = v => ok(v) ? v.toFixed(1) + '%' : '-';
  const stat = o => { o = o || { sales: 0, orders: 0, rs: 0, rn: 0 }; return { sales: o.sales, orders: o.orders, aov: o.orders ? o.sales / o.orders : null, rating: o.rn ? o.rs / o.rn : null }; };
  const sumOf = src => LOCATIONS.reduce((t, k) => { const o = src[k] || { sales: 0, orders: 0, rs: 0, rn: 0 }; return { sales: t.sales + o.sales, orders: t.orders + o.orders, rs: t.rs + o.rs, rn: t.rn + o.rn }; }, { sales: 0, orders: 0, rs: 0, rn: 0 });
  const allStores = loc === 'All Locations';
  const by = ezBy(EZ);
  const ezM = stat(allStores ? sumOf(by) : by[loc]);   // this store (or the manager's stores summed)
  // benchmark: the #1 store's ezCater (from the league for a location login); owner with no benchmark: all locations; a lone restaurant: none
  const ezA = b ? stat(benchLook(() => ezBy(DATA.tpd?.ez || {})[b])) : (BOOT.user?.role === 'location' ? null : stat(Object.values(by).reduce((t, o) => ({ sales: t.sales + o.sales, orders: t.orders + o.orders, rs: t.rs + o.rs, rn: t.rn + o.rn }), { sales: 0, orders: 0, rs: 0, rn: 0 })));
  const pBy = ezBy(DATA.prev?.tpd?.ez || {}), pRaw = allStores ? sumOf(pBy) : pBy[loc], pStat = pRaw ? stat(pRaw) : null;   // last week's ezCater, for the vs LW lines
  // order accuracy = 100% - error rate (issues / orders, from the ezCater Ops tab)
  const ezErrOf = (name, ord) => { const O = DATA.tpd?.ez?.ops; if (!O || !ord) return null; const ox = n => O.head.findIndex(h => h.toLowerCase() === n), oS = ox('store name'), oI = ox('issue count'); if (oS < 0 || oI < 0) return null;
    const match = name === 'All Locations' ? (s => LOCATIONS.includes(s)) : name == null ? (() => true) : (s => s === name);
    let iss = 0; O.rows.forEach(x => { if (match(x[oS])) iss += parseFloat(x[oI]) || 0; }); return iss / ord * 100; };
  const ezAccM = (() => { const e = ezErrOf(loc, ezM.orders); return e == null ? null : 100 - e; })();
  const ezAccA = (() => { if (!ezA) return null; const e = b ? ezErrOf(b, ezA.orders) : ezErrOf(null, ezA.orders); return e == null ? null : 100 - e; })();
  const allEz = Object.values(by).reduce((t, o) => t + (o.sales || 0), 0);   // ezCater all-stores sales total, for the "% of All Stores" row
  const ezShM = ok(ezM.sales) && allEz ? ezM.sales / allEz * 100 : null, ezShA = ezA && ok(ezA.sales) && allEz ? ezA.sales / allEz * 100 : null;

  const benchRow = v => `<div style="margin-top:2px">${COL} ${v}</div>`;
  const cmpBox = x => `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--line)">${x}</div>`;
  const lwRow = (kind, cur, prev) => pStat ? cmpBox(vsLW(kind, cur, prev)) : '';
  const cards = `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
    ${kcard('ezCater Sales', mon(ezM.sales), benchRow(ezA ? mon(ezA.sales) : '-') + lwRow('m', ezM.sales, pStat?.sales))}
    ${kcard('ezCater Orders', cnt(ezM.orders), benchRow(ezA ? cnt(ezA.orders) : '-') + lwRow('n', ezM.orders, pStat?.orders))}
    ${kcard('ezCater AOV', mon(ezM.aov), benchRow(ezA ? mon(ezA.aov) : '-') + lwRow('m', ezM.aov, pStat?.aov))}
    ${kcard('ezCater Rating', rt(ezM.rating), benchRow(ezA ? rt(ezA.rating) : '-') + lwRow('r', ezM.rating, pStat?.rating))}
    ${kcard('Order Accuracy', ezAccM == null ? '-' : pc(ezAccM), benchRow(ezAccA == null ? '-' : pc(ezAccA)))}
  </section>`;

  const r2 = (label, k, fmt, best) => [label, ezA && ok(ezM[k]) && ok(ezA[k]) && best ? vp(fmt(ezM[k]), (ezM[k] >= ezA[k]) ? 'pos' : 'neg') : fmt(ezM[k]), ezA ? fmt(ezA[k]) : '-'];
  const ezShareRow = ['% of All Stores', ezShM == null ? '-' : pc(ezShM), ezShA == null ? '-' : pc(ezShA)];
  const ezAccRow = ['Order Accuracy', ezAccM == null ? '-' : (ok(ezAccA) ? vp(pc(ezAccM), ezAccM >= ezAccA ? 'pos' : 'neg') : pc(ezAccM)), ezAccA == null ? '-' : pc(ezAccA)];
  const table = tpTable(`${dot(EZ_COL)}ezCater: ${loc} vs ${COL}`, ['Metric', loc, COL], [r2('Sales', 'sales', mon), ezShareRow, r2('Orders', 'orders', cnt), r2('Average Order', 'aov', mon, 'high'), ezAccRow, r2('Rating', 'rating', rt, 'high')], null);
  return cards + table;
}

// Catering for this restaurant, in two sub-tabs: Catering Ops (outreach: calls, emails, MQLs) and ezCater.
// The shared markup's sub-tab bar is hidden in store (locmode) view, so the bar and both panels are built here inside the .lv host.
function renderCateringLoc() {
  const loc = locSel, h = host('catering'), b = benchName(), COL = BLABEL(b), CL = DATA.catering?.location || {};
  const CT_KEYS = ['calls', 'connected', 'over90', 'emails', 'opens', 'mqls', 'mqlFup'];
  const sumMine = () => { const names = Object.keys(CL.locations || {}); if (!names.length) return null; const o = {}; CT_KEYS.forEach(k => o[k] = names.reduce((s, n) => s + (CL.locations[n][k] || 0), 0)); return o; };   // "All Locations": the sum of this person's own tracked stores
  const allLoc = loc === 'All Locations', mine = allLoc ? sumMine() : (CL.locations?.[loc] || null), all = b ? benchLook(() => (DATA.catering?.location?.locations || {})[b] || null) : (CO?.catering?.total || null);
  const wkLine = `<div class="muted-line" style="margin:0 0 12px">Outreach week of ${CL.week || '-'}</div>`;

  // ---- Catering Ops panel (outreach) ----
  let opsBody;
  if (!mine) {
    opsBody = wkLine + `<section class="card panel"><div class="lc-empty big">${allLoc ? 'Catering outreach is not tracked at any of your locations in the outreach sheet.' : `Catering outreach is not tracked at ${loc} in the outreach sheet.`}</div></section>`;
  } else {
    const pc = (x, y) => y ? x / y * 100 : null, ok = v => v != null && !isNaN(v) && isFinite(v);
    const share = (x, y) => ok(pc(x, y)) ? pc(x, y).toFixed(1) + '%' : '-';
    const rates = d => d ? { conn: pc(d.connected, d.calls), o90: pc(d.over90, d.connected), open: pc(d.opens, d.emails), fup: pc(d.mqlFup, d.mqls) } : {};
    const m = rates(mine), a = rates(all);
    const kpis = `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">
      ${kcard('Calls', nfmt(mine.calls), `${share(mine.calls, all?.calls)} of ${COL}<br>${COL} ${nfmt(all?.calls)}`)}
      ${kcard('Calls Connected', nfmt(mine.connected), `${share(mine.connected, mine.calls)} connected<br>${COL} ${share(all?.connected, all?.calls)}`)}
      ${kcard('Emails Sent', nfmt(mine.emails), `${share(mine.opens, mine.emails)} opened<br>${COL} ${share(all?.opens, all?.emails)}`)}
      ${kcard('MQLs', nfmt(mine.mqls), `${share(mine.mqlFup, mine.mqls)} with a follow-up date<br>${COL} ${share(all?.mqlFup, all?.mqls)}`)}
    </section>`;
    const good = (x, y, fmt) => ok(x) && ok(y) ? vp(fmt(x), x >= y ? 'pos' : 'neg') : fmt(x);
    const p1 = v => ok(v) ? v.toFixed(1) + '%' : '-';
    const rows = [
      ['Calls', nfmt(mine.calls), nfmt(all?.calls)], ['Calls Connected', nfmt(mine.connected), nfmt(all?.connected)], ['% Calls Connected', good(m.conn, a.conn, p1), p1(a.conn)],
      ['Calls ≥ 90 sec', nfmt(mine.over90), nfmt(all?.over90)], ['% of Connected Calls ≥ 90 sec', good(m.o90, a.o90, p1), p1(a.o90)],
      ['Emails', nfmt(mine.emails), nfmt(all?.emails)], ['Opens', nfmt(mine.opens), nfmt(all?.opens)], ['Open Rate', good(m.open, a.open, p1), p1(a.open)],
      ['MQLs', nfmt(mine.mqls), nfmt(all?.mqls)], ['MQLs with a FUP Date', nfmt(mine.mqlFup), nfmt(all?.mqlFup)], ['% MQLs with a FUP Date', good(m.fup, a.fup, p1), p1(a.fup)]];
    const table = tpTable(`${loc} vs ${COL}`, ['Metric', loc, COL], rows, null);
    opsBody = wkLine + kpis + `<div class="ov-two">${chartCard('Calls by Week', 'lvCtCalls')}${chartCard('MQLs by Week', 'lvCtMqls')}</div>` + table;
  }

  // ---- ezCater panel ----
  const ez = ezStore(loc, b, COL);
  const ezBody = ez || `<section class="card panel"><div class="lc-empty big">No ezCater data in this week.</div></section>`;

  const head = `<div class="filters" style="justify-content:space-between"><span class="eyebrow" style="margin:0">Catering · ${loc}</span>${segHtml('lvCtSub', [['ops', 'Catering Ops'], ['ezcater', 'ezCater']], ctSub, 'data-s')}</div>`;
  h.innerHTML = head
    + `<div id="lv-ct-ops"${ctSub === 'ops' ? '' : ' hidden'}>${opsBody}</div>`
    + `<div id="lv-ct-ez"${ctSub === 'ezcater' ? '' : ' hidden'}>${ezBody}</div>`;
  h.querySelector('#lvCtSub').addEventListener('click', e => { const bb = e.target.closest('button'); if (!bb) return; ctSub = bb.dataset.s; renderCateringLoc(); });
  wireDownloads(h);

  // charts only when the Ops panel is the one on screen and there is outreach data (Chart.js needs a visible canvas)
  if (ctSub === 'ops' && mine) {
    const wks = DATA.catering?.locationWeeks || [];
    const line = (id, key, label) => chart(id, { type: 'line', data: { labels: wks.map(b => b.week), datasets: [{ label, data: wks.map(w => allLoc ? Object.keys(CL.locations || {}).reduce((s, n) => s + (w.locations?.[n]?.[key] || 0), 0) : (w.locations?.[loc]?.[key] ?? null)), borderColor: LOC_COL, backgroundColor: 'rgba(159,124,239,0.12)', fill: true, tension: .3, pointRadius: 4, borderWidth: 2.5, spanGaps: true }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${label}: ${nfmt(c.parsed.y)}` } } },
        scales: { y: { beginAtZero: true, grid: grid(), ticks: { color: css('--muted'), precision: 0 } }, x: { grid: grid(), ticks: { color: css('--muted') } } } } });
    line('lvCtCalls', 'calls', 'Calls'); line('lvCtMqls', 'mqls', 'MQLs');
  }
}

/* =============================== OVERVIEW =============================== */
// Overview for a location login: the restaurant's own scorecard. Sales follow the period filter; the other figures are this week's.
function renderOverviewLoc() {
  const loc = locSel, h = host('overview'), P = PERIODS.weekly, d = DATA.weekly || {}, c = locCalc(loc), b = benchName(), co = b ? benchLook(() => locCalc(b)) : locCalc('All Locations'), COL = BLABEL(b);
  const a = d.actual?.[loc], l = d.ly?.[loc], w = d.lw?.[loc];
  const vLY = varPct(a, l), vLW = varPct(a, w), cV = co.sales.v;   // benchmark (or company) growth vs LY
  const wl = weekLabels(DATA.weekly?.meta?.weekStart);
  const dot = col => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${col};margin-right:6px"></span>`;
  // single-location overview shows the Google rating (not the all-platform Guest Rating); both are computed per location in c.rv
  const g = c.rv?.find(x => x.p === 'Google') || {}, cog = co.rv?.find(x => x.p === 'Google') || {};   // g.s = [5★,4★,3★,2★,1★] counts, g.n = total
  const rr = g.rating, lwVal = g.pv?.rating, bench = cog.rating;
  const L = c.ly, ce = c.cat;
  const ok = v => v != null && !isNaN(v) && isFinite(v);
  const wait = v => ok(v) ? T_ms(v).replace(/<.*?>/g, '') : '-', p1 = v => ok(v) ? v.toFixed(1) + '%' : '-';
  // ---- Google Rating card (redesigned): header row (title + info + "{n} reviews") over two columns: rating/pills | star-distribution bars ----
  const STAR_COL = { 5: '#22c55e', 4: '#22c55e', 3: '#f5a623', 2: '#ef4444', 1: '#ef4444' };   // green 5-4, amber 3, red 2-1
  const starRow = lvl => {
    const cnt = g.s ? (g.s[5 - lvl] || 0) : 0, pc = g.n ? cnt / g.n * 100 : 0, zero = !cnt;   // 5★ -> index 0 ... 1★ -> index 4
    return `<div style="display:grid;grid-template-columns:28px 1fr 56px;align-items:center;gap:8px;height:16px">`
      + `<span style="color:#6b7280;font-size:12px;white-space:nowrap">${lvl}★</span>`
      + `<div style="height:6px;border-radius:999px;background:#eef0f3;overflow:hidden"><div style="width:${pc}%;height:100%;border-radius:999px;background:${STAR_COL[lvl]}"></div></div>`
      + `<span style="text-align:right;font-size:12px;white-space:nowrap;color:${zero ? '#9ca3af' : '#374151'}">${zero ? '0' : `${cnt} (${Math.round(pc)}%)`}</span></div>`;
  };
  const nRev = g.n ?? 0, revLabel = nRev === 1 ? '1 review' : `${nRev} reviews`, noRev = !(nRev > 0);
  // rating-delta pill: green up, red down, grey flat; negatives in brackets like the other cards
  const rPill = dd => vp(dd < 0 ? `(${Math.abs(dd).toFixed(2)})` : dd.toFixed(2), dd < 0 ? 'neg' : dd > 0 ? 'pos' : 'flat');
  const grLeft = noRev
    ? `<div style="flex:1 1 158px;min-width:0;display:flex;flex-direction:column;justify-content:center"><span class="v" style="margin:0">–</span><div class="d" style="margin-top:8px">No reviews this week</div></div>`
    : `<div style="flex:1 1 158px;min-width:0;display:flex;flex-direction:column;justify-content:center"><div style="display:flex;align-items:center;gap:10px"><span class="v" style="margin:0">${f2n(rr)}</span>${stars(rr)}</div>`
      + `<div class="d" style="margin-top:10px"><div>${lwVal != null ? rPill(rr - lwVal) : '<span class="empty">-</span>'} vs LW</div>`
      + `<div style="margin-top:6px">GR Benchmark ${bench != null ? f2n(bench) : '-'}</div></div></div>`;
  const grRight = noRev ? '' : `<div class="lc-starbox" style="flex:1 1 158px;min-width:0;display:flex;flex-direction:column;justify-content:space-between;gap:2px">${[5, 4, 3, 2, 1].map(starRow).join('')}</div>`;
  const gRatingCard = `<div class="card kpi"><div class="k">Google Rating (7 Days)<span style="float:right;text-transform:none;letter-spacing:normal;font-weight:600;color:var(--muted)">${revLabel}</span></div>`
    + `<div class="ov-grbody" style="margin-top:14px;display:flex;gap:24px;align-items:stretch;flex-wrap:wrap">${grLeft}${grRight}</div></div>`;

  const oA = d.ord?.[loc]?.actual, oL = d.ord?.[loc]?.ly, oW = d.ord?.[loc]?.lw;   // transaction counts for this store
  const aov = oA ? a / oA : null, aovW = oW ? w / oW : null, aovL = oL ? l / oL : null;   // average order = sales / orders
  // GR Benchmark figures: sales from co; orders from the benchmark store (or the all-stores sum); AOV = sales / orders; delivery from co; last week's delivery from the prior week's tpd
  const coSales = co.sales.a;
  const coOrders = b ? benchLook(() => DATA.weekly?.ord?.[b]?.actual ?? null) : (DATA.weekly?.ord ? LOCATIONS.reduce((s, x) => s + (DATA.weekly.ord[x]?.actual || 0), 0) : null);
  const coAov = coOrders ? coSales / coOrders : null;
  const pUe = DATA.prev?.tpd?.ue?.[loc], pDd = DATA.prev?.tpd?.dd?.[loc], lwDeliv = DATA.prev?.tpd ? ((pUe?.sales || 0) + (pDd?.sales || 0)) : null;
  const nSgn = x => x == null ? '-' : x < 0 ? '(' + nfmt(-x) + ')' : nfmt(x);
  const ordLY = (cc, pp) => cc == null || pp == null || !pp ? 'Var: -<br>Var%: - vs LY' : `Var: ${nSgn(cc - pp)}<br>Var%: ${pill(varPct(cc, pp))} vs LY`;
  // Order Accuracy and Avoidable Wait (Uber Eats + DoorDash, weighted by orders), with the benchmark (COL) and the previous week - same as the 3rd Party Delivery tab
  const wmean = parts => { const f = parts.filter(([v, n]) => v != null && isFinite(v) && n); const wt = f.reduce((t, [, n]) => t + n, 0); return wt ? f.reduce((t, [v, n]) => t + v * n, 0) / wt : null; };
  const wms = v => v == null || isNaN(v) ? '-' : T_ms(v), accOne = e => e == null || !isFinite(e) ? '-' : T_p1(100 - e);
  const accUeDd = (() => { const e = wmean([[c.ue.err, c.ue.orders], [c.dd.err, c.dd.orders]]); return e == null ? null : 100 - e; })();
  const avoidW = wmean([[c.ue.avoid, c.ue.orders], [c.dd.avoid, c.dd.orders]]);
  const coAcc = (() => { const e = wmean([[co.ue.err, co.ue.orders], [co.dd.err, co.dd.orders]]); return e == null ? null : 100 - e; })();
  const coAvoidW = wmean([[co.ue.avoid, co.ue.orders], [co.dd.avoid, co.dd.orders]]);
  const pw = withPrevWeek(() => locCalc(loc));   // this store's figures a week ago (null when there is no prior week)
  const lwAcc = pw ? (() => { const e = wmean([[pw.ue.err, pw.ue.orders], [pw.dd.err, pw.dd.orders]]); return e == null ? null : 100 - e; })() : null;
  const lwAvoid = pw ? wmean([[pw.ue.avoid, pw.ue.orders], [pw.dd.avoid, pw.dd.orders]]) : null;
  const cmpBox = x => `<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--line)">${x}</div>`;   // FIX 3: 8px above/below the divider
  const vcols = (lw, ly) => `<div class="ov-var"><div>${lw}</div><div>${ly}</div></div>`;   // FIX 2: vs LW lines (left) and vs LY lines (right), same text, side by side
  const benchRow = v => `<div style="margin-top:6px">${COL} ${v}</div>`;   // the GR Benchmark line every KPI card carries
  const accDelta = (cur, prev) => { if (!ok(cur) || !ok(prev)) return 'Var%: - vs LW'; const dv = cur - prev; return `Var: ${vp((dv < 0 ? `(${Math.abs(dv).toFixed(1)})` : dv.toFixed(1)) + ' pts', dv >= 0 ? 'pos' : 'neg')} vs LW`; };
  const waitDelta = (cur, prev) => { if (!ok(cur) || !ok(prev)) return 'Var: - vs LW'; const dv = cur - prev; return `Var: ${vp(dv < 0 ? `(${wms(Math.abs(dv))})` : wms(dv), dv <= 0 ? 'pos' : 'neg')} vs LW`; };
  const kpis = `<section class="kpis ov-kpis">
    ${kcard(P.title, money(a), vcols(vsLW('m', a, w), vsLY(a, l)) + benchRow(money(coSales)))}
    ${kcard('Total Orders (Week)', nfmt(oA), vcols(vsLW('n', oA, oW), ordLY(oA, oL)) + benchRow(nfmt(coOrders)))}
    ${kcard('Average Order (AOV)', money(aov), vcols(vsLW('m', aov, aovW), vsLY(aov, aovL)) + benchRow(money(coAov)))}
    ${gRatingCard}
    ${kcard('Delivery App Sales (Week)', money(c.deliv), `${dot(UE_COL)}Uber Eats ${money(c.ue.sales)}<br>${dot(DD_COL)}DoorDash ${money(c.dd.sales)}<br>${COL} ${money(co.deliv)}` + cmpBox(vsLW('m', c.deliv, lwDeliv)))}
    ${kcard('Order Accuracy', accUeDd == null ? '-' : T_p1(accUeDd), `${dot(UE_COL)}Uber Eats ${accOne(c.ue.err)}<br>${dot(DD_COL)}DoorDash ${accOne(c.dd.err)}<br>${COL} ${coAcc == null ? '-' : T_p1(coAcc)}` + cmpBox(accDelta(accUeDd, lwAcc)))}
    ${kcard('Avoidable Wait Time', wms(avoidW), `${dot(UE_COL)}Uber Eats ${wms(c.ue.avoid)}<br>${dot(DD_COL)}DoorDash ${wms(c.dd.avoid)}<br>${COL} ${wms(coAvoidW)}` + cmpBox(waitDelta(avoidW, lwAvoid)))}
  </section>`;

  // this restaurant against the GR Benchmark (the week's #1 store; company average for a location login): green when better, red when worse
  const cmp = (a, b, fmt, best) => ok(a) && ok(b) ? vp(fmt(a), (best === 'high' ? a >= b : a <= b) ? 'pos' : 'neg') : fmt(a);
  const accOf = e => ok(e) ? 100 - e : null;   // order accuracy = 100% - error rate
  const pctOf = (a, bb) => ok(a) && ok(bb) && bb ? a / bb * 100 : null;
  const sign = DATA.scoreInputs?.[loc]?.signup ?? null, coSign = b ? benchLook(() => DATA.scoreInputs?.[b]?.signup ?? null) : null;   // loyalty signup rate (share of orders with a new signup); benchmark from the league
  const newPct = pctOf(L.newMembers, L.activeMembers), coNewPct = pctOf(co.ly.newMembers, co.ly.activeMembers);   // new members as a share of active members
  const rows = [
    [`Sales Growth vs LY (${P.label})`, cmp(vLY, cV, pct, 'high'), pct(cV)],
    ['Google Rating (7 Days)', cmp(rr, cog.rating, f2n, 'high'), f2n(cog.rating)],
    ['Uber Eats Avoidable Wait', cmp(c.ue.avoid, co.ue.avoid, wait, 'low'), wait(co.ue.avoid)], ['DoorDash Avoidable Wait', cmp(c.dd.avoid, co.dd.avoid, wait, 'low'), wait(co.dd.avoid)],
    ['Uber Eats Order Accuracy', cmp(accOf(c.ue.err), accOf(co.ue.err), p1, 'high'), p1(accOf(co.ue.err))], ['DoorDash Order Accuracy', cmp(accOf(c.dd.err), accOf(co.dd.err), p1, 'high'), p1(accOf(co.dd.err))],
    ['Loyalty % (Members / Users)', cmp(L.loyaltyPct, co.ly.loyaltyPct, pf1, 'high'), pf1(co.ly.loyaltyPct)],
    ['Loyalty Signup %', cmp(sign, coSign, p1, 'high'), p1(coSign)],
    ['New Loyalty Members %', cmp(newPct, coNewPct, p1, 'high'), p1(coNewPct)]];
  const table = tpTable(`${loc} vs ${COL}`, ['Metric', loc, COL], rows, null);

  // sales by channel, for the chosen period
  const rev = d.rev?.[loc] || {}, chan = CHANNELS.map(ch => ({ name: ch.name, color: ch.color, a: ch.lines.reduce((s, x) => s + (rev.actual?.[x] || 0), 0), l: ch.lines.reduce((s, x) => s + (rev.ly?.[x] || 0), 0) })).filter(x => x.a || x.l);

  h.innerHTML = `<div class="filters" style="justify-content:space-between"><div><span class="eyebrow" style="margin:0">Overview · ${loc}</span><div class="muted-line" style="margin:2px 0 0">Week ${wl.no} (${wl.range})</div></div></div>` +
    kpis +
    `<div class="ov-two">${chartCard(`Revenue by Channel - ${P.label} vs LY`, 'lvOvChan')}${chartCard(`Actual Revenue Mix - ${P.label}`, 'lvOvMix')}</div>` +
    table;
  wireDownloads(h);

  const legend = { position: 'bottom', labels: { boxWidth: 36, boxHeight: 12, color: css('--muted') } };
  chart('lvOvChan', { type: 'bar', data: { labels: chan.map(x => x.name), datasets: [{ label: 'Actual', data: chan.map(x => x.a), backgroundColor: LOC_COL, borderRadius: 4 }, { label: 'LY', data: chan.map(x => x.l), backgroundColor: ALL_COL, borderRadius: 4 }] },
    options: { maintainAspectRatio: false, plugins: { legend, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${money(c.parsed.y)}` } } },
      scales: { y: { beginAtZero: true, grid: grid(), ticks: { color: css('--muted'), callback: v => v.toLocaleString('en-US') } }, x: { grid: grid(), ticks: { color: css('--muted') } } } } });
  chart('lvOvMix', { type: 'doughnut', plugins: [donutLabels], data: { labels: chan.map(x => x.name), datasets: [{ data: chan.map(x => x.a), backgroundColor: chan.map((x, i) => DONUT_COLS[i % DONUT_COLS.length]), borderWidth: 2, borderColor: '#fff' }] },
    options: { maintainAspectRatio: false, cutout: '55%', plugins: { legend, tooltip: { callbacks: { label: c => `${c.label}: ${money(c.parsed)}` } } } } });
}

const STORE_VIEWS = [['overview', renderOverviewLoc], ['reviews', renderReviews], ['tpd', renderTpdLoc], ['loyalty', renderLoyaltyLoc], ['marketing', renderMarketingLoc], ['catering', renderCateringLoc]];
export function renderLocationViews() {
  if (OWNERISH) {   // an owner (or a multi-store manager): "All Locations" shows the shared tabs; one store shows that store's pages, like a location login
    STORE_VIEWS.forEach(([id, fn]) => {
      const v = document.getElementById('view-' + id);
      if (!v) return;
      // A multi-store manager's Catering "All Locations" keeps the single-store layout but sums their stores (renderCateringLoc handles it); every other tab reveals the shared view.
      if (locSel === 'All Locations' && !(id === 'catering' && BOOT.user?.role === 'location')) { v.classList.remove('locmode'); v.querySelector(':scope > .lv')?.remove(); } else fn();
    });
    const store = locSel !== 'All Locations';
    view.store = store ? locSel : null;   // Revenue Channels draws its Sales and Growth cards for one store, as for a location login
    const rl = document.getElementById('revLoc');   // the Revenue Channels tab follows the chosen store
    const dl = document.getElementById('dscLoc');   // so does the Discounts tab
    if (dl) { dl.style.display = store ? 'none' : ''; if (dl.value !== locSel) { dl.value = locSel; dl.dispatchEvent(new Event('change')); } }
    if (rl) { rl.style.display = store ? 'none' : ''; if (rl.value !== locSel) { rl.value = locSel; rl.dispatchEvent(new Event('change')); } }
    // one store: the tabs a location login has (no Budget; Catering only where outreach is tracked at the store)
    document.querySelectorAll('#tabs .tab').forEach(t => { const n = t.textContent.trim(); t.style.display = store && (n === 'Budget' || (n === 'Catering' && !DATA.catering?.location?.locations?.[locSel])) ? 'none' : ''; });
    const on = document.querySelector('#tabs .tab.on');
    if (on && on.style.display === 'none') document.querySelector('#tabs .tab[data-view="scorecard"]')?.click();
    return;
  }
  if (BOOT.user?.role !== 'location') return;
  renderOverviewLoc(); renderReviews(); renderTpdLoc(); renderLoyaltyLoc(); renderMarketingLoc(); renderCateringLoc();
}
if (BOOT.user?.role === 'location') document.getElementById('locSel')?.addEventListener('change', () => setTimeout(renderLocationViews, 0));
// owner login (or a multi-store manager): a store toggle in the top bar
if (OWNERISH && LOCATIONS.length > 1) {
  const pills = document.querySelector('.hdr .pills');
  if (pills) {
    const w = document.createElement('span'); w.className = 'pillsel';
    w.innerHTML = `<span class="pill" id="pillOwnerLoc">All Locations</span><select class="sel" id="ownerLoc" title="Show one store's dashboard">${['All Locations', ...LOCATIONS].map(l => `<option>${l}</option>`).join('')}</select>`;   // looks like the month and week pills: the pill shows the choice, the select sits invisibly on top
    pills.appendChild(w);
    w.querySelector('select').addEventListener('change', e => {
      document.getElementById('pillOwnerLoc').textContent = e.target.value;
      const el = document.getElementById('locSel'); el.value = e.target.value; el.dispatchEvent(new Event('change'));   // the shared store choice (location.ts) follows
      renderLocationViews();
      document.dispatchEvent(new Event('storechange'));
    });
  }
}
// a single-store manager: a static store pill in the top bar, matching the multi-store store toggle's look (there is nothing to switch to, so it is not a dropdown)
else if (BOOT.user?.role === 'location' && LOCATIONS.length === 1) {
  const pills = document.querySelector('.hdr .pills');
  if (pills) {
    const w = document.createElement('span'); w.className = 'pillsel';
    w.innerHTML = `<span class="pill" id="pillOwnerLoc" title="Your store">${LOCATIONS[0]}</span>`;
    pills.appendChild(w);
  }
}
