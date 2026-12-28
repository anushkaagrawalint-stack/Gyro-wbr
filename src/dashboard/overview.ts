// @ts-nocheck
/* eslint-disable */
// Ported verbatim from reference/index.html (the source of truth for every number and layout).
// DOM-string rendering, so the types are loose; the public entry is mount() in ./main.ts and the data contract is Boot in src/lib/data/boot.ts.
import { Chart, DATA, LOCATIONS, PERIODS, css, grid, money, monthLabel, pct, pill, sum, usdTip, varPct, view, weekLabels } from './core';

export const salesChart = new Chart(document.getElementById('salesChart'), {
  type:'bar',
  data:{ labels:LOCATIONS, datasets:[
    { label:'Actual', data:[], backgroundColor:'#9f7cef', borderRadius:4 },
    { label:'LY',     data:[], backgroundColor:'rgba(209,213,219,0.7)', borderRadius:4 },
    { label:'Budget', data:[], backgroundColor:'#93c5fd', borderRadius:4 },
    { label:'Last Week', data:[], backgroundColor:'#f9a8d4', borderRadius:4 } ]},
  options:{ maintainAspectRatio:false,
    plugins:{ legend:{ position:'bottom', labels:{ boxWidth:36, boxHeight:12, color:css('--muted') } }, tooltip:{ callbacks:{ label:usdTip } } },
    scales:{ y:{ beginAtZero:true, grid:grid(), ticks:{ color:css('--muted'), callback:v=>v.toLocaleString('en-US') } },
             x:{ grid:grid(), ticks:{ color:css('--muted'), maxRotation:25 } } } }
});
export const varChart = new Chart(document.getElementById('varChart'), {
  type:'bar',
  data:{ labels:LOCATIONS, datasets:[{ label:'Var % vs LY', data:[], borderRadius:4,
    backgroundColor:ctx => (ctx.raw??0) < 0 ? 'rgba(220,38,38,0.75)' : '#b99af3' }]},
  options:{ maintainAspectRatio:false, plugins:{ legend:{ display:false }, tooltip:{ callbacks:{ label:c => { const v = c.parsed.y; return `${c.dataset.label}: ${v < 0 ? '('+Math.abs(v).toFixed(1)+'%)' : v.toFixed(1)+'%'}`; } } } },   // negative variances in brackets
    scales:{ y:{ grid:grid(), ticks:{ color:css('--muted'), callback:v => v < 0 ? '('+Math.abs(v)+'%)' : v+'%' } },
             x:{ grid:grid(), ticks:{ color:css('--muted') } } } }
});

/* ---------- render (works for blank and populated DATA) ---------- */
export function render(){
  document.getElementById('tbody').closest('table').classList.toggle('lwoff2', view.period !== 'weekly');   // the LW and Var vs LW columns are for the weekly view only
  const P = PERIODS[view.period], d = DATA[view.period] || {};
  const A = d.actual, L = d.ly, B = d.bud, W = d.lw;
  const T = d.totals || {};
  const tA = T.actual ?? sum(A), tL = T.ly ?? sum(L), tB = T.bud ?? sum(B), tW = T.lw ?? sum(W);

  document.getElementById('kTotalLabel').textContent = P.title;
  document.getElementById('kTotal').textContent = money(tA);
  // all sales comparisons live under the one Total Sales card now (vs LW, then vs LY), like the 3rd Party Delivery card
  document.getElementById('kTotalD').innerHTML = `Var $: ${tA==null||tW==null?'-':money(tA-tW)}<br>Var%: ${pill(varPct(tA,tW))} vs LW<br>Var $: ${tA==null||tL==null?'-':money(tA-tL)}<br>Var%: ${pill(varPct(tA,tL))} vs LY`;

  // total orders (transactions) and average order value (sales / orders), with the same vs LW / vs LY comparisons
  const tOrd = kind => { let s = null; for (const loc of LOCATIONS) { const v = d.ord?.[loc]?.[kind]; if (v != null) s = (s || 0) + v; } return s; };
  const oA = tOrd('actual'), oL = tOrd('ly'), oW = tOrd('lw');
  const nf = v => v == null || !isFinite(v) ? '-' : Math.round(v).toLocaleString('en-US');
  const nSgn = x => x < 0 ? '(' + nf(-x) + ')' : nf(x);
  const ordCmp = (c, p, lab) => c == null || p == null ? `Var: -<br>Var%: - vs ${lab}` : `Var: ${nSgn(c - p)}<br>Var%: ${pill(varPct(c, p))} vs ${lab}`;
  document.getElementById('kOrdLabel').textContent = P.title.replace('Sales', 'Orders');
  document.getElementById('kOrd').textContent = nf(oA);
  document.getElementById('kOrdD').innerHTML = `${ordCmp(oA, oW, 'LW')}<br>${ordCmp(oA, oL, 'LY')}`;
  const aov = oA ? tA / oA : null, aovW = oW ? tW / oW : null, aovL = oL ? tL / oL : null;
  const aovCmp = (c, p, lab) => c == null || p == null ? `Var $: -<br>Var%: - vs ${lab}` : `Var $: ${money(c - p)}<br>Var%: ${pill(varPct(c, p))} vs ${lab}`;
  document.getElementById('kAov').textContent = money(aov);
  document.getElementById('kAovD').innerHTML = `${aovCmp(aov, aovW, 'LW')}<br>${aovCmp(aov, aovL, 'LY')}`;

  const m = DATA.weekly?.meta || {};   // header is the same for every period filter
  document.getElementById('weekOf').textContent    = `Week of ${m.weekOf || '-'}`;
  const wl = weekLabels(m.weekStart);
  document.getElementById('pillMonth').textContent  = monthLabel(m.weekStart);
  document.getElementById('pillWeekNo').textContent = `Week ${wl.no} (${wl.range})`;

  const row = (loc) => {
    const a=A?.[loc], l=L?.[loc], b=B?.[loc], w=W?.[loc];
    return `<tr><td>${loc}</td><td>${money(a)}</td><td>${money(w)}</td><td>${pill(varPct(a,w))}</td><td>${money(l)}</td><td>${pill(varPct(a,l))}</td><td>${money(b)}</td><td>${pill(varPct(a,b))}</td></tr>`;
  };
  document.getElementById('tbody').innerHTML = LOCATIONS.map(row).join('') +
    `<tr class="tot"><td>Totals</td><td>${money(tA)}</td><td>${money(tW)}</td><td>${pill(varPct(tA,tW))}</td><td>${money(tL)}</td><td>${pill(varPct(tA,tL))}</td><td>${money(tB)}</td><td>${pill(varPct(tA,tB))}</td></tr>`;

  salesChart.data.datasets[0].data = LOCATIONS.map(l => A?.[l] ?? null);
  salesChart.data.datasets[1].data = LOCATIONS.map(l => L?.[l] ?? null);
  salesChart.data.datasets[2].data = LOCATIONS.map(l => B?.[l] ?? null);
  salesChart._lw = salesChart._lw || salesChart.data.datasets[3];   // the Last Week bars: only in the weekly view
  salesChart._lw.data = LOCATIONS.map(l => W?.[l] ?? null);
  salesChart.data.datasets = view.period === 'weekly' ? [...salesChart.data.datasets.slice(0, 3), salesChart._lw] : salesChart.data.datasets.slice(0, 3);
  const hasLw = LOCATIONS.some(l => W?.[l] != null), vs = document.getElementById('varSel');   // Variance chart: vs LY, vs LW (where last week is there) or vs Budget
  const vopts = [['ly','Var % vs LY'], ...(hasLw ? [['lw','Var % vs LW']] : []), ['bud','Var % vs Budget']];
  if (vs.options.length !== vopts.length || vopts.some((o,i) => vs.options[i].value !== o[0])) { const keep = vs.value; vs.innerHTML = vopts.map(o => `<option value="${o[0]}">${o[1]}</option>`).join(''); vs.value = vopts.some(o => o[0] === keep) ? keep : 'ly'; }
  const bases = { ly:L, lw:W, bud:B }, base = vs.value in bases ? bases[vs.value] : L, vlab = vopts.find(o => o[0] === vs.value)?.[1] || 'Var % vs LY';
  document.getElementById('varTitle').textContent = vlab.replace('Var %', 'Variance %');
  varChart.data.datasets[0].label = vlab;
  varChart.data.datasets[0].data   = LOCATIONS.map(l => varPct(A?.[l], base?.[l]));
  salesChart.update(); varChart.update();
}

document.getElementById('varSel').addEventListener('change', render);

/* chart PNG download */
document.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', () => {
  const c = document.getElementById(b.dataset.dl), a = document.createElement('a');
  a.href = c.toDataURL('image/png'); a.download = b.dataset.dl + '.png'; a.click();
}));

