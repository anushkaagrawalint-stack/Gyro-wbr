// @ts-nocheck
/* eslint-disable */
/* =========================================================================
   SCORECARD: a composite score out of 100 for each location (and the company), for the reported week.
   Five pillars of the GR Flywheel, each metric with a weight (points out of 100) and a target:
     Operational Excellence 35 | Guest Experience 15 | Retention & Loyalty 40 | Growth 5 | Profitability 5
   A metric earns its weight in proportion to how close the value is to the target (capped at the full weight):
   higher-is-better = value / target, lower-is-better = target / value. Score = points earned / points available, out of 100.
   A metric with no figure for a location is left out for that location and the score is scaled over the rest.
   The company row uses the average of the locations' values for each metric, scored the same way.
   Metrics marked live: false have no data source yet; they are listed in "How the Score Works" and are added as their sources are set.
   ========================================================================= */
import { BOOT, Chart, DATA, LOCATIONS, benchRegistry, css, grid, pct, pill, weekLabels } from './core';
import { T_m0, T_ms, T_n, T_p1, ezBy, ezTotals, kcard, renderTpd, tpTable, vsLW } from './tpd';
import { locCalc, locSel } from './location';
import { withLeague, withPrevWeek } from './league';
import { RW_ORDER, renderReviews, rwRows, rwStats } from './reviews';
import { render as renderOverview } from './overview';
import { renderLoyalty } from './loyalty';
import { renderMarketing } from './marketing';
import { renderCatering } from './catering';

const ok = v => v != null && !isNaN(v) && isFinite(v);
const blend = (a, b, wa, wb) => { const x = ok(a) && wa ? [a, wa] : null, y = ok(b) && wb ? [b, wb] : null; if (x && y) return (x[0] * x[1] + y[0] * y[1]) / (x[1] + y[1]); return x ? x[0] : y ? y[0] : null; };   // two delivery apps, weighted by their orders
const secs = v => { if (v == null) return '-'; const t = Math.round(v), m = Math.floor(t / 60); return m ? `${m} min ${t % 60} sec` : `${t} sec`; };

export const SC_PILLARS = [['Operational Excellence', 35], ['Guest Experience', 15], ['Retention & Loyalty', 40], ['Growth', 5], ['Profitability', 5]];

// Review Score counts Google, Uber Eats and DoorDash only; Yelp is excluded from the scoring (it still shows on the Reviews & Ratings tab)
const REV_PLATS = RW_ORDER.filter(p => p !== 'Yelp');
// pillar index, metric, weight, better direction, target, how the value reads, where it comes from (live: false = no source yet)
export const SC_METRICS = [
  { key: 'opus',  p: 0, label: 'Opus Audit Score', w: 15, best: 'high', target: 95, tlabel: '95% or more', fmt: v => T_p1(v), live: true, get: c => c.all ? null : DATA.audit?.[c.loc] ?? null,
    why: 'The latest Opus audit of the location (the Audit tab).' },
  { key: 'acc',   p: 0, label: 'Order Accuracy', w: 10, best: 'high', target: 99, tlabel: '99% or more', fmt: v => T_p1(v), live: true, get: c => { const e = blend(c.ue.err, c.dd.err, c.ue.orders, c.dd.orders); return ok(e) ? 100 - e : null; },
    why: '100% minus the order error rate (Uber Eats and DoorDash, weighted by orders).' },
  { key: 'speed', p: 0, label: 'Service Speed', w: 10, best: 'low', target: 144, zero: 204, tlabel: 'The wait of the best 10% of stores or less; 0 points at 3 min 24 sec or more', fmt: v => secs(v), live: true, get: c => { const w = blend(c.ue.avoid, c.dd.avoid, c.ue.orders, c.dd.orders); return ok(w) ? w * 60 : null; },
    why: 'Average avoidable wait time: the courier wait caused by the kitchen being late (Uber Eats and DoorDash, weighted by orders). The avoidable wait of the best 10% of stores earns all the points, 3 min 24 sec or more earns none, and in between the points fall evenly.' },
  { key: 'rev',   p: 1, label: 'Review Score', w: 15, best: 'high', target: 282, tlabel: '282 (60 reviews at a 4.7 average)', fmt: v => Math.round(v).toLocaleString('en-US'), live: true,
    get: c => { const r = rwStats(rwRows('30').cur, REV_PLATS, c.all ? null : c.loc); return r.n == null || r.rating == null ? null : Math.min(r.rating * r.n, 282); },
    why: 'Average stars times the number of reviews of the last 30 days (Google, Uber Eats and DoorDash together; Yelp is not scored), capped at 282. 282 is 60 reviews at a 4.7 average, which earns all the points.' },
  { key: 'ret',   p: 2, label: '30-Day Guest Retention', w: 15, best: 'high', target: 20, tlabel: '20% or more', fmt: v => T_p1(v), live: true, get: c => c.all ? null : DATA.scoreInputs?.[c.loc]?.retention ?? null,
    why: 'The 30-day second-visit retention rate of the location (the Scorecard tab).' },
  { key: 'sign',  p: 2, label: 'Loyalty Signup Rate', w: 15, best: 'high', target: 10, tlabel: '10% or more', fmt: v => T_p1(v), live: true, get: c => c.all ? null : DATA.scoreInputs?.[c.loc]?.signup ?? null,
    why: 'Share of the location\'s orders that come with a new loyalty signup (the Scorecard tab).' },
  { key: 'pen',   p: 2, label: 'Loyalty Transaction Penetration', w: 10, best: 'high', target: 25, tlabel: '25% or more', fmt: v => T_p1(v), live: true, get: c => c.all ? null : DATA.scoreInputs?.[c.loc]?.penetration ?? null,
    why: 'Transaction penetration: loyalty (identified) transactions as a share of all transactions of the location (the Scorecard tab).' },
  { key: 'tx',    p: 3, label: 'Transaction Growth', w: 5, best: 'high', target: 5, tlabel: '5% or more YoY', fmt: v => T_p1(v), live: true, get: c => { const o = DATA.weekly?.ord?.[c.loc]; return o?.actual != null && o?.ly ? (o.actual / o.ly - 1) * 100 : null; },
    why: 'This week\'s orders against the same week last year (the order count in the Toast weekly tabs).' },
  { key: 'prime', p: 4, label: 'Prime Cost', w: 5, best: 'low', target: 52, tlabel: '52% or less', fmt: v => T_p1(v), live: false, get: () => null },
];
const LIVE = SC_METRICS.filter(m => m.live);

// the share of the weight a value earns: at or past the target = all of it, otherwise in proportion
let speedMed = null;   // the avoidable wait of the best 10% of stores this week (10th percentile): the Service Speed value that earns all the points
const speedTarget = () => Math.min(speedMed ?? 144, 204);
const share = (m, x) => m.zero != null ? (x <= speedTarget() ? 1 : x >= m.zero ? 0 : (m.zero - x) / (m.zero - speedTarget())) : m.best === 'high' ? Math.max(0, Math.min(1, x / m.target)) : (x <= m.target ? 1 : m.target / x);   // a negative value (say falling sales) earns nothing, never negative points
function scoreOf(v) {
  const have = LIVE.filter(m => ok(v[m.key]) || m.key === 'opus'), avail = have.reduce((t, m) => t + m.w, 0);
  const earned = Object.fromEntries(have.map(m => [m.key, ok(v[m.key]) ? m.w * share(m, v[m.key]) : 0]));
  return { earned, n: have.length, score: avail ? have.reduce((t, m) => t + earned[m.key], 0) / avail * 100 : null };
}

export function scoreLocations(locs, calc = locCalc) {
  const rows = locs.map(l => { const c = calc(l); return { loc: l, v: Object.fromEntries(LIVE.map(m => { const x = m.get(c); return [m.key, ok(x) ? x : null]; })) }; });
  const xs = rows.map(r => r.v.speed).filter(ok).sort((a, b) => a - b);   // the stores' avoidable wait, fastest first
  if (xs.length) { const p = 0.1 * (xs.length - 1), i = Math.floor(p); speedMed = xs[i] + (xs[Math.min(i + 1, xs.length - 1)] - xs[i]) * (p - i); } else speedMed = null;
  rows.forEach(r => Object.assign(r, scoreOf(r.v)));
  return rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
// ---- the previous scorecard (weeks before NEW_FROM show this one, exactly as it was) ----
export const NON_COMP = 'Pearland';   // not a comparable store yet: flagged in the ranking and left out of the comp-store total
export const NEW_FROM = '2026-11-30';   // the first week scored with the new metrics; earlier weeks keep the previous scorecard
const avg = (a, b) => ok(a) && ok(b) ? (a + b) / 2 : ok(a) ? a : ok(b) ? b : null;
export const SC_OLD = [
  { key: 'growth',  label: 'Sales Growth vs LY', w: 25, best: 'high', fmt: v => pct(v), get: c => c.sales.v,
    why: 'Sales are the result everything else is aimed at, and growth against the same week last year is fair to a small and a big store alike.' },
  { key: 'rating',  label: 'Guest Rating',       w: 20, best: 'high', fmt: v => v.toFixed(2), get: c => c.rAll.rating,
    why: 'What guests say, across Google, Yelp, Uber Eats and DoorDash (7 days). The best early sign of repeat business.' },
  { key: 'err',     label: 'Order Errors',       w: 15, best: 'low',  fmt: v => T_p1(v), get: c => blend(c.ue.err, c.dd.err, c.ue.orders, c.dd.orders),
    why: 'Wrong or missing items cost refunds and reviews. Uber Eats and DoorDash error rates.' },
  { key: 'avoid',   label: 'Avoidable Wait',     w: 15, best: 'low',  fmt: v => T_ms(v).replace(/<.*?>/g, ''), get: c => blend(c.ue.avoid, c.dd.avoid, c.ue.orders, c.dd.orders),
    why: 'Time a courier waits because the kitchen was late. The part of delivery speed the restaurant controls.' },
  { key: 'up',      label: 'Store Uptime',       w: 10, best: 'high', fmt: v => T_p1(v), get: c => avg(c.ue.up, c.dd.up),
    why: 'A store that is offline on an app cannot sell.' },
  { key: 'loyalty', label: 'Loyalty %',          w: 10, best: 'high', fmt: v => T_p1(v), get: c => c.ly.loyaltyPct,
    why: 'Share of app users who are loyalty members: guests the store keeps. A slower-moving signal, so a lower weight.' },
  { key: 'kept',    label: 'Delivery Payout Kept', w: 5, best: 'high', fmt: v => T_p1(v), get: c => { const s = (c.ue.sales || 0) + (c.dd.sales || 0); return s ? ((c.ue.payout || 0) + (c.dd.payout || 0)) / s * 100 : null; },
    why: 'Share of delivery sales that reaches the restaurant after app fees and promotions.' },
];
export function scoreLocationsOld(locs, calc = locCalc) {
  const rows = locs.map(l => { const c = calc(l); return { loc: l, v: Object.fromEntries(SC_OLD.map(m => { const x = m.get(c); return [m.key, ok(x) ? x : null]; })) }; });
  SC_OLD.forEach(m => {
    const xs = rows.map(r => r.v[m.key]).filter(ok), lo = Math.min(...xs), hi = Math.max(...xs);
    rows.forEach(r => { const x = r.v[m.key]; r['p_' + m.key] = x == null ? null : hi === lo ? 100 : (m.best === 'high' ? (x - lo) / (hi - lo) : (hi - x) / (hi - lo)) * 100; });
  });
  rows.forEach(r => {
    const have = SC_OLD.filter(m => r['p_' + m.key] != null), avail = have.reduce((t, m) => t + m.w, 0);
    r.earned = Object.fromEntries(have.map(m => [m.key, m.w * r['p_' + m.key] / 100]));
    r.n = have.length; r.score = avail ? have.reduce((t, m) => t + r.earned[m.key], 0) / avail * 100 : null;
  });
  return rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

// GR Benchmark (#1 store) and its sales/orders for a given period, for the Revenue Channels cards.
// Lives here (it already has the scoring) and is registered on core's benchRegistry so revenue.ts can use it without importing this module (no cycle).
export function benchForPeriod(period) {
  const oldW = (DATA.weekly?.meta?.weekStart || '9') < NEW_FROM;
  const name = withLeague(() => (oldW ? scoreLocationsOld : scoreLocations)(LOCATIONS)).filter(r => r.score != null)[0]?.loc ?? null;
  if (!name) return { name: null, sales: null, orders: null };
  return { name, sales: withLeague(() => DATA[period]?.actual?.[name] ?? null), orders: withLeague(() => DATA[period]?.ord?.[name]?.actual ?? null) };
}
benchRegistry.forPeriod = benchForPeriod;

/** The company: each metric is the average of the locations' values, then scored like a location. */
export function scoreCompany(rows) {
  const v = Object.fromEntries(LIVE.map(m => { const xs = rows.map(r => r.v[m.key]).filter(ok); return [m.key, xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null]; }));
  return { loc: 'All Locations', v, ...scoreOf(v) };
}

// every KPI card the other tabs show, copied as they stand now (the copies carry no ids, so the tabs' own cards are never confused with them)
// order chosen so the panels pair two to a row like the compact layout: (Overview, 3rd Party Delivery), (Reviews & Ratings, Loyalty Members & Sales), then Marketing and Catering
const KPI_VIEWS = [['Overview', 'overview'], ['3rd Party Delivery', 'tpd'], ['Reviews & Ratings', 'reviews'], ['Loyalty', 'loyalty'], ['Marketing', 'marketing'], ['Catering', 'catering'], ['Summary', 'location']];
const storeOf = () => (BOOT.user?.role === 'client' || BOOT.user?.role === 'admin' || BOOT.user?.role === 'location') && locSel !== 'All Locations' ? locSel : null;   // an owner who picked one store in the top bar

// Scorecard 3rd Party Delivery panel: combined Uber Eats + DoorDash only (ezCater is shown on the Catering panel instead).
// loc = 'All Locations' for the company view or a store name for the single-store view; lastCard picks the 5th card.
const UE_COL = '#9f7cef', DD_COL = '#93c5fd';
const scDot = col => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${col};margin-right:6px"></span>`;
function scTpdCards(loc, lastCard) {
  const c = locCalc(loc), ue = c.ue, dd = c.dd;
  const sales = (ue.sales || 0) + (dd.sales || 0), orders = (ue.orders || 0) + (dd.orders || 0), aov = orders ? sales / orders : null;
  const payout = (ue.payout || 0) + (dd.payout || 0);
  const prev = withPrevWeek(() => { const p = locCalc(loc); return { s: (p.ue.sales || 0) + (p.dd.sales || 0), o: (p.ue.orders || 0) + (p.dd.orders || 0), p: (p.ue.payout || 0) + (p.dd.payout || 0) }; });   // last week (every store), for the vs LW lines; null when there is no week before
  const wmean = parts => { const f = parts.filter(([v, n]) => v != null && isFinite(v) && n); const w = f.reduce((t, [, n]) => t + n, 0); return w ? f.reduce((t, [v, n]) => t + v * n, 0) / w : null; };   // weighted by order count
  const acc = (() => { const e = wmean([[ue.err, ue.orders], [dd.err, dd.orders]]); return e == null ? null : 100 - e; })();   // order accuracy = 100% - error, UE + DD
  const accOne = e => e == null || !isFinite(e) ? '-' : T_p1(100 - e);
  const wms = v => v == null || isNaN(v) ? '-' : T_ms(v);
  const avoidW = wmean([[ue.avoid, ue.orders], [dd.avoid, dd.orders]]);   // avoidable wait, weighted by orders (UE + DD)
  const two = (u, d, fmt) => `${scDot(UE_COL)}Uber Eats ${fmt(u)}<br>${scDot(DD_COL)}DoorDash ${fmt(d)}`;
  const last = lastCard === 'payout'
    ? kcard('Total Payout', T_m0(payout), two(ue.payout, dd.payout, T_m0) + (prev ? '<br>' + vsLW('m', payout, prev.p) : ''))
    : kcard('Avoidable Wait Time', wms(avoidW), `${scDot(UE_COL)}Uber Eats ${wms(ue.avoid)}<br>${scDot(DD_COL)}DoorDash ${wms(dd.avoid)}`);
  return kcard('Delivery App Sales', T_m0(sales), two(ue.sales, dd.sales, T_m0) + (prev ? '<br>' + vsLW('m', sales, prev.s) : ''))
    + kcard('Orders', T_n(orders), two(ue.orders, dd.orders, T_n) + (prev ? '<br>' + vsLW('n', orders, prev.o) : ''))
    + kcard('Average Order', T_m0(aov), two(ue.aov, dd.aov, T_m0))
    + kcard('Order Accuracy', acc == null ? '-' : T_p1(acc), `${scDot(UE_COL)}Uber Eats ${accOne(ue.err)}<br>${scDot(DD_COL)}DoorDash ${accOne(dd.err)}`)
    + last;
}
// ezCater Sales + Orders, shown on the Scorecard Catering panel (moved off the 3rd Party Delivery card). loc = store name, or null for All Locations.
function ezCards(loc) {
  const cur = loc ? ezBy(DATA.tpd?.ez || {})[loc] : ezTotals(DATA.tpd?.ez || {});
  const prv = loc ? ezBy(DATA.prev?.tpd?.ez || {})[loc] : ezTotals(DATA.prev?.tpd?.ez || {});
  const sales = cur ? (cur.sales ?? null) : null, orders = cur ? ((loc ? cur.orders : cur.ord) ?? null) : null;
  const pSales = prv ? (prv.sales ?? null) : null, pOrders = prv ? ((loc ? prv.orders : prv.ord) ?? null) : null;
  if (sales == null && orders == null) return '';   // no ezCater this week: no cards
  return kcard('ezCater Sales', T_m0(sales), pSales != null ? vsLW('m', sales, pSales) : '&nbsp;')
    + kcard('ezCater Orders', T_n(orders), pOrders != null ? vsLW('n', orders, pOrders) : '&nbsp;');
}
function fillKpis() {
  const box = document.getElementById('scKpiAll');
  if (!box) return;
  box.innerHTML = '';
  const SUB = { 'ly-members': 'Members & Sales', 'ly-channel': 'App vs Web', 'mk-catering': 'Catering Marketing', 'mk-loyalty': 'Loyalty Marketing' };   // the sub tab a group of cards sits in
  const store = storeOf();
  // ---- last week's figure for each card, to add an up/down vs last week where a card has none ----
  // Only the company view, and only the views the server sends last week for (prevLeague carries Overview via
  // Toast sales, reviews, tpd, loyalty, marketing and catering; never the Summary, and the loyalty campaigns are
  // stripped so Loyalty Marketing has no last week). We never invent a number: re-render those (hidden) tabs on
  // last week's data, read each card's value, then put the tabs back. Each render is guarded on its own so a tab
  // that is absent (e.g. no Catering) or that errors only loses its own deltas, not every section's.
  const num = el => { if (!el) return null; const t = (el.textContent || '').replace(/[^0-9.\-]/g, ''); if (t === '' || t === '-' || t === '.') return null; const n = parseFloat(t); return isFinite(n) ? n : null; };
  const snap = v => [...(v?.querySelectorAll('section.kpis') ?? [])].filter(x => x.querySelector('.kpi')).map(x => [...x.querySelectorAll('.kpi')].map(c => num(c.querySelector('.v'))));
  const RENDER = { overview: renderOverview, reviews: renderReviews, tpd: renderTpd, loyalty: renderLoyalty, marketing: renderMarketing, catering: renderCatering };
  const PREV_IDS = Object.keys(RENDER);
  let prevVals = null;
  if (!store && BOOT.prevLeague) {
    prevVals = {};
    const each = (fn) => PREV_IDS.forEach(pid => { if (!document.getElementById('view-' + pid)) return; try { fn(pid); } catch { delete prevVals[pid]; } });
    try { withPrevWeek(() => each(pid => { RENDER[pid](); prevVals[pid] = snap(document.getElementById('view-' + pid)); })); } catch { prevVals = null; }
    each(pid => RENDER[pid]());   // restore the live tabs to the reported week
  }
  // the real KPI cards are cloned as they are (every figure and variance badge kept); each section becomes one
  // bordered panel with its cards laid side by side and split by dividers. Panels are laid exactly two to a row
  // (the two share the row by card count), so the view reads as a tidy grid of rows (compact view).
  const wrap = document.createElement('div');
  wrap.className = 'sc-secs';
  box.appendChild(wrap);
  const panels = [];
  KPI_VIEWS.forEach(([label, id]) => {
    if (store && id === 'location') return;   // the Summary tab is not shown per store; Marketing for a store is its own loyalty campaigns (below)
    if (id === 'tpd') {   // build the combined Uber Eats + DoorDash panel (ezCater lives on the Catering panel now); per store or All Locations
      const panel = document.createElement('div'); panel.className = 'sc-sec';
      const inner = document.createElement('section'); inner.className = 'kpis';
      inner.innerHTML = store ? scTpdCards(store, 'avoid') : scTpdCards('All Locations', 'payout');
      const n = inner.querySelectorAll('.kpi').length;
      if (!n) return;
      panel.style.flex = `${n} 1 0`;
      const h = document.createElement('div'); h.className = 'sc-sec-h'; h.textContent = '3rd Party Delivery'; panel.appendChild(h);
      inner.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      panel.appendChild(inner); panels.push(panel);
      return;
    }
    const v = document.getElementById('view-' + id), lv = v?.querySelector(':scope > .lv');
    const secs = [...((store && lv ? lv : v)?.querySelectorAll('section.kpis') ?? [])].filter(x => x.querySelector('.kpi') && !x.closest('#ct-ezcater') && !x.closest('#lv-ct-ez'));   // one store: that store's own cards; the ezCater sub-tab is summarised by the curated ezCards() below, not cloned whole
    if (id === 'catering' && !secs.length) {   // no catering-outreach cards, but ezCater may still have numbers to show
      const extra = ezCards(store || null);
      if (!extra) return;
      const panel = document.createElement('div'); panel.className = 'sc-sec';
      const inner = document.createElement('section'); inner.className = 'kpis'; inner.innerHTML = extra;
      const n = inner.querySelectorAll('.kpi').length;
      panel.style.flex = `${n} 1 0`;
      const h = document.createElement('div'); h.className = 'sc-sec-h'; h.textContent = 'Catering'; panel.appendChild(h);
      inner.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      panel.appendChild(inner); panels.push(panel);
      return;
    }
    secs.forEach((x, si) => {
      const sub = Object.keys(SUB).find(k => x.closest('#' + k));
      if (sub === 'ly-channel') return;   // Scorecard-only: drop the "Loyalty · App vs Web" card group (origin Loyalty tab keeps it)
      if (sub === 'mk-catering' && BOOT.user?.role === 'location') return;   // Catering Marketing (company-wide email) is not shown to a location manager, only to a full-access login
      const name = sub ? `${label} · ${SUB[sub]}`
        : store && id === 'marketing' ? 'Marketing · Loyalty Marketing'   // a store's Marketing view is its own AppFront loyalty campaigns
        : id === 'tpd' && !(store && lv) ? `${label} · ${document.querySelector('#tpSeg button.on')?.textContent ?? ''}`
        : label;
      const cp = x.cloneNode(true); cp.removeAttribute('id'); cp.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
      cp.classList.remove('ov-kpis');   // the location Overview's grid/column layout is scoped to this class; drop it so the Scorecard keeps its own panel layout (and the vs LW / vs LY lines stay stacked here)
      // Scorecard-only KPI edits (the origin/location tab is left untouched): from the Overview panel drop the Delivery App Sales card, and
      // the location-view-only star-distribution block inside the Google Rating card (it stays unique to the location Overview, per the current rule)
      if (id === 'overview') {
        cp.querySelectorAll('.kpi').forEach(c => { if (/delivery app sales|order accuracy|avoidable wait/i.test(c.querySelector('.k')?.textContent || '')) c.remove(); });
        cp.querySelectorAll('.lc-starbox').forEach(e => e.remove());
      }
      if (id === 'reviews') cp.querySelectorAll('.lc-starbox').forEach(e => e.remove());   // Scorecard-only: drop the star-distribution histogram from the rating cards (kept on the origin Reviews & Ratings tab)
      if (id === 'catering') { const extra = ezCards(store || null); if (extra) cp.insertAdjacentHTML('beforeend', extra); }   // Scorecard-only: ezCater Sales + Orders, moved here from the 3rd Party Delivery card
      const n = cp.querySelectorAll('.kpi').length;
      if (!n) return;   // nothing left to show in this panel
      const panel = document.createElement('div');
      panel.className = 'sc-sec';
      panel.style.flex = `${n} 1 0`;   // within its row the panel takes a share of the width equal to its card count
      const h = document.createElement('div'); h.className = 'sc-sec-h'; h.textContent = name; panel.appendChild(h);
      cp.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      // the "i" info button is already on each cloned card (cardinfo.ts adds it to every KPI card and the Scorecard copies); nothing to add here
      const pv = prevVals?.[id]?.[si];   // last week's values for this section, in card order
      if (pv) [...cp.querySelectorAll('.kpi')].forEach((c, ci) => {
        const prev = pv[ci], cur = num(c.querySelector('.v')), d = c.querySelector('.d');
        if (prev == null || prev === 0 || cur == null) return;
        if (d && /vs (LW|last|prior)/i.test(d.textContent || '')) return;   // already shows a week-over-week change
        const badge = `${pill((cur / prev - 1) * 100)} vs last wk`;
        if (!d) { const nd = document.createElement('div'); nd.className = 'd'; nd.innerHTML = badge; c.appendChild(nd); }
        else if (!(d.textContent || '').trim()) d.innerHTML = badge;
        else d.insertAdjacentHTML('beforeend', '<br>' + badge);
      });
      panel.appendChild(cp);
      panels.push(panel);
    });
  });
  for (let i = 0; i < panels.length; i += 2) {   // exactly two panels per row (the last row may hold one)
    const rowEl = document.createElement('div');
    rowEl.className = 'sc-row';
    rowEl.appendChild(panels[i]);
    if (panels[i + 1]) rowEl.appendChild(panels[i + 1]);
    wrap.appendChild(rowEl);
  }
}

let scChart = null;
export function renderScorecard() {
  const host = document.getElementById('view-scorecard');
  if (!host) return;
  // A location-scoped manager's Scorecard ranks only their own stores. The GR Benchmark column in the other tabs
  // still compares against the week's #1 store across every location (benchForPeriod above is untouched).
  const MINE = BOOT.user?.role === 'location' ? [...LOCATIONS] : null;
  const onlyMine = r => !MINE || MINE.includes(r.loc);
  // last week's ranking (scored the way that week was scored), worked out before this week's so the Service Speed target left behind is this week's
  const prevRows = (() => { const p = withPrevWeek(() => { const o = (DATA.weekly?.meta?.weekStart || '9') < NEW_FROM; return (o ? scoreLocationsOld(LOCATIONS) : scoreLocations(LOCATIONS)); }); return p ? p.filter(onlyMine) : p; })();
  const prevRanked = (prevRows || []).filter(x => x.score != null);
  const prevOrder = prevRows ? prevRanked.map(x => x.loc) : null;
  const prevRank = prevOrder ? Object.fromEntries(prevOrder.map((l, i) => [l, i + 1])) : {};
  const prevScore = Object.fromEntries(prevRanked.map(r => [r.loc, r.score]));   // last week's score per location
  const mv = (loc, rank) => { const p = prevRank[loc], d = p && rank ? p - rank : 0; return d > 0 ? ` <span style="color:#16a34a;font-weight:700;white-space:nowrap" title="Up ${d} since last week's scorecard">▲ ${d}</span>` : d < 0 ? ` <span style="color:#dc2626;font-weight:700;white-space:nowrap" title="Down ${-d} since last week's scorecard">▼ ${-d}</span>` : ''; };   // green arrow: moved up since last week; red: dropped
  const wl = weekLabels(DATA.weekly?.meta?.weekStart), old =(DATA.weekly?.meta?.weekStart || '9') < NEW_FROM, rows = withLeague(() => old ? scoreLocationsOld(LOCATIONS) : scoreLocations(LOCATIONS)).filter(onlyMine), ranked = rows.filter(r => r.score != null), co = old ? null : scoreCompany(rows), MS = old ? SC_OLD : SC_METRICS, store = storeOf(), mine = store ? rows.find(r => r.loc === store) : null, myRank = mine && mine.score != null ? rows.indexOf(mine) + 1 : null;   // the new scorecard shows every metric, Prime Cost too (empty until its sheet is in)
  const f1 = v => v == null ? '-' : v.toFixed(1);
  const head = ['Rank', 'Location', 'Score (out of 100)', ...MS.map(m => `${m.label} (${m.w} pts)`)];
  const body = rows.map((r, i) => [r.score == null ? '-' : String(i + 1) + mv(r.loc, i + 1),!old && r.loc === NON_COMP ? r.loc + ' (non-comp)' : r.loc, `<b>${f1(r.score)}</b>`,
    ...MS.map(m => r.v[m.key] == null ? (!old && m.key === 'opus' ? `${m.fmt(0)}<br><span class="pc">0.0 pts</span>` : '-') : `${m.fmt(r.v[m.key])}<br><span class="pc">${f1(r.earned[m.key])} pts</span>`)]);   // a missing Opus audit shows as 0%
  const rankRows = store ? body.filter((_, i) => rows[i].loc === store) : body;   // one store: only its own row (its rank is kept), under the company rows
  const coLine = (c, name) => ['', name, `<b>${f1(c.score)}</b>`, ...SC_METRICS.map(m => c.v[m.key] == null ? (m.key === 'opus' ? `${m.fmt(0)}<br><span class="pc">0.0 pts</span>` : '-') : `${m.fmt(c.v[m.key])}<br><span class="pc">${f1(c.earned[m.key])} pts</span>`)];
  const coRow = old ? null : coLine(co, 'All Locations');
  const comp = old ? null : rows.filter(r => r.loc !== NON_COMP), compRow = old || comp.length === rows.length ? null : coLine(scoreCompany(comp), 'Comp Stores (excl. ' + NON_COMP + ')');   // the company without the non-comp store(s), under the all-stores total
  const cellO = t => `<span style="display:block;white-space:normal;min-width:280px;text-align:left">${t}</span>`;
  const weights = old ? tpTable('How the Score Works', ['Metric', 'Weight', 'Better when', 'Why it counts'],
    SC_OLD.map(m => [m.label, `${m.w} pts`, m.best === 'high' ? 'Higher' : 'Lower', cellO(m.why)]),
    ['Total', `${SC_OLD.reduce((t, m) => t + m.w, 0)} pts`, '', cellO('Each metric earns 0 to 100% of its weight: the best location gets all of it, the worst gets none, the rest in between by where they sit. The points earned are shown under each value. A metric with no figure for a location is left out and the score is scaled over the rest.')]) : tpTable('How the Score Works', ['Pillar', 'Metric', 'Weight', 'Target', 'Better when'],
    SC_METRICS.map(m => [SC_PILLARS[m.p][0], m.label, `${m.w} pts`, m.tlabel, m.best === 'high' ? 'Higher' : 'Lower']),
    ['Total', '', `${SC_METRICS.reduce((t, m) => t + m.w, 0)} pts`, '', '']);
  const top = ranked[0], low = ranked[ranked.length - 1];
  const avgScore = ranked.length ? ranked.reduce((t, x) => t + x.score, 0) / ranked.length : null;
  const prevCo = (!old && prevRows) ? withPrevWeek(() => scoreCompany(scoreLocations(LOCATIONS).filter(onlyMine)).score) : null;   // last week's company score (the manager's own stores)
  // a small coloured up/down arrow for a score change
  const arrow = (d, u = '') => (d == null || Math.abs(d) < 0.05) ? '' : d > 0
    ? `<span style="color:#16a34a;font-weight:700;font-size:13px">\u25b2 ${Math.abs(d).toFixed(1)}${u}</span>`
    : `<span style="color:#dc2626;font-weight:700;font-size:13px">\u25bc ${Math.abs(d).toFixed(1)}${u}</span>`;
  const coDelta = (co && prevCo != null) ? co.score - prevCo : null;
  const topDelta = top && prevScore[top.loc] != null ? top.score - prevScore[top.loc] : null;
  const belowCo = (co && low) ? co.score - low.score : null;   // how far the lowest sits below the company
  const spread = top && low && top !== low ? top.score - low.score : null;
  const prevSpread = prevRanked.length > 1 ? prevRanked[0].score - prevRanked[prevRanked.length - 1].score : null;
  // biggest mover: the location whose score moved most vs last week's scorecard
  const moves = ranked.map(r => prevScore[r.loc] != null ? { loc: r.loc, d: r.score - prevScore[r.loc] } : null).filter(Boolean);
  const mover = moves.length ? moves.reduce((a, b) => Math.abs(b.d) > Math.abs(a.d) ? b : a) : null;
  const coA = arrow(coDelta), topA = arrow(topDelta), moverA = arrow(mover?.d);
  const sub = t => `<span>${t}</span>`;
  // a location manager's aggregate is only their own stores, so it is "All Locations Score" (their granted locations), not "Company Score" (the whole company)
  const SCORE_LABEL = BOOT.user?.role === 'location' ? 'All Locations Score' : 'Company Score';
  // single-store view keeps its three cards; All Locations shows the five-card summary row (score, Top, Lowest, Spread, Biggest Mover)
  const topCardsHtml = store
    ? kcard(store + ' Score', f1(mine?.score), sub(`out of 100${old ? '' : `<br>All Locations ${f1(co.score)}`}`)) + kcard('Rank', myRank ? '#' + myRank + mv(store, myRank) : '-', sub(`of ${ranked.length} location${ranked.length === 1 ? '' : 's'}`)) + (old ? kcard('Average Score', f1(avgScore), sub(`${ranked.length} location${ranked.length === 1 ? '' : 's'} ranked`)) : kcard(SCORE_LABEL, f1(co.score), sub(`${ranked.length} location${ranked.length === 1 ? '' : 's'} ranked`)))
    : old
      ? kcard('Top Location', top ? '🏆 ' + top.loc : '-', top ? sub(`Score ${f1(top.score)} out of 100`) : sub('-')) + kcard('Lowest Score', low && low !== top ? low.loc : '-', low && low !== top ? sub(`Score ${f1(low.score)} out of 100`) : sub('-')) + kcard('Average Score', f1(avgScore), sub(`${ranked.length} location${ranked.length === 1 ? '' : 's'} ranked`))
      : kcard(SCORE_LABEL, `${f1(co.score)}${coA ? ' ' + coA : ''}`, sub(`${ranked.length} location${ranked.length === 1 ? '' : 's'} ranked`))
        + kcard('Top Location', top ? '🏆 ' + top.loc : '-', top ? sub(`${f1(top.score)}${topA ? ' · ' + topA + ' vs last wk' : ' out of 100'}`) : sub('-'))
        + kcard('Lowest Location', low && low !== top ? low.loc : '-', low && low !== top ? sub(`${f1(low.score)}${belowCo != null ? ` · <span style="color:#dc2626">${f1(belowCo)} below ${BOOT.user?.role === 'location' ? 'all locations' : 'company'}</span>` : ''}`) : sub('-'))
        + kcard('Spread (Top \u2013 Lowest)', spread != null ? f1(spread) : '-', sub(`pts${prevSpread != null ? ` · was ${f1(prevSpread)} last wk` : ''}`))
        + kcard('Biggest Mover', mover ? mover.loc : '-', mover ? sub(moverA ? `${moverA} vs last wk` : 'steady vs last wk') : sub('-'));
  const chartPanel = `<section class="card panel"><div class="panel-h"><h3>Score by Location</h3></div><div class="chartbox"><canvas id="scBar"></canvas></div></section>`;
  // one full-width row of summary cards; the Score by Location chart sits below (company view only)
  const topBlock = `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${topCardsHtml}</section>`;
  host.innerHTML = `<div class="filters" style="justify-content:space-between"><div><span class="eyebrow" style="margin:0">Scorecard${store ? ' · ' + store : ''}</span><div class="muted-line" style="margin:2px 0 0">Week ${wl.no} (${wl.range}) · ${old ? '7-day performance' : 'Only Profitability is not scored yet'}</div></div></div>
    ${topBlock}
    ${store ? '' : chartPanel}
    ${compRow ? tpTable(store ? store + ' Ranking' : 'Location Ranking', head, rankRows, coRow).replace('</tbody>', () => `<tr class="tot">${compRow.map(c => `<td>${c}</td>`).join('')}</tr></tbody>`) : tpTable(store ? store + ' Ranking' : 'Location Ranking', head, rankRows, coRow)}
    ${store ? '' : weights}
    ${old ? '' : '<div id="scKpiAll"></div>'}`;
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
  if (scChart) { scChart.destroy(); scChart = null; }
  if (document.getElementById("scBar"))
  scChart = new Chart(document.getElementById('scBar'), { type: 'bar',
    data: { labels: ranked.map(r => r.loc), datasets: [{ label: 'Score', data: ranked.map(r => +r.score.toFixed(1)), backgroundColor: ranked.map(r => store && r.loc !== store ? '#d1d5db' : '#9f7cef'), borderRadius: 4 }] },
    options: { indexAxis: 'y', animation: false, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `Score: ${c.parsed.x.toFixed(1)}` } } },
      scales: { x: { min: 0, max: 100, grid: grid(), ticks: { color: css('--muted') } }, y: { grid: grid(), ticks: { color: css('--muted') } } } } });
  requestAnimationFrame(freezeRankCols);   // the ranking table's frozen columns, sized to content
}
// The ranking table freezes its first three columns (Rank, Location, Score). Instead of hardcoded widths and offsets
// (which leave a gap when the content is narrower than the column), measure each column's real rendered width and set
// each frozen column's sticky `left` to the exact sum of the columns before it, so they hug their content with no gap.
// Must run while the tab is visible - a hidden view has zero-width cells.
function freezeRankCols(){
  const host = document.getElementById('view-scorecard');
  if (!host || host.hidden) return;
  host.querySelectorAll('.tablewrap table').forEach(table => {
    const head = table.querySelector('thead tr:last-child');
    if (!head || head.children.length < 8 || !table.getClientRects().length) return;   // only the wide ranking table, and only when laid out
    let left = 0;
    for (let i = 0; i < Math.min(3, head.children.length); i++){
      const L = Math.round(left) + 'px';
      table.querySelectorAll(`thead th:nth-child(${i + 1}),tbody td:nth-child(${i + 1})`).forEach(c => { c.style.left = L; });
      left += head.children[i].getBoundingClientRect().width;
    }
  });
}
window.addEventListener('resize', () => requestAnimationFrame(freezeRankCols));   // column widths change with the window
document.addEventListener('storechange', () => renderScorecard());   // an owner picked another store in the top bar
// the chart is drawn while its tab is hidden (zero size): redraw it at its real size when the tab opens
document.addEventListener('click', e => { if (e.target.closest?.('.tab[data-view="scorecard"]')) setTimeout(() => { fillKpis(); freezeRankCols(); if (scChart) { scChart.resize(); scChart.update('none'); } }, 0); });
