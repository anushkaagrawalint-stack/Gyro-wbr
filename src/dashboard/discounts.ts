// @ts-nocheck
/* eslint-disable */
import { BOOT, Chart, DATA, DONUT_COLS, LOCATIONS, css, grid, money, usdTip } from './core';
import { donutLabels } from './revenue';

/* =========================================================================
   DISCOUNTS
   Weekly discount details per dining option. BOOT.sections.discounts[location] = [channel, line, discount name, amount, count][]
   (the dining option of each discount row is already put on the admin's mapping: channel -> line, "Unmapped" when not mapped).
   ========================================================================= */
const DISC_LOCS = (BOOT.user?.role === 'location' && LOCATIONS.length <= 1) ? [...LOCATIONS] : ['All Locations', ...LOCATIONS];
export let dscLoc = DISC_LOCS[0], dscFilter = 'All';
const locEl = document.getElementById('dscLoc'), chEl = document.getElementById('dscFilter');
if (locEl) {
  locEl.innerHTML = DISC_LOCS.map(l => `<option>${l}</option>`).join('');
  if (DISC_LOCS.length === 1) locEl.style.display = 'none';
  locEl.addEventListener('change', e => { dscLoc = e.target.value; renderDiscounts(); });
  chEl.addEventListener('change', e => { dscFilter = e.target.value; renderDiscounts(); });
}
const open = new Set();   // lines (channel|line) whose discount names are shown
document.getElementById('dscBody')?.addEventListener('click', e => { const tr = e.target.closest('tr[data-k]'); if (!tr) return; const k = tr.dataset.k; open.has(k) ? open.delete(k) : open.add(k); renderDiscounts(); });
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const num = n => (n || 0).toLocaleString('en-US');
const mk = (id, cfg) => new Chart(document.getElementById(id), cfg);
const bar = locEl && mk('dscChart', { type: 'bar', data: { labels: [], datasets: [{ label: 'Discount Amount', data: [], backgroundColor: '#9f7cef', borderRadius: 4 }] },
  options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${money(c.parsed.x)} (${num(c.chart._cnt?.[c.dataIndex])} used)` } } },
    scales: { x: { beginAtZero: true, grid: grid(), ticks: { color: css('--muted'), callback: v => v.toLocaleString('en-US') } }, y: { grid: grid(), ticks: { color: css('--muted') } } } } });
const mix = locEl && mk('dscMix', { type: 'doughnut', data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderWidth: 2, borderColor: '#fff' }] },
  options: { maintainAspectRatio: false, cutout: '55%', plugins: { legend: { position: 'bottom', labels: { color: css('--muted'), boxWidth: 36, boxHeight: 12 } }, tooltip: { callbacks: { label: usdTip } } } }, plugins: [donutLabels] });

function rowsFor(loc) {
  const D = DATA.discounts || {};
  if (loc !== 'All Locations') return D[loc] || [];
  if (D['All Locations']) return D['All Locations'];
  return LOCATIONS.flatMap(l => D[l] || []);   // no overall tab (or a location login): the sum of the stores
}

export function renderDiscounts() {
  if (!locEl) return;
  const all = rowsFor(dscLoc);
  const chans = [...new Set(all.map(r => r[0]))];
  const hasSection = !!DATA.discounts;   // a week with the discount tabs lists every revenue channel, at 0 where it has no discounts
  const order = BOOT.channels.map(c => c.name).filter(n => hasSection || chans.includes(n)).concat(chans.filter(n => !BOOT.channels.some(c => c.name === n)));
  const sig = order.join('|');
  if (chEl.dataset.sig !== sig) { chEl.innerHTML = '<option value="All">All Channels</option>' + order.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join(''); chEl.dataset.sig = sig; }
  if (dscFilter !== 'All' && !order.includes(dscFilter)) dscFilter = 'All';
  chEl.value = dscFilter;
  const rows = dscFilter === 'All' ? all : all.filter(r => r[0] === dscFilter);
  const sum = (rs) => [rs.reduce((s, r) => s + r[3], 0), rs.reduce((s, r) => s + r[4], 0)];
  const [tAmt, tCnt] = sum(rows);
  const share = a => tAmt ? (a / tAmt * 100).toFixed(1) + '%' : '-';
  const color = c => (BOOT.channels.find(x => x.name === c) || {}).color;

  let html = '';
  order.filter(c => dscFilter === 'All' || c === dscFilter).forEach(c => {
    const cr = rows.filter(r => r[0] === c), [ca, cc] = sum(cr);
    const chKey = 'ch:' + c, chOpen = dscFilter !== 'All' || open.has(chKey);   // All Channels: each channel row opens to its lines
    if (dscFilter === 'All') html += cr.length ? `<tr class="ch" data-k="${esc(chKey)}" style="cursor:pointer"><td><span style="display:inline-block;width:14px;color:var(--muted)">${chOpen ? '▾' : '▸'}</span>${esc(c)}</td><td>${money(ca)}</td><td>${num(cc)}</td><td>${share(ca)}</td></tr>`
      : `<tr class="ch"><td>${esc(c)}</td><td>${money(0)}</td><td>${num(0)}</td><td>${share(0)}</td></tr>`;   // no discounts: a plain row at 0, with no dropdown
    if (chOpen) [...new Set(cr.map(r => r[1]))].forEach(l => {
      const lr = cr.filter(r => r[1] === l), [la, lc] = sum(lr);
      const k = c + '|' + l, isOpen = open.has(k);
      html += `<tr class="sub" data-k="${esc(k)}" style="cursor:pointer"><td style="padding-left:${dscFilter === 'All' ? 34 : 16}px"><span style="display:inline-block;width:14px;color:var(--muted)">${isOpen ? '▾' : '▸'}</span>${esc(l)}</td><td>${money(la)}</td><td>${num(lc)}</td><td>${share(la)}</td></tr>`;
      const byName = new Map();
      lr.forEach(r => { const t = byName.get(r[2]) || [0, 0]; byName.set(r[2], [t[0] + r[3], t[1] + r[4]]); });
      if (isOpen) [...byName].sort((a, b) => b[1][0] - a[1][0]).forEach(([n, [a, k]]) => {
        html += `<tr class="sub"><td style="padding-left:${dscFilter === 'All' ? 66 : 34}px;color:var(--muted)">${esc(n)}</td><td>${money(a)}</td><td>${num(k)}</td><td>${share(a)}</td></tr>`;
      });
    });
  });
  html += rows.length || hasSection ? `<tr class="tot"><td>Total</td><td>${money(tAmt)}</td><td>${num(tCnt)}</td><td>${tAmt ? '100.0%' : '-'}</td></tr>` : '<tr><td colspan="4" style="text-align:center;color:var(--muted)">No discount data for this week</td></tr>';
  document.getElementById('dscBody').innerHTML = html;

  const items = order.filter(c => dscFilter === 'All' || c === dscFilter).map(c => ({ n: c, a: sum(rows.filter(r => r[0] === c))[0] }));
  const one = dscFilter !== 'All';
  const parts = one ? [...new Set(rows.map(r => r[1]))].map(l => ({ n: l, a: sum(rows.filter(r => r[1] === l))[0] })) : items.filter(x => x.a);   // the mix chart keeps only channels that have discounts
  document.getElementById('dscBarTitle').textContent = one ? `Top Discounts by Name - ${dscFilter}` : 'Top Discounts by Name';
  document.getElementById('dscMixTitle').textContent = one ? `Discount Mix - ${dscFilter}` : 'Discount Mix by Channel';
  const byNm = new Map();   // the discounts by name, best performing (most discount amount) first
  rows.forEach(r => { const t = byNm.get(r[2]) || [0, 0]; byNm.set(r[2], [t[0] + r[3], t[1] + r[4]]); });
  const top = [...byNm].sort((a, b) => b[1][0] - a[1][0]).slice(0, 10);
  bar._cnt = top.map(t => t[1][1]);
  bar.data.labels = top.map(t => t[0]); bar.data.datasets[0].data = top.map(t => t[1][0]);
  mix.data.labels = parts.map(x => x.n); mix.data.datasets[0].data = parts.map(x => x.a);
  mix.data.datasets[0].backgroundColor = parts.map((x, i) => DONUT_COLS[i % DONUT_COLS.length]);
  bar.update(); mix.update();
}
