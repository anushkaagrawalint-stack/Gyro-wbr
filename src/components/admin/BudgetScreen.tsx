'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FISCAL, addDaysISO, fiscalWeeks } from '@/lib/fiscal';
import type { BudgetConfig } from '@/lib/types';
import './admin.css';
import { api, errText, reloadDashboard } from './api';
import { money, Msg, Panel, type Status } from './ui';

interface Cat { name: string; color: string; lines: string[] }
interface Loaded { budget: BudgetConfig; locations: string[]; categories: Cat[] }
type Draft = Record<string, Record<string, string>>; // location -> line -> text typed

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

/**
 * The owner's budget: one amount for every restaurant and every line (the lines of the mapping), for one fiscal week at a time.
 * The dashboard's Budget figures come from here: the week is the weekly budget, and Period / Month / Quarter / Year to Date add up the weeks inside them.
 */
export function BudgetScreen({ currentWeek }: { currentWeek: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const weeks = useMemo(() => Object.keys(FISCAL).map(Number).flatMap((fy) => fiscalWeeks(fy).map((w) => ({ ...w, fy }))), []);
  const [ws, setWs] = useState(() => (weeks.some((w) => w.weekStart === currentWeek) ? currentWeek : weeks[0]?.weekStart ?? ''));
  const [draft, setDraft] = useState<Draft>({});
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { setData(await api<Loaded>('/api/admin/budget')); }, []);
  useEffect(() => { load().catch((e) => setStatus({ kind: 'err', text: errText(e) })); }, [load]);

  // the typed figures follow the chosen week (the saved ones, or blank)
  useEffect(() => {
    if (!data) return;
    const saved = data.budget.weeks[ws] ?? {};
    const d: Draft = {};
    for (const loc of data.locations) { d[loc] = {}; for (const [line, v] of Object.entries(saved[loc] ?? {})) d[loc][line] = String(v); }
    setDraft(d);
  }, [data, ws]);

  const num = (t: string | undefined) => { const n = parseFloat(String(t ?? '').replace(/[$,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
  const colTotal = (loc: string) => Object.values(draft[loc] ?? {}).reduce((t, v) => t + num(v), 0);
  const lineTotal = (line: string) => (data?.locations ?? []).reduce((t, l) => t + num(draft[l]?.[line]), 0);
  const grand = (data?.locations ?? []).reduce((t, l) => t + colTotal(l), 0);
  const set = (loc: string, line: string, v: string) => { setStatus(null); setDraft((p) => ({ ...p, [loc]: { ...p[loc], [line]: v } })); };

  const payload = (): BudgetConfig['weeks'][string] => {
    const out: BudgetConfig['weeks'][string] = {};
    for (const loc of data?.locations ?? []) {
      const row: Record<string, number> = {};
      for (const [line, t] of Object.entries(draft[loc] ?? {})) if (num(t) > 0) row[line] = num(t);
      if (Object.keys(row).length) out[loc] = row;
    }
    return out;
  };

  async function save(targets: string[], note: string) {
    setBusy(true); setStatus(null);
    try {
      const body = payload();
      const r = await api<{ budget: BudgetConfig }>('/api/admin/budget', 'PUT', { weeks: Object.fromEntries(targets.map((w) => [w, body])) });
      setData((d) => (d ? { ...d, budget: r.budget } : d));
      setStatus({ kind: 'ok', text: <>{note} <button className="btn sm" onClick={() => reloadDashboard()}>Refresh the dashboard to see it</button></> });
    } catch (e) { setStatus({ kind: 'err', text: errText(e) }); }
    setBusy(false);
  }

  const cur = weeks.find((w) => w.weekStart === ws);
  const periodWeeks = weeks.filter((w) => cur && w.fy === cur.fy && w.period === cur.period).map((w) => w.weekStart);
  const label = (w: (typeof weeks)[number]) => `FY${w.fy} · Period ${w.period} · Week ${w.week} (${short(w.weekStart)} - ${short(addDaysISO(w.weekStart, 6))})`;
  const hasBudget = (w: string) => !!data?.budget.weeks[w];

  if (!data) return <div className="adm"><Msg s={status} /></div>;
  return (
    <div className="adm">
      <div className="filters" style={{ justifyContent: 'space-between' }}>
        <span className="eyebrow" style={{ margin: 0 }}>Budget</span>
        <select className="sel" aria-label="Fiscal week" value={ws} onChange={(e) => { setStatus(null); setWs(e.target.value); }}>
          {weeks.map((w) => <option key={w.weekStart} value={w.weekStart}>{hasBudget(w.weekStart) ? '✓ ' : ''}{label(w)}</option>)}
        </select>
      </div>
      <Msg s={status} />
      <p className="note" style={{ marginBottom: 14 }}>
        Type the budget in dollars for every line and restaurant, one fiscal week at a time. It is the Budget on Overview and Revenue Channels:
        the week you type is the Weekly budget, and Period, Month, Quarter and Year to Date add up the weeks inside them (a week you have not typed counts as nothing).
        A week with a tick already has a budget. Blank or 0 means no budget.
      </p>
      <Panel title={cur ? label(cur) : 'Budget'} right={<span className="note" style={{ margin: 0 }}>Total {money(grand)}</span>}>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Line</th>{data.locations.map((l) => <th key={l}>{l}</th>)}<th>All Locations</th></tr></thead>
            <tbody>
              {data.categories.map((c) => <CategoryRows key={c.name} cat={c} locs={data.locations} draft={draft} set={set} lineTotal={lineTotal} />)}
              <tr className="tot"><td>Total</td>{data.locations.map((l) => <td key={l}>{money(colTotal(l))}</td>)}<td>{money(grand)}</td></tr>
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="row end" style={{ gap: 10 }}>
        <button className="btn ghost" disabled={busy || !periodWeeks.length} onClick={() => save(periodWeeks, `Saved to all ${periodWeeks.length} weeks of Period ${cur?.period}.`)}>
          Save to all weeks of Period {cur?.period}
        </button>
        <button className="btn" disabled={busy || !ws} onClick={() => save([ws], 'Saved.')}>Save this week</button>
      </div>
    </div>
  );
}

function CategoryRows({ cat, locs, draft, set, lineTotal }: { cat: Cat; locs: string[]; draft: Draft; set: (loc: string, line: string, v: string) => void; lineTotal: (line: string) => number }) {
  return (
    <>
      <tr className="ch"><td colSpan={locs.length + 2}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: cat.color, marginRight: 7 }} />{cat.name}</td></tr>
      {cat.lines.map((line) => (
        <tr key={line} className="sub">
          <td>{line}</td>
          {locs.map((l) => (
            <td key={l}>
              <input type="number" min="0" step="any" className="narrow" aria-label={`${line} budget for ${l}`} value={draft[l]?.[line] ?? ''} onChange={(e) => set(l, line, e.target.value)} />
            </td>
          ))}
          <td>{money(lineTotal(line))}</td>
        </tr>
      ))}
    </>
  );
}
