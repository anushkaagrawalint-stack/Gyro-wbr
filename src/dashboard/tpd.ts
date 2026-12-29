// @ts-nocheck
/* eslint-disable */
// Ported verbatim from reference/index.html (the source of truth for every number and layout).
// DOM-string rendering, so the types are loose; the public entry is mount() in ./main.ts and the data contract is Boot in src/lib/data/boot.ts.
import { BOOT, DATA, LOCATIONS, money, pill, sum, varPct } from './core';
import { rwRows, rwStats } from './reviews';

/* =========================================================================
   3RD PARTY DELIVERY  (Uber Eats / DoorDash)
   DATA.tpd = { ue:{loc:{...}}, dd:{loc:{...}} }  -- weekly aggregates per location, built from
   Uber Eats : UE Payment Details (sales = SUM "Sales (excl. tax)" of Completed orders; orders = count Completed;
               payout = SUM "Total payout" of ALL rows incl. refunds + ad spend; adSpend = rows "Other payments description"='Ad spend'),
               UE Order Accuracy (inaccurate orders / completed orders), UE Items with errors (missing / customisation / wrong),
               UE Order History (courier wait AE, avoidable wait AF, orders with AF>0, cancellations by merchant),
               UE Customer Delivery & Ratings (rating value), SO 7 & 90 latest week (Negative Reviews Tags -> top complaint),
               UE Downtime (uptime % = 100 - downtime %; downtime % = SUM Restaurant offline / SUM(Restaurant online + offline) per store, Oct 12-18;
               stored as ue[loc].uptime; source: WBR Input 2.xlsx > UE Downtime, 'Southwest Freeway' = Fondren)
   DoorDash  : DD Sales (gross sales and orders minus fully-cancelled rows), DD Payout (SUM Net total, all rows),
               DD Operations (error orders I / total orders G, waits Q,R, uptime T, cancellations N, ratings X,AA,AB),
               DD Promo (spend = customer discounts funded by you + marketing fees; ROAS = sales / spend),
               DD Sponsor (spend = marketing fees + DoorDash marketing credit; ROAS = sales / spend)
   Store names -> locations: UE 'Southwest Freeway' = Fondren; DD 'Waterview Town Center Dr' = Richmond.
   ========================================================================= */
export let tpMode = 'ue';
document.getElementById('tpSeg').innerHTML = `<button data-m="ue" class="on">Uber Eats</button><button data-m="dd">DoorDash</button>`;   // ezCater moved to the Catering tab's ezCater sub-tab
document.getElementById('tpSeg').addEventListener('click', e => { const b=e.target.closest('button'); if(!b) return; tpMode=b.dataset.m;
  document.querySelectorAll('#tpSeg button').forEach(x=>x.classList.toggle('on',x===b)); renderTpd(); });

export const noEm = s => String(s ?? '').replace(/\u2014/g, '-');      // names coming from the data never show an em dash
export const DASH = '<span class="empty">-</span>';
export const div  = (a,b) => (b ? a/b : null);
export const T_m0 = v => (v==null||isNaN(v)) ? DASH : money(v);
export const T_p1 = v => (v==null||!isFinite(v)) ? DASH : v.toFixed(1)+'%';
export const toAcc = e => (e == null || !isFinite(e)) ? null : 100 - e;   // order accuracy = 100% - order error rate (as shown for ezCater)
export const T_x2 = v => (v==null||!isFinite(v)) ? DASH : v.toFixed(2)+'×';
const T_rp = v => (v==null||!isFinite(v)) ? DASH : `<span class="vp">${v.toFixed(2)}</span>`;   // a rating as a plain pill the colour rules can paint (not the whole cell)
export const T_r2 = v => (v==null||!isFinite(v)) ? DASH : v.toFixed(2);
export const T_n  = v => (v==null||isNaN(v)) ? DASH : Math.round(v).toLocaleString('en-US');
export const T_ms = v => { if(v==null||isNaN(v)) return DASH; const t=Math.round(v*60); return `${Math.floor(t/60)} min ${t%60} sec`; };
export const vp   = (txt,cls) => `<span class="vp ${cls}">${txt}</span>`;
export const errPill  = v => (v==null||!isFinite(v)) ? DASH : vp(v.toFixed(1)+'%', v>=2?'neg':v>=.5?'flat':'pos');
export const WAIT_GOOD = 0.5, WAIT_BAD = 1;                                                    // avoidable wait (minutes): under 30 sec green, 30 to 60 sec amber, over 60 sec red
export const waitPill = v => (v==null||isNaN(v)) ? DASH : vp(T_ms(v).replace(/<.*?>/g,''), v>=WAIT_BAD?'neg':v>=WAIT_GOOD?'flat':'pos');
export const roasPill = v => (v==null||!isFinite(v)) ? DASH : vp(v.toFixed(2)+'×', v>=4?'pos':'flat');
export const noOther = s => (s || '').split(',').map(x => x.trim()).filter(x => x && x.toLowerCase() !== 'other').join(', ');   // Top Complaint never lists the generic "Other" tag
export const note = t => `<span style="display:block;text-align:inherit;font:500 9.7px var(--sans);white-space:normal;min-width:170px">${t||DASH}</span>`;
export const kcard = (k,v,sub) => `<div class="card kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${sub}</div></div>`;
export const VLW = '<span>Var $: -<br>Var%: - vs LW</span>', VLW1 = '<span>Var: -<br>Var%: - vs LW</span>', VLW2 = '<span>Var%: - vs LW</span>';

export function tpTable(title, head, rows, tot, groups){
  const starts = new Set(); let cum = 0; (groups || []).forEach(([t, s], gi) => { if (gi > 0) starts.add(cum); cum += s; });      // first column of every group after the first
  const gs = i => starts.has(i) ? ' class="gstart"' : '';
  let top = '', sub = '';
  if (groups) {                                                       // labelled group -> label on top, column names underneath; unlabelled group -> its header cells span both rows
    let at = 0;
    groups.forEach(([t, s], gi) => {
      if (t) { top += `<th colspan="${s}" class="grp${gi > 0 ? ' gstart' : ''}">${t}</th>`; for (let k = 0; k < s; k++) sub += `<th${gs(at + k)}>${head[at + k]}</th>`; }
      else for (let k = 0; k < s; k++) top += `<th rowspan="2"${gs(at + k)}>${head[at + k]}</th>`;
      at += s;
    });
    top = `<tr>${top}</tr>`; sub = `<tr>${sub}</tr>`;
  } else sub = `<tr>${head.map((h, i) => `<th${gs(i)}>${h}</th>`).join('')}</tr>`;
  return `<section class="card panel"><div class="panel-h"><span class="t-title">${title}</span><button class="dl" title="Download table">⤓</button></div>
    <div class="tablewrap"><table style="min-width:${Math.max(760, head.length*105)}px"><thead>${top}${sub}</thead>
    <tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${gs(i)}>${c}</td>`).join('')}</tr>`).join('')}${tot ? `<tr class="tot">${tot.map((c, i) => `<td${gs(i)}>${c}</td>`).join('')}</tr>` : ''}</tbody></table></div></section>`;
}
export function tpExt(d){   // add weighted fields so totals can be derived by plain summation
  const x = { ...d };
  x.waitW = (d.waitMin||0)*(d.delivered||0); x.avoidW = (d.avoidWaitMin||0)*(d.delivered||0);
  x.upSum = d.uptime ?? 0; x.upN = d.uptime==null ? 0 : 1;
  return x;
}
export function tpSum(o){ const t={}; LOCATIONS.forEach(l => Object.entries(tpExt(o[l]||{})).forEach(([k,v]) => { if(typeof v==='number') t[k]=(t[k]||0)+v; })); return t; }

export const trophy = (side, l) => BOOT.deliveryStatus?.[side]?.[l] === (side === 'ue' ? 'Top Eats' : 'Most Loved') ? '🏆 ' + l : l;   // admin-chosen Top Eats (Uber Eats) / Most Loved (DoorDash) restaurants get a trophy in the sales table
const esc0 = t => String(t ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;');
// a table of the "UBER EATS-DOOR DASH" tab: cells as the sheet shows them, the All Stores row as the total row; cell(row, text, header) and name(location) may change a cell
function sheetTable(title, tb, cell, name){
  const fmt = r => r.map((c, i) => i === 0 ? (name && r[0] !== 'All Stores' ? name(r[0]) : esc0(r[0])) : cell ? cell(r, esc0(c), tb.head[i]) : esc0(c));
  const tot = tb.rows.find(r => r[0] === 'All Stores');
  return tpTable(title, tb.head.map(esc0), tb.rows.filter(r => r !== tot).map(fmt), tot ? fmt(tot) : null);
}
const payPct = tb => {   // adds a "% of Net Payout" column (net payout as a share of total sales) to the right of Net Payout
  const p = tb.head.findIndex(h => /^net payout/i.test(h)), s = tb.head.findIndex(h => /^total sales/i.test(h));
  if (p < 0 || s < 0) return tb;
  const num = v => parseFloat(String(v).replace(/[$,%s]/g, ''));
  const ins = (a, v) => [...a.slice(0, p + 1), v, ...a.slice(p + 1)];
  return { ...tb, head: ins(tb.head, '% of Net Payout'), rows: tb.rows.map(r => ins(r, num(r[s]) ? T_p1(num(r[p]) / num(r[s]) * 100) : DASH)) };
};
const lyCols = tb => {   // moves the sheet's "Sales LY" column to the right of Total Sales and adds "Var % vs LY" after it (the cell holds the number; the cell callback draws the pill)
  const l = tb.head.findIndex(h => /^sales ly$/i.test(h)), s = tb.head.findIndex(h => /^total sales/i.test(h));
  if (l < 0 || s < 0) return tb;
  const num = v => parseFloat(String(v).replace(/[$,%\s]/g, ''));
  const mv = (a, extra) => { const b = a.filter((_, i) => i !== l), at = b.findIndex((_, i) => i === (l < s ? s - 1 : s)); return [...b.slice(0, at + 1), ...extra, ...b.slice(at + 1)]; };
  return { ...tb, head: mv(tb.head, ['Sales LY', 'Var % vs LY']), rows: tb.rows.map(r => {
    const ly = num(r[l]), cur = num(r[s]);
    return mv(r, [isNaN(ly) ? '' : money(ly), isNaN(ly) || !ly || isNaN(cur) ? '' : String((cur - ly) / ly * 100)]);
  }) };
};
const dropCol = (tb, re) => { const i = tb.head.findIndex(h => re.test(h)); return i < 0 ? tb : { ...tb, head: tb.head.filter((_, k) => k !== i), rows: tb.rows.map(r => r.filter((_, k) => k !== i)) }; };   // removes a sheet column by header
const opsAcc = tb => {   // adds an "Accuracy" column (100% - order error rate) right of Avoidable Wait Time; "Menu Conversion Rate" is shown as "Conversion Rate"
  const e = tb.head.findIndex(h => /^avoidable wait time/i.test(h)), er = tb.head.findIndex(h => /^order error rate/i.test(h));
  const head = tb.head.map(h => /^menu conversion rate$/i.test(h) ? 'Conversion Rate' : h);
  if (e < 0 || er < 0) return { ...tb, head };
  const ins = (a, v) => [...a.slice(0, e + 1), v, ...a.slice(e + 1)];
  return { ...tb, head: ins(head, 'Accuracy'), rows: tb.rows.map(r => { const x = parseFloat(String(r[er]).replace(/[^0-9.\-]/g, '')); return ins(r, isNaN(x) ? DASH : T_p1(100 - x)); }) };
};
// the headline figures of a platform for one week's 3rd Party Delivery data T (this week's, or the week before's) and that week's Uber Eats ads
const shvOf = (tb, re) => { const i = tb ? tb.head.findIndex(h => re.test(h)) : -1, r = tb?.rows.find(x => x[0] === 'All Stores'), v = i >= 0 && r ? parseFloat(String(r[i]).replace(/[$,%\s]/g, '')) : NaN; return isNaN(v) ? null : v; };
export function ueFigs(T, ads){
  const tot = tpSum(T?.ue || {}), SH = T?.sheet, a = (ads || []).reduce((t, x) => ({ sales: t.sales + (x.sales || 0), spend: t.spend + (x.spend || 0) }), { sales: 0, spend: 0 });
  return { sales: shvOf(SH?.uePerf, /^total sales/i) ?? tot.sales, ord: shvOf(SH?.uePerf, /^order volume/i) ?? tot.orders, pay: shvOf(SH?.uePerf, /^net payout/i) ?? tot.payout,
    err: shvOf(SH?.ueOps, /^order error rate/i) ?? div(tot.inaccurate, tot.accOrders) * 100, roas: a.spend ? a.sales / a.spend : null };
}
export function ddFigs(T){
  const tot = tpSum(T?.dd || {});
  return { sales: tot.sales, ord: tot.orders, pay: tot.payout, err: div(tot.errOrders, tot.opsOrders) * 100, pRoas: div(tot.pSales, tot.pSpend), sRoas: div(tot.sSales, tot.sSpend) };
}
// "vs LW" text of a card: the change from last week's figure (dollars, a count, a rate, or a ROAS)
const okN = v => v != null && isFinite(v);
const sgn = (d, f) => d < 0 ? '(' + f(-d) + ')' : f(d);
export const vsLW = (kind, c, p) => {
  if (!okN(c) || !okN(p)) return kind === 'm' ? VLW : kind === 'n' ? VLW1 : kind === 'r' ? VLW2 : '<span>Var: -<br>Var%: - vs LW</span>';
  const vp = pill(varPct(c, p));   // the same colour pill as the tables' Var % columns
  if (kind === 'm') return `<span>Var $: ${sgn(c - p, v => money(v))}<br>Var%: ${vp} vs LW</span>`;
  if (kind === 'n') return `<span>Var: ${sgn(c - p, v => T_n(v))}<br>Var%: ${vp} vs LW</span>`;
  if (kind === 'r') return `<span>Var%: ${vp} vs LW</span>`;
  return `<span>Var: ${sgn(c - p, v => v.toFixed(2) + '×')}<br>Var%: ${vp} vs LW</span>`;
};
// "vs LY" text of the Total Sales card: the change from last year's sales
export const vsLY = (c, ly) => !okN(c) || !okN(ly) || !ly ? '<span>Var $: -<br>Var%: - vs LY</span>' : `<span>Var $: ${sgn(c - ly, v => money(v))}<br>Var%: ${pill(varPct(c, ly))} vs LY</span>`;
// ezCater per location from the Performance and Reviews tabs: sales, orders and the stars given.
// Two layouts: one row per store (Caterer Name, Order Count, Food Total: Food Total is the sales, Order Count the volume) or one row per order (Store, Order value, Rating).
export function ezBy(EZ){
  const P = EZ?.perf, R = EZ?.reviews, by = {};
  if (!P) return by;
  const ix = n => P.head.findIndex(h => h.toLowerCase() === n), num = s => parseFloat(String(s).replace(/[$, ]/g, ''));
  const mk = l => by[l] ||= { sales: 0, orders: 0, rs: 0, rn: 0 };
  const iN = ix('caterer name'), iC = ix('order count'), iF = ix('food total');
  if (iN >= 0 && iC >= 0 && iF >= 0) { P.rows.forEach(x => { const o = mk(x[iN]), v = num(x[iF]), n = num(x[iC]); if (!isNaN(v)) o.sales += v; if (!isNaN(n)) o.orders += n; }); return by; }
  const iO = ix('order #'), iS = ix('store'), iV = ix('order value'), iR = ix('rating');
  const stars = {}; (R?.rows || []).forEach(x => { const o = String(x[0]).replace(/^order *# */i, '').trim(), v = parseFloat(x[1]); if (!isNaN(v)) stars[o] = v; });   // the Reviews tab: stars per order
  P.rows.forEach(x => { const o = mk(x[iS]), v = num(x[iV]); if (!isNaN(v)) o.sales += v; o.orders++;
    const st = stars[String(x[iO]).trim()] ?? parseFloat(x[iR]); if (!isNaN(st)) { o.rs += st; o.rn++; } });
  return by;
}
// ezCater headline figures of a week's ez data (this week's, or the week before's): sales, orders, AOV and order accuracy (100% - issues / orders)
export function ezTotals(EZ){
  if (!EZ?.perf) return {};
  const by = ezBy(EZ);
  LOCATIONS.forEach(l => { by[l] ||= { sales: 0, orders: 0, rs: 0, rn: 0 }; });
  const names = LOCATIONS.concat(Object.keys(by).filter(l => !LOCATIONS.includes(l)));
  const sales = names.reduce((s, l) => s + by[l].sales, 0), ord = names.reduce((s, l) => s + by[l].orders, 0);
  const O = EZ.ops; let err = null;
  if (O) { const oI = O.head.findIndex(h => h.toLowerCase() === 'issue count'); err = O.rows.reduce((t, x) => t + (parseFloat(x[oI]) || 0), 0); }
  return { sales, ord, aov: div(sales, ord), acc: err != null && ord ? 100 - err / ord * 100 : null };
}
export function renderTpd(){
  const SHEET = DATA.tpd?.sheet;
  // a scoped location-role login (a multi-store manager viewing their stores): use the computed tables, not the
  // uploaded sheet. The sheet's "All Stores" row is the whole company (all 7) and is stripped server-side when the
  // person cannot see every store, so it would otherwise leave no total row; the computed total sums only their stores.
  const useSheet = BOOT.user?.role !== 'location';
  const S = DATA.tpd?.[tpMode] || {}, tot = tpSum(S), L = LOCATIONS.map(l => [l, tpExt(S[l]||{}), S[l]||{}]);
  let kp = '', html = '';
  if(tpMode==='ue'){
    const err = d => div(d.inaccurate, d.accOrders)*100;
    // cards follow the tables on screen: with the tab's tables they read its All Stores row
    const shv = (tb, re) => { const i = tb ? tb.head.findIndex(h => re.test(h)) : -1, r = tb?.rows.find(x => x[0] === 'All Stores'), v = i >= 0 && r ? parseFloat(String(r[i]).replace(/[$,%\s]/g, '')) : NaN; return isNaN(v) ? null : v; };
    const cSales = shv(SHEET?.uePerf, /^total sales/i) ?? tot.sales, cPay = shv(SHEET?.uePerf, /^net payout/i) ?? tot.payout, cOrd = shv(SHEET?.uePerf, /^order volume/i) ?? tot.orders, cErr = shv(SHEET?.ueOps, /^order error rate/i) ?? err(tot);
    const fc = ueFigs(DATA.tpd, DATA.ueAds), fp = DATA.prev?.tpd ? ueFigs(DATA.prev.tpd, DATA.prev.ueAds) : {};   // fp: the week before, when it is in the dashboard
    kp = kcard('Total Sales', T_m0(cSales), vsLW('m', cSales, fp.sales) + '<br>' + vsLY(cSales, shv(SHEET?.uePerf, /^sales ly$/i))) + kcard('Number of Orders', T_n(cOrd), vsLW('n', cOrd, fp.ord)) +
         kcard('Total Net Payout', T_m0(cPay), vsLW('m', cPay, fp.pay)) + kcard('Order Accuracy', T_p1(toAcc(cErr)), vsLW('r', toAcc(cErr), toAcc(fp.err))) +
         kcard('ROAS', T_x2(fc.roas), vsLW('x', fc.roas, fp.roas));   // Uber Eats ads: ad sales / ad spend over every campaign
    // when the week has the "UBER EATS-DOOR DASH" tab, its tables are shown as they are; the Avg Rating column comes from the Uber Eats ratings of Reviews & Ratings (7 Days)
    const ue7 = rwRows('7').cur.filter(r => r[0]==='Uber Eats');
    html += SHEET?.uePerf && useSheet ? sheetTable('UE Performance by Location', payPct(lyCols(SHEET.uePerf)), (r, c, h) => /^var % vs ly/i.test(h) ? (c === '' ? DASH : pill(parseFloat(c))) : /^avg rating/i.test(h) ? T_rp(rwStats(ue7, ['Uber Eats'], r[0]==='All Stores' ? null : r[0]).rating) : /complaint/i.test(h) ? note(c) : c, l => trophy('ue', l)) :
    tpTable('UE Performance by Location',
      ['Location','Total Sales','Net Payout','% of Net Payout','Order Volume','AOV','Avg Rating - Weekly','Top Complaint'],
      L.map(([l,d,raw]) => [trophy('ue',l), T_m0(d.sales), T_m0(d.payout), T_p1(div(d.payout,d.sales)*100), T_n(d.orders), T_m0(div(d.sales,d.orders)), T_rp(div(d.ratSum,d.ratN)), note(noOther(raw.topComplaint))]),
      ['All Stores', T_m0(tot.sales), T_m0(tot.payout), T_p1(div(tot.payout,tot.sales)*100), T_n(tot.orders), T_m0(div(tot.sales,tot.orders)), T_rp(div(tot.ratSum,tot.ratN)), DASH]);
    const ops = d => [errPill(err(d)), T_n(d.missing||0), T_n(d.wrong||0), waitPill(div(d.avoidSum,d.avoidN)), T_p1(100 - err(d)),
                      T_n(d.avoidOrders||0), T_p1(div(d.avoidCancels||0,d.orders)*100), T_p1(div(d.upSum,d.upN))];
    html += SHEET?.ueOps && useSheet ? sheetTable('UE Operations by Location', opsAcc(dropCol(SHEET.ueOps, /courier wait/i)), (r, c, h) => {   // same colour pills as the rest of the table, from the numbers (never the sheet's colours); courier wait removed
      const x = parseFloat(String(c).replace(/[^0-9.]/g, ''));
      if (/^order error rate/i.test(h)) return isNaN(x) ? c : vp(c, x>=2?'neg':x>=.5?'flat':'pos');
      if (/^avoidable wait time/i.test(h)) { const m = /(\d+)\s*min\s*(\d+)\s*sec/i.exec(c), v = m ? +m[1] + +m[2]/60 : NaN; return isNaN(v) ? c : vp(c, v>=WAIT_BAD?'neg':v>=WAIT_GOOD?'flat':'pos'); }
      return c; }) :
    tpTable('UE Operations by Location',
      ['Location','Order Error Rate (%)','Missing Items','Wrong Order/Item','Avoidable Wait Time','Accuracy','Orders With Avoidable Wait','Avoidable Cancellation Rate','Uptime (%)'],
      L.map(([l,d]) => [l, ...ops(d)]), ['All Stores', ...ops(tot)]);
    // Uber Eats ads: one row per campaign (the "UE ADS" tab); only shown when the week has it
    const ads = (DATA.ueAds || []).slice().sort((x,y) => y.sales - x.sales);
    if (ads.length) {
      const esc = t => String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;');
      const usd2 = v => v==null || isNaN(v) ? DASH : '$' + v.toFixed(2), pc1 = v => v==null || isNaN(v) ? DASH : v.toFixed(1) + '%', nn = v => v==null ? DASH : T_n(v);
      const sum = k => ads.reduce((t,r) => t + (r[k]||0), 0), hasNew = ads.some(r => r.newCustomers != null);
      const T = { sales:sum('sales'), spend:sum('spend'), imp:sum('impressions'), clk:sum('clicks'), ord:sum('orders'), nc:sum('newCustomers') };
      const r = a => [usd2(a.sales), usd2(a.spend), a.spend ? T_x2(a.sales/a.spend) : DASH, T_n(a.impressions), T_n(a.clicks), pc1(a.ctr), T_n(a.orders), pc1(a.conv), usd2(a.cpo)];
      html += tpTable('Uber Eats Ads',
        ['Campaign Name','Location','Sales ($)','Ad Spend ($)','ROAS','Impressions','Clicks','CTR (%)','Orders','Conversion Rate (Orders/Clicks)','Cost Per Order'],
        ads.map(a => [esc(a.campaign), esc(a.location), ...r(a)]),
        ['Total', '', usd2(T.sales), usd2(T.spend), T.spend ? T_x2(T.sales/T.spend) : DASH, T_n(T.imp), T_n(T.clk), T.imp ? pc1(T.clk/T.imp*100) : DASH, T_n(T.ord), T.clk ? pc1(T.ord/T.clk*100) : DASH, T.ord ? usd2(T.spend/T.ord) : DASH]);
    }
  } else {
    const err = d => div(d.errOrders, d.opsOrders)*100, pR = d => div(d.pSales,d.pSpend), sR = d => div(d.sSales,d.sSpend);
    const dp = DATA.prev?.tpd ? ddFigs(DATA.prev.tpd) : {};
    kp = kcard('Total Sales', T_m0(tot.sales), vsLW('m', tot.sales, dp.sales) + '<br>' + vsLY(tot.sales, tot.salesLY)) + kcard('Number of Orders', T_n(tot.orders), vsLW('n', tot.orders, dp.ord)) +
         kcard('Total Net Payout', T_m0(tot.payout), vsLW('m', tot.payout, dp.pay)) + kcard('Order Accuracy', T_p1(toAcc(err(tot))), vsLW('r', toAcc(err(tot)), toAcc(dp.err))) +
         kcard('Promo ROAS', T_x2(pR(tot)), vsLW('x', pR(tot), dp.pRoas)) + kcard('Sponsor ROAS', T_x2(sR(tot)), vsLW('x', sR(tot), dp.sRoas));
    html += tpTable('DD Performance by Location',
      ['Location','Total Sales ($)','Sales LY','Var % vs LY','Net Payout ($)','% of Net Payout','Order Volume','AOV','Top Complaints'],
      L.map(([l,d,raw]) => [trophy('dd',l), T_m0(d.sales), d.salesLY==null ? DASH : T_m0(d.salesLY), d.salesLY ? pill(varPct(d.sales, d.salesLY)) : DASH, T_m0(d.payout), T_p1(div(d.payout,d.sales)*100), T_n(d.orders), T_m0(div(d.sales,d.orders)), note(noOther(raw.topComplaint))]),
      ['All Stores', T_m0(tot.sales), tot.salesLY ? T_m0(tot.salesLY) : DASH, tot.salesLY ? pill(varPct(tot.sales, tot.salesLY)) : DASH, T_m0(tot.payout), T_p1(div(tot.payout,tot.sales)*100), T_n(tot.orders), T_m0(div(tot.sales,tot.orders)), DASH]);
    // Love / Like / Dislike calculated from Superorder (SO 7 & 90) DoorDash star counts of the latest week.
    // Mapping (index 0 = 5 star ... 4 = 1 star): Love = 5 star, Like = 4 star, Dislike = 3, 2 and 1 star.
    const dd7 = rwRows('7').cur.filter(r => r[0]==='DoorDash');
    const DD_MAP = { love:[0], like:[1], dislike:[2,3,4] };
    const soRate = loc => { const s = rwStats(dd7, ['DoorDash'], loc), sum = ix => ix.reduce((a,i) => a + s.s[i], 0);
      return { ratN:s.n, loved:sum(DD_MAP.love), like:sum(DD_MAP.like), dislike:sum(DD_MAP.dislike) }; };
    const rate = d => { const n=d.ratN;
      return [n? vp(T_p1(d.loved/n*100), d.loved/n>=.5?'pos':'neg') : DASH, n? vp(T_p1(d.like/n*100),'pos') : DASH, n? vp(T_p1(d.dislike/n*100), d.dislike? 'neg':'pos') : DASH, T_n(n)]; };
    html += SHEET?.ddRating && useSheet ? sheetTable('DD Rating Distribution by Location', SHEET.ddRating, (r, c, h) => {   // same colour pills as before: Love green from 50%, Like green, Dislike red when above 0
      const x = parseFloat(String(c).replace(/[^0-9.]/g, ''));
      if (isNaN(x)) return c;
      if (/^love/i.test(h)) return vp(c, x>=50?'pos':'neg');
      if (/^like/i.test(h)) return vp(c, 'pos');
      if (/^dislike/i.test(h)) return vp(c, x>0?'neg':'pos');
      return c; }) :
    tpTable('DD Rating Distribution by Location', ['Location','Love (%)','Like (%)','Dislike (%)','Total Reviews'],
      LOCATIONS.map(l => [l, ...rate(soRate(l))]), ['All Stores', ...rate(soRate(null))]);
    const ops = d => [errPill(err(d)), T_n(d.errOrders), T_m0(d.errCharges), waitPill(div(d.avoidW,d.delivered)), T_p1(100 - err(d)),
                      T_n(d.cancels), T_n(d.avoidCancels), T_p1(div(d.avoidCancels||0,d.opsOrders)*100), T_p1(div(d.upSum,d.upN))];
    html += tpTable('DD Operations by Location',
      ['Location','Order Error Rate (%)','Missing/Incorrect Orders','Error Charges ($)','Avoidable Wait Time','Accuracy','Cancelled Orders','Avoidable Cancellations','Avoidable Cancellation Rate (%)','Store Uptime (%)'],
      L.map(([l,d]) => [l, ...ops(d)]), ['All Stores', ...ops(tot)]);
    const pr = d => [T_m0(d.pSales), T_m0(d.pSpend), T_n(d.pOrders), roasPill(pR(d)),
                     T_n(d.sImpr), T_n(d.sClicks), T_p1(div(d.sClicks,d.sImpr)*100), T_m0(d.sSales), T_m0(d.sSpend), T_n(d.sOrders), roasPill(sR(d)),
                     T_n((d.pOrders||0)+(d.sOrders||0))];
    html += tpTable('DD Promotions & Sponsored Ads',
      ['Location','Sales ($)','Promo Spend ($)','Orders from Promo','ROAS','Impressions','Clicks','CTR (%)','Sales ($)','Ad Spend ($)','Orders from Sponsor','ROAS','Overall Orders (Ads + Promos)'],
      L.map(([l,d]) => [l, ...pr(d)]), ['All Stores', ...pr(tot)],
      [['',1],['Promotions',4],['Sponsored',7],['',1]]);
  }
  document.getElementById('tpKpis').innerHTML = kp;
  document.getElementById('tpTables').innerHTML = html;
}

// ezCater (moved out of the 3rd Party Delivery tab): renders into the Catering tab's ezCater sub-tab (#ct-ezcater)
export function renderEzcater(){
  const host = document.getElementById('ct-ezcater'); if (!host) return;
  const EZ = DATA.tpd?.ez || {}, P = EZ.perf, R = EZ.reviews, O = EZ.ops;
  if (!P) { host.innerHTML = '<section class="card panel"><div class="panel-h"><span class="t-title">ezCater</span></div><p class="note">No ezCater data in this week.</p></section>'; return; }
  const by = ezBy(EZ);
  LOCATIONS.forEach(l => { by[l] ||= { sales: 0, orders: 0, rs: 0, rn: 0 }; });   // a location with no ezCater data keeps its row, at 0
  const names = LOCATIONS.concat(Object.keys(by).filter(l => !LOCATIONS.includes(l)));
  const T = names.reduce((t, l) => ({ sales: t.sales + by[l].sales, orders: t.orders + by[l].orders, rs: t.rs + by[l].rs, rn: t.rn + by[l].rn }), { sales: 0, orders: 0, rs: 0, rn: 0 });
  const row = (n, o) => [n, T_m0(o.sales), T_n(o.orders), T_m0(o.orders ? div(o.sales, o.orders) : 0), o.rn ? T_rp(div(o.rs, o.rn)) : 'NA'];   // AOV = sales / orders
  // the EzCater (Ops) tab: one row per delivery with its Issue Count and Issue List; aggregated so the issues feed the Order Accuracy card and the Operations table
  let op = null, oT = null;
  if (O) {
    const ox = n => O.head.findIndex(h => h.toLowerCase() === n), oS = ox('store name'), oI = ox('issue count'), oL = ox('issue list'), oN = ox('order #');
    op = {};
    LOCATIONS.forEach(l => { op[l] = { err: 0, types: [], orders: [] }; });
    O.rows.forEach(x => { const o = op[x[oS]] ||= { err: 0, types: [], orders: [] }, k = parseFloat(x[oI]) || 0, t = String(x[oL] ?? '').trim(), no = oN >= 0 ? String(x[oN] ?? '').trim() : '';
      o.err += k; if (t && t !== '--' && !o.types.includes(t)) o.types.push(t);
      if (k > 0 && no) o.orders.push({ id: no, issue: t && t !== '--' ? t : '' }); });   // an order that had an issue, kept with its issue for the Order # cell
    oT = Object.values(op).reduce((t, o) => ({ err: t.err + o.err, types: t.types.concat(o.types.filter(x => !t.types.includes(x))), orders: t.orders.concat(o.orders) }), { err: 0, types: [], orders: [] });
  }
  const ezAcc = oT && T.orders ? 100 - oT.err / T.orders * 100 : null;   // company order accuracy = 100% - (total issues / total orders); '-' when the week has no ezCater Ops tab
  const ezAov = div(T.sales, T.orders), fp = DATA.prev?.tpd?.ez ? ezTotals(DATA.prev.tpd.ez) : {};   // fp: last week's ezCater figures, when the week before is in the dashboard
  const kp = kcard('Total Sales', T_m0(T.sales), vsLW('m', T.sales, fp.sales)) + kcard('Number of Orders', T_n(T.orders), vsLW('n', T.orders, fp.ord)) +
       kcard('AOV', T_m0(ezAov), vsLW('m', ezAov, fp.aov)) + kcard('Order Accuracy', ezAcc == null ? DASH : T_p1(ezAcc), vsLW('r', ezAcc, fp.acc));
  let html = tpTable('ezCater Performance', ['Location', 'Sales', 'Order Volume', 'AOV', 'Rating'], names.map(l => row(l, by[l])), row('All Stores', T));
  if (O) {
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // Order #: nothing when no flagged order, the id when there is one, a dropdown of "id - issue" when there are several
    const ordCell = os => !os.length ? DASH : os.length === 1 ? esc(os[0].id) :
      `<select class="ezord">${os.map(x => `<option>${esc(x.id)}${x.issue ? ' - ' + esc(x.issue) : ''}</option>`).join('')}</select>`;
    const oRow = (n, o, ord) => { const er = ord ? o.err / ord * 100 : null, all = n === 'All Stores'; return [n, er == null ? 'NA' : T_p1(er), er == null ? 'NA' : T_p1(100 - er), T_n(o.err), all ? DASH : ordCell(o.orders), all ? DASH : (o.types.length ? esc(o.types.join('; ')) : '-')]; };
    html += tpTable('ezCater Operations', ['Location', 'Error Rate %', 'Accuracy', 'Orders With Error', 'Order #', 'Error Type'], Object.keys(op).map(l => oRow(l, op[l], by[l]?.orders)), oRow('All Stores', oT, T.orders));
  }
  host.innerHTML = `<section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${kp}</section>` + html;
}

