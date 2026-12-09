// @ts-nocheck
/* eslint-disable */
/* =========================================================================
   SCORECARD: a composite score out of 100 for each location (and the company), for the reported week.
   Five pillars of the GR Flywheel, each metric with a weight (points out of 100) and a target:
     Operational Excellence 35 | Guest Experience 25 | Retention & Loyalty 20 | Growth 10 | Profitability 10
   A metric earns its weight in proportion to how close the value is to the target (capped at the full weight):
   higher-is-better = value / target, lower-is-better = target / value. Score = points earned / points available, out of 100.
   A metric with no figure for a location is left out for that location and the score is scaled over the rest.
   The company row uses the average of the locations' values for each metric, scored the same way.
   Metrics marked live: false have no data source yet; they are listed in "How the Score Works" and are added as their sources are set.
   ========================================================================= */
import { Chart, DATA, LOCATIONS, css, grid, weekLabels } from './core';
import { T_ms, T_p1, kcard, tpTable } from './tpd';
import { locCalc } from './location';

const ok = v => v != null && !isNaN(v) && isFinite(v);
const blend = (a, b, wa, wb) => { const x = ok(a) && wa ? [a, wa] : null, y = ok(b) && wb ? [b, wb] : null; if (x && y) return (x[0] * x[1] + y[0] * y[1]) / (x[1] + y[1]); return x ? x[0] : y ? y[0] : null; };   // two delivery apps, weighted by their orders
const secs = v => v == null ? '-' : Math.round(v) + ' sec';

export const SC_PILLARS = [['Operational Excellence', 35], ['Guest Experience', 25], ['Retention & Loyalty', 20], ['Growth', 10], ['Profitability', 10]];

// pillar index, metric, weight, better direction, target, how the value reads, where it comes from (live: false = no source yet)
export const SC_METRICS = [
  { key: 'opus',  p: 0, label: 'Opus Audit Score', w: 15, best: 'high', target: 95, tlabel: '95% or more', fmt: v => T_p1(v), live: true, get: c => c.all ? null : DATA.audit?.[c.loc] ?? null,
    why: 'The latest Opus audit of the location (the Audit tab).' },
  { key: 'acc',   p: 0, label: 'Order Accuracy', w: 12, best: 'high', target: 99, tlabel: '99% or more', fmt: v => T_p1(v), live: true, get: c => { const e = blend(c.ue.err, c.dd.err, c.ue.orders, c.dd.orders); return ok(e) ? 100 - e : null; },
    why: '100% minus the order error rate (Uber Eats and DoorDash, weighted by orders).' },
  { key: 'speed', p: 0, label: 'Service Speed', w: 8, best: 'low', target: 60, tlabel: '60 seconds or less', fmt: v => secs(v), live: true, get: c => { const w = blend(c.ue.wait, c.dd.wait, c.ue.orders, c.dd.orders); return ok(w) ? w * 60 : null; },
    why: 'Average courier wait time (Uber Eats and DoorDash, weighted by orders).' },
  { key: 'five',  p: 1, label: '5-Star Review %', w: 20, best: 'high', target: 90, tlabel: '90% or more', fmt: v => T_p1(v), live: true, get: c => c.rAll?.n ? c.rAll.s[0] / c.rAll.n * 100 : null,
    why: '5-star reviews as a share of all reviews of the last 7 days (Google, Yelp, Uber Eats and DoorDash together, so each platform counts by its number of reviews).' },
  { key: 'vol',   p: 1, label: 'Review Volume', w: 5, best: 'high', target: 5, tlabel: '5 reviews per 100 transactions', fmt: v => v.toFixed(1) + ' per 100', live: true, get: c => { const o = DATA.weekly?.ord?.[c.loc]?.actual; return c.rAll?.n != null && o ? c.rAll.n / o * 100 : null; },
    why: 'Reviews of the last 7 days per 100 orders of the week (the order count in the Toast weekly tab).' },
  { key: 'ret',   p: 2, label: '30-Day Guest Retention', w: 10, best: 'high', target: 30, tlabel: '30% or more', fmt: v => T_p1(v), live: true, get: c => { const r = c.all ? null : DATA.retention?.[c.loc]; return r && r.active ? r.repeat / r.active * 100 : null; },
    why: 'Repeat buyers as a share of the active members of the same 30 days (the 30 days guest retention tab).' },
  { key: 'pen',   p: 2, label: 'Loyalty Penetration', w: 10, best: 'high', target: 50, tlabel: '50% or more', fmt: v => T_p1(v), live: true, get: c => c.all ? null : c.ly.loyaltyPct,
    why: 'Loyalty % of the location: loyalty members as a share of its app users (AppFront Location tab).' },
  { key: 'tx',    p: 3, label: 'Transaction Growth', w: 5, best: 'high', target: 5, tlabel: '5% or more YoY', fmt: v => T_p1(v), live: true, get: c => { const o = DATA.ytd?.ord?.[c.loc]; return o?.actual != null && o?.ly ? (o.actual / o.ly - 1) * 100 : null; },
    why: 'Year to date orders against the same period last year (the order count in the Toast ytd tab).' },
  { key: 'sg',    p: 3, label: 'Sales Growth', w: 5, best: 'high', target: 5, tlabel: '5% or more YoY', fmt: v => T_p1(v), live: true, get: c => { const a = DATA.ytd?.actual?.[c.loc], l = DATA.ytd?.ly?.[c.loc]; return a != null && l ? (a / l - 1) * 100 : null; },
    why: 'Year to date net sales against the same period last year (the Toast ytd tab).' },
  { key: 'prime', p: 4, label: 'Prime Cost', w: 10, best: 'low', target: 52, tlabel: '52% or less', fmt: v => T_p1(v), live: false, get: () => null },
];
const LIVE = SC_METRICS.filter(m => m.live);

// the share of the weight a value earns: at or past the target = all of it, otherwise in proportion
const share = (m, x) => m.best === 'high' ? Math.max(0, Math.min(1, x / m.target)) : (x <= m.target ? 1 : m.target / x);   // a negative value (say falling sales) earns nothing, never negative points
function scoreOf(v) {
  const have = LIVE.filter(m => ok(v[m.key])), avail = have.reduce((t, m) => t + m.w, 0);
  const earned = Object.fromEntries(have.map(m => [m.key, m.w * share(m, v[m.key])]));
  return { earned, n: have.length, score: avail ? have.reduce((t, m) => t + earned[m.key], 0) / avail * 100 : null };
}

export function scoreLocations(locs, calc = locCalc) {
  const rows = locs.map(l => { const c = calc(l); return { loc: l, v: Object.fromEntries(LIVE.map(m => { const x = m.get(c); return [m.key, ok(x) ? x : null]; })) }; });
  rows.forEach(r => Object.assign(r, scoreOf(r.v)));
  return rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
/** The company: each metric is the average of the locations' values, then scored like a location. */
export function scoreCompany(rows) {
  const v = Object.fromEntries(LIVE.map(m => { const xs = rows.map(r => r.v[m.key]).filter(ok); return [m.key, xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null]; }));
  return { loc: 'All Locations', v, ...scoreOf(v) };
}

// every KPI card the other tabs show, copied as they stand now (the copies carry no ids, so the tabs' own cards are never confused with them)
const KPI_VIEWS = [['Overview', 'overview'], ['Revenue Channels', 'revenue'], ['Reviews & Ratings', 'reviews'], ['3rd Party Delivery', 'tpd'], ['Loyalty', 'loyalty'], ['Marketing', 'marketing'], ['Catering', 'catering'], ['Summary', 'location']];
function fillKpis() {
  const box = document.getElementById('scKpiAll');
  if (!box) return;
  box.innerHTML = '';
  KPI_VIEWS.forEach(([label, id]) => {
    const secs = [...(document.getElementById('view-' + id)?.querySelectorAll('section.kpis') ?? [])].filter(x => x.querySelector('.kpi'));
    if (!secs.length) return;
    const h = document.createElement('div'); h.className = 'eyebrow'; h.style.margin = '18px 0 8px'; h.textContent = label; box.appendChild(h);
    secs.forEach(x => { const c = x.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach(e => e.removeAttribute('id')); box.appendChild(c); });
  });
}

let scChart = null;
export function renderScorecard() {
  const host = document.getElementById('view-scorecard');
  if (!host) return;
  const wl = weekLabels(DATA.weekly?.meta?.weekStart), rows = scoreLocations(LOCATIONS), ranked = rows.filter(r => r.score != null), co = scoreCompany(rows);
  const f1 = v => v == null ? '-' : v.toFixed(1);
  const head = ['Rank', 'Location', 'Score (out of 100)', ...LIVE.map(m => `${m.label} (${m.w} pts)`)];
  const body = rows.map((r, i) => [r.score == null ? '-' : String(i + 1), r.loc, `<b>${f1(r.score)}</b>`,
    ...LIVE.map(m => r.v[m.key] == null ? '-' : `${m.fmt(r.v[m.key])}<br><span class="pc">${f1(r.earned[m.key])} pts</span>`)]);
  const coRow = ['', 'All Locations', `<b>${f1(co.score)}</b>`, ...LIVE.map(m => co.v[m.key] == null ? '-' : `${m.fmt(co.v[m.key])}<br><span class="pc">${f1(co.earned[m.key])} pts</span>`)];
  const weights = tpTable('How the Score Works', ['Pillar', 'Metric', 'Weight', 'Target', 'Better when'],
    SC_METRICS.map(m => [SC_PILLARS[m.p][0], m.label, `${m.w} pts`, m.tlabel, m.best === 'high' ? 'Higher' : 'Lower']),
    ['Total', '', `${SC_METRICS.reduce((t, m) => t + m.w, 0)} pts`, '', '']);
  const top = ranked[0], low = ranked[ranked.length - 1];
  host.innerHTML = `<div class="filters" style="justify-content:space-between"><div><span class="eyebrow" style="margin:0">Scorecard</span><div class="muted-line" style="margin:2px 0 0">Week ${wl.no} (${wl.range}) · Only Profitability is not scored yet</div></div></div>
    <section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">
      ${kcard('Top Location', top ? '🏆 ' + top.loc : '-', top ? `<span>Score ${f1(top.score)} out of 100</span>` : '<span>-</span>')}
      ${kcard('Lowest Score', low && low !== top ? low.loc : '-', low && low !== top ? `<span>Score ${f1(low.score)} out of 100</span>` : '<span>-</span>')}
      ${kcard('Company Score', f1(co.score), `<span>${ranked.length} location${ranked.length === 1 ? '' : 's'} ranked</span>`)}
    </section>
    <section class="card panel"><div class="panel-h"><h3>Score by Location</h3></div><div class="chartbox"><canvas id="scBar"></canvas></div></section>
    ${tpTable('Location Ranking', head, body, coRow)}
    ${weights}
    <div id="scKpiAll"></div>`;
  fillKpis();
  // "How the Score Works" starts closed: only its heading shows, and pressing the heading opens or closes the table
  const how = [...host.querySelectorAll('.panel')].find(x => x.querySelector('.t-title')?.textContent.trim() === 'How the Score Works');
  if (how) {
    const hd = how.querySelector('.panel-h'), tw = how.querySelector('.tablewrap'), t = how.querySelector('.t-title'), set = open => { tw.hidden = !open; t.textContent = 'How the Score Works ' + (open ? '▴' : '▾'); hd.setAttribute('aria-expanded', open); };
    how.querySelectorAll('tbody td').forEach(td => { td.style.fontFamily = 'var(--sans)'; td.style.fontSize = '13px'; });   // Weight, Better when and Why it counts read in the same font as the Metric column
    hd.style.cursor = 'pointer'; hd.setAttribute('role', 'button'); hd.tabIndex = 0; set(false);
    const toggle = () => set(tw.hidden);
    hd.addEventListener('click', e => { if (!e.target.closest('.dl')) toggle(); });
    hd.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('.dl')) { e.preventDefault(); toggle(); } });
  }
  if (scChart) scChart.destroy();
  scChart = new Chart(document.getElementById('scBar'), { type: 'bar',
    data: { labels: ranked.map(r => r.loc), datasets: [{ label: 'Score', data: ranked.map(r => +r.score.toFixed(1)), backgroundColor: '#9f7cef', borderRadius: 4 }] },
    options: { indexAxis: 'y', animation: false, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `Score: ${c.parsed.x.toFixed(1)}` } } },
      scales: { x: { min: 0, max: 100, grid: grid(), ticks: { color: css('--muted') } }, y: { grid: grid(), ticks: { color: css('--muted') } } } } });
}
// the chart is drawn while its tab is hidden (zero size): redraw it at its real size when the tab opens
document.addEventListener('click', e => { if (e.target.closest?.('.tab[data-view="scorecard"]')) setTimeout(() => { fillKpis(); if (scChart) { scChart.resize(); scChart.update('none'); } }, 0); });
