'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FISCAL } from '@/lib/fiscal';
import type { BudgetColMap, BudgetConfig, BudgetMode } from '@/lib/types';
import './admin.css';
import { api, errText, reloadDashboard } from './api';
import { money, Msg, Panel, type Status } from './ui';

interface Line { id: string; name: string; category: string }
interface Loaded { budget: BudgetConfig; locations: string[]; lines: Line[] }
type Cells = Record<string, Record<string, Record<string, string | number>>>;   // column -> restaurant -> line id -> amount (text while typing)
type Work = Record<BudgetMode, Record<string, Cells>>;

const FISCAL_COLS = Array.from({ length: 12 }, (_, i) => 'P' + String(i + 1).padStart(2, '0'));
const MONTH_COLS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YEARS = Object.keys(FISCAL).sort().reverse();
const colName = (mode: BudgetMode, c: string) => (mode === 'monthly' ? MONTH_NAMES[+c - 1] : 'Period ' + +c.slice(1));
const num = (t: unknown) => { const n = parseFloat(String(t ?? '').replace(/[$,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const csv = (x: string) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);

/**
 * The owner's budget, the same record, layout and template as the PMIX dashboard: one amount for every restaurant and every line, per fiscal period or per calendar month.
 * Weekly, Period / Quarter / Year to Date come from the fiscal periods (a period is spread evenly over its weeks); Month to Date comes from the calendar months.
 * Amounts are saved under the line's fixed id, so renaming a line never loses its budget. How lines roll up into categories on the dashboard comes from the Mapping.
 */
export function BudgetScreen({ currentWeek }: { currentWeek: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<BudgetMode>('fiscal');
  const [year, setYear] = useState(() => (YEARS.includes(currentWeek.slice(0, 4)) ? currentWeek.slice(0, 4) : YEARS[0]));
  const [col, setCol] = useState('P01');
  const [work, setWork] = useState<Work>({ fiscal: {}, monthly: {} });
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const d = await api<Loaded>('/api/admin/budget');
    setData(d);
    setWork(JSON.parse(JSON.stringify({ fiscal: d.budget.fiscal ?? {}, monthly: d.budget.monthly ?? {} })));
  }, []);
  useEffect(() => { load().catch((e) => setStatus({ kind: 'err', text: errText(e) })); }, [load]);

  const cols = mode === 'fiscal' ? FISCAL_COLS : MONTH_COLS;
  const lines = data?.lines ?? [];
  const groups = useMemo(() => {   // the line list's own categories, in its order (like PMIX)
    const g: { name: string; lines: Line[] }[] = [];
    for (const l of lines) { let x = g.find((y) => y.name === l.category); if (!x) g.push((x = { name: l.category, lines: [] })); x.lines.push(l); }
    return g;
  }, [lines]);
  const slice = (): Cells => work[mode][year] ?? {};
  const cell = (c: string, loc: string, id: string) => slice()[c]?.[loc]?.[id];
  const switchMode = (m: BudgetMode) => { setStatus(null); setMode(m); setCol(m === 'fiscal' ? 'P01' : '01'); };

  const set = (loc: string, id: string, v: string) => {
    setStatus(null);
    setWork((w) => {
      const yr = JSON.parse(JSON.stringify(w[mode][year] ?? {})) as Cells;
      const row = ((yr[col] ??= {})[loc] ??= {});
      if (v.trim() === '') delete row[id]; else row[id] = v;
      return { ...w, [mode]: { ...w[mode], [year]: yr } };
    });
  };
  const hasData = (c: string) => Object.values(slice()[c] ?? {}).some((byLine) => Object.values(byLine).some((v) => num(v) > 0));
  const colTotal = (loc: string) => lines.reduce((t, l) => t + num(cell(col, loc, l.id)), 0);
  const lineTotal = (id: string) => (data?.locations ?? []).reduce((t, l) => t + num(cell(col, l, id)), 0);
  const grand = (data?.locations ?? []).reduce((t, l) => t + colTotal(l), 0);

  const copyToAll = () => {
    setStatus(null);
    setWork((w) => {
      const yr = JSON.parse(JSON.stringify(w[mode][year] ?? {})) as Cells;
      const src = yr[col] ?? {};
      for (const c of cols) yr[c] = JSON.parse(JSON.stringify(src));
      return { ...w, [mode]: { ...w[mode], [year]: yr } };
    });
  };

  // same file as the PMIX "Download template (CSV)": Location, Category, Line, then one column per period / month, filled with what is typed
  const downloadTemplate = () => {
    if (!data) return;
    const rows = [['Location', 'Category', 'Line', ...cols.map((c) => colName(mode, c))].join(',')];
    for (const loc of data.locations) for (const l of lines) {
      rows.push([loc, l.category, l.name, ...cols.map((c) => { const v = cell(c, loc, l.id); return v == null ? '' : String(v); })].map(csv).join(','));
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' }));
    a.download = `gyro_budget_${mode}_${year}.csv`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  };

  async function save() {
    setBusy(true); setStatus(null);
    try {
      const out: BudgetColMap = {};
      for (const [c, byLoc] of Object.entries(slice())) for (const [loc, byLine] of Object.entries(byLoc)) for (const [id, v] of Object.entries(byLine)) {
        if (num(v) > 0) (((out[c] ??= {})[loc] ??= {})[id] = num(v));
      }
      const r = await api<{ budget: BudgetConfig }>('/api/admin/budget', 'PUT', { mode, year, cols: out });
      setData((d) => (d ? { ...d, budget: r.budget } : d));
      setStatus({ kind: 'ok', text: <>Budget confirmed: {mode === 'fiscal' ? `FY ${year}` : `calendar months ${year}`}. It is shared with the PMIX dashboard. <button className="btn sm" onClick={() => reloadDashboard()}>Refresh the dashboard to see it</button></> });
    } catch (e) { setStatus({ kind: 'err', text: errText(e) }); }
    setBusy(false);
  }

  if (!data) return <div className="adm"><Msg s={status} /></div>;
  return (
    <div className="adm">
      <div className="filters" style={{ justifyContent: 'space-between' }}>
        <span className="eyebrow" style={{ margin: 0 }}>Budget</span>
        <div className="row">
          <div className="seg" role="tablist" style={{ margin: 0 }}>
            {(['fiscal', 'monthly'] as BudgetMode[]).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => switchMode(m)}>{m === 'fiscal' ? 'Fiscal periods' : 'Calendar months'}</button>
            ))}
          </div>
          <select className="sel" aria-label="Year" value={year} onChange={(e) => { setStatus(null); setYear(e.target.value); }}>
            {YEARS.map((y) => <option key={y} value={y}>{mode === 'fiscal' ? 'FY ' + y : y}</option>)}
          </select>
        </div>
      </div>
      <Msg s={status} />
      <p className="note" style={{ marginBottom: 12 }}>
        Net sales budget per line, in dollars. The same budget is used by the PMIX dashboard. Fiscal periods give the Weekly, Period, Quarter and Year to Date budget on the dashboard
        (a period is spread evenly over its 4 or 5 weeks); calendar months give the Month to Date budget. Blank means no budget.
      </p>
      <div className="row" style={{ gap: 6, marginBottom: 14 }}>
        {cols.map((c) => (
          <button key={c} className={`btn sm ${col === c ? '' : 'ghost'}`} onClick={() => setCol(c)}>{colName(mode, c).replace('Period ', 'P')}{hasData(c) ? ' ✓' : ''}</button>
        ))}
      </div>
      <Panel title={`${colName(mode, col)} · ${mode === 'fiscal' ? 'FY ' : ''}${year}`} right={<span className="note" style={{ margin: 0 }}>Total {money(grand)}</span>}>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Line</th>{data.locations.map((l) => <th key={l}>{l}</th>)}<th>All Locations</th></tr></thead>
            <tbody>
              {groups.map((g) => <GroupRows key={g.name} name={g.name} lines={g.lines} locs={data.locations} value={(l, id) => String(cell(col, l, id) ?? '')} set={set} lineTotal={lineTotal} />)}
              <tr className="tot"><td>Total · {colName(mode, col)}</td>{data.locations.map((l) => <td key={l}>{money(colTotal(l))}</td>)}<td>{money(grand)}</td></tr>
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="row end" style={{ gap: 10 }}>
        <button className="btn ghost" disabled={busy} onClick={copyToAll}>Copy {colName(mode, col)} → all {mode === 'fiscal' ? 'periods' : 'months'}</button>
        <button className="btn ghost" disabled={busy} onClick={downloadTemplate}>Download template (CSV)</button>
        <button className="btn" disabled={busy} onClick={save}>{busy ? 'Confirming…' : `Confirm budget (${mode === 'fiscal' ? 'FY ' : ''}${year})`}</button>
      </div>
    </div>
  );
}

function GroupRows({ name, lines, locs, value, set, lineTotal }: { name: string; lines: Line[]; locs: string[]; value: (loc: string, id: string) => string; set: (loc: string, id: string, v: string) => void; lineTotal: (id: string) => number }) {
  return (
    <>
      <tr className="ch"><td colSpan={locs.length + 2}>{name}</td></tr>
      {lines.map((line) => (
        <tr key={line.id} className="sub">
          <td>{line.name}</td>
          {locs.map((l) => (
            <td key={l}>
              <span className="dol"><i>$</i><input type="number" min="0" step="0.01" inputMode="decimal" className="narrow budin" placeholder="–" aria-label={`${line.name} budget for ${l}`} value={value(l, line.id)} onChange={(e) => set(l, line.id, e.target.value)} /></span>
            </td>
          ))}
          <td>{money(lineTotal(line.id))}</td>
        </tr>
      ))}
    </>
  );
}
