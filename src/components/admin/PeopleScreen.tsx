'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PublicPerson, Role } from '@/lib/types';
import { api, errText } from './api';
import { Msg, Panel, type Status } from './ui';

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', client: 'Owner', location: 'Manager' };
const ROLE_HELP: Record<Role, string> = {
  admin: 'Everything, plus the full Admin tab.',
  client: 'All locations. Admin tab with People & access and Budget only.',
  location: 'Only the chosen locations. Marketing shows only their own loyalty campaigns.',
};
const INTERNAL_DOMAIN = 'kutlerri.ai';
const split = (e: string) => { const i = e.lastIndexOf('@'); return i < 0 ? { user: e, domain: '' } : { user: e.slice(0, i), domain: e.slice(i + 1) }; };

interface Form { email: string; name: string; role: Role; locations: string[]; password: string }
const blank: Form = { email: '', name: '', role: 'client', locations: [], password: '' };

export function PeopleScreen({ meEmail, meRole }: { meEmail: string; meRole: Role }) {
  const isAdmin = meRole === 'admin';
  const roles = (Object.keys(ROLE_LABEL) as Role[]).filter((r) => isAdmin || r !== 'admin');
  // an owner's new people default to the owner's own company domain
  const ownDomain = split(meEmail).domain;
  const defaultDomain = !isAdmin && ownDomain !== INTERNAL_DOMAIN ? ownDomain : '';
  const [people, setPeople] = useState<PublicPerson[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>(null);
  const [form, setForm] = useState<Form>(blank);
  const [domain, setDomain] = useState(defaultDomain);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const p = await api<{ people: PublicPerson[]; locations: string[] }>('/api/admin/people');
    setPeople(p.people); setLocations(p.locations);
  }, []);
  useEffect(() => { load().catch((e) => setStatus({ kind: 'err', text: errText(e) })); }, [load]);

  async function submit() {
    setBusy(true);
    try {
      const d = domain.trim().replace(/^@/, '');
      if (!form.email.trim() || !d) throw new Error('Enter the email name and its domain (the part after @).');
      const email = `${form.email.trim()}@${d}`;
      if (!isAdmin && email.toLowerCase().endsWith('@' + INTERNAL_DOMAIN)) throw new Error('That email domain is not available to you.');
      const body = { ...form, email };
      if (editing) await api(`/api/admin/people/${editing}`, 'PUT', body);
      else await api('/api/admin/people', 'POST', body);
      setStatus({ kind: 'ok', text: editing ? 'Saved.' : `Added ${email}.` });
      setForm(blank); setDomain(defaultDomain); setEditing(null); await load();
    } catch (e) { setStatus({ kind: 'err', text: errText(e) }); }
    setBusy(false);
  }
  async function remove(p: PublicPerson) {
    if (!window.confirm(`Remove ${p.name} (${p.email})? They will be signed out and lose access.`)) return;
    try { await api(`/api/admin/people/${p.id}`, 'DELETE'); setStatus({ kind: 'ok', text: `Removed ${p.email}.` }); await load(); } catch (e) { setStatus({ kind: 'err', text: errText(e) }); }
  }
  const startEdit = (p: PublicPerson) => { const e = split(p.email); setEditing(p.id); setForm({ email: e.user, name: p.name, role: p.role, locations: p.locations, password: '' }); setDomain(e.domain); window.scrollTo(0, 0); };
  const [shown, setShown] = useState<Record<string, string>>({});
  async function reveal(p: PublicPerson) {
    if (shown[p.id] !== undefined) { setShown(({ [p.id]: _, ...rest }) => rest); return; }
    try {
      const r = await api<{ password: string | null; vault: boolean }>(`/api/admin/people/${p.id}/password`);
      setShown((s) => ({ ...s, [p.id]: r.password ?? (r.vault ? 'Not stored: set before passwords were kept. Reset it once to make it viewable.' : 'Password storage is switched off (PASSWORD_VAULT_KEY is not set).') }));
    } catch (e) { setStatus({ kind: 'err', text: errText(e) }); }
  }
  const toggleLoc = (l: string) => setForm((f) => ({ ...f, locations: f.locations.includes(l) ? f.locations.filter((x) => x !== l) : [...f.locations, l] }));

  return (
    <>
      <Msg s={status} />
      <div className="grid2">
        <Panel title={editing ? 'Edit person' : 'Add a person'} right={editing ? <button className="btn ghost sm" onClick={() => { setEditing(null); setForm(blank); setDomain(defaultDomain); }}>Cancel</button> : undefined}>
          <div className="stack">
            <input type="text" placeholder="Name" aria-label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
              <input type="text" placeholder="Email name" aria-label="Email name" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value.replace(/@.*/, '') })} autoComplete="off" style={{ flex: 1, minWidth: 0 }} />
              <span>@</span>
              <input type="text" placeholder="Domain (e.g. company.com)" aria-label="Email domain" value={domain} onChange={(e) => setDomain(e.target.value)} autoComplete="off" style={{ flex: 1, minWidth: 0 }} />
            </div>
            <input type="password" placeholder={editing ? 'New password (leave blank to keep)' : 'Password (8+ characters)'} aria-label="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
            <select className="sel" aria-label="Access type" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <div className="note">{ROLE_HELP[form.role]}</div>
            {form.role === 'location' && (
              <div className="row">
                {locations.map((l) => <label key={l} className="chk"><input type="checkbox" checked={form.locations.includes(l)} onChange={() => toggleLoc(l)} />{l}</label>)}
              </div>
            )}
            <div className="row end"><button className="btn" disabled={busy} onClick={submit}>{editing ? 'Save changes' : 'Add person'}</button></div>
          </div>
        </Panel>

        <Panel title={`People (${people.length})`}>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Name</th><th>Access</th><th>Locations</th><th /></tr></thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}{p.email === meEmail && <b> (You)</b>}<div className="note">{p.email}</div>{shown[p.id] !== undefined && <div className="note">Password: <b>{shown[p.id]}</b></div>}</td>
                    <td>{ROLE_LABEL[p.role]}</td>
                    <td>{p.role === 'location' ? p.locations.join(', ') : 'All'}</td>
                    <td>
                      <div className="row end">
                        {isAdmin && <button className="btn ghost sm" onClick={() => reveal(p)}>{shown[p.id] !== undefined ? 'Hide password' : 'Show password'}</button>}
                        <button className="btn ghost sm" onClick={() => startEdit(p)}>Edit / reset password</button>
                        <button className="btn danger sm" disabled={p.email === meEmail} title={p.email === meEmail ? 'You cannot remove yourself' : ''} onClick={() => remove(p)}>Remove</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
