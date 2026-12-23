'use client';

import { useCallback, useEffect, useState } from 'react';
import { assignableRoles, canEditUser, canViewPasswords, isLocationScoped, ROLE_LABEL } from '@/lib/auth/roles';
import type { PublicPerson, Role } from '@/lib/types';
import { api, errText } from './api';
import { Msg, Panel, type Status } from './ui';

const ROLE_HELP: Record<Role, string> = {
  kutlerri_admin: 'Everything, including editing mappings and viewing stored passwords. Internal only.',
  super_admin: 'Manage users, edit budget and locations. Cannot edit mappings or view passwords.',
  corporate_admin: 'Admin panel, budget only. Sees all locations.',
  franchise_mgr: 'Only the chosen locations. Marketing shows only their own loyalty campaigns.',
  general_mgr: 'Only the chosen locations. Marketing shows only their own loyalty campaigns.',
};
const INTERNAL_DOMAIN = 'kutlerri.ai';
const split = (e: string) => { const i = e.lastIndexOf('@'); return i < 0 ? { user: e, domain: '' } : { user: e.slice(0, i), domain: e.slice(i + 1) }; };

interface Form { email: string; name: string; role: Role; locations: string[]; password: string }
// same order the list endpoint uses (lower(name), id), so a locally-patched row lands where a refetch would put it
const byName = (a: PublicPerson, b: PublicPerson) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id);

export function PeopleScreen({ meEmail, meRole }: { meEmail: string; meRole: Role }) {
  const assignable = assignableRoles(meRole);           // the access types this person may hand out
  const canInternal = meRole === 'kutlerri_admin';      // only a Kutlerri Admin may use an @kutlerri.ai email
  const canReveal = canViewPasswords(meRole);           // only a Kutlerri Admin may reveal stored passwords
  // a new person defaults to the actor's own company domain (unless the actor is internal)
  const ownDomain = split(meEmail).domain;
  const defaultDomain = ownDomain !== INTERNAL_DOMAIN ? ownDomain : '';
  const blank: Form = { email: '', name: '', role: assignable[0] ?? 'general_mgr', locations: [], password: '' };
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
      if (!canInternal && email.toLowerCase().endsWith('@' + INTERNAL_DOMAIN)) throw new Error('That email domain is not available to you.');
      const body = { ...form, email };
      if (editing) {
        // result-returning: patch the one row from the server's reply, no whole-list refetch
        const r = await api<{ person: PublicPerson }>(`/api/admin/people/${editing}`, 'PUT', body);
        setPeople((cur) => cur.map((x) => (x.id === editing ? r.person : x)).sort(byName));
        setShown(({ [editing]: _, ...rest }) => rest); // a changed password invalidates any revealed value
        setStatus({ kind: 'ok', text: 'Saved.' });
      } else {
        const r = await api<{ person: PublicPerson; emailed?: boolean }>('/api/admin/people', 'POST', body);
        setPeople((cur) => [...cur, r.person].sort(byName));
        setStatus({ kind: 'ok', text: `Added ${email}.${r.emailed ? ' A welcome email with the sign-in details was sent.' : ''}` });
      }
      setForm(blank); setDomain(defaultDomain); setEditing(null);
    } catch (e) { setStatus({ kind: 'err', text: errText(e) }); }
    setBusy(false);
  }
  async function remove(p: PublicPerson) {
    if (!window.confirm(`Remove ${p.name} (${p.email})? They will be signed out and lose access.`)) return;
    try {
      await api(`/api/admin/people/${p.id}`, 'DELETE');
      setPeople((cur) => cur.filter((x) => x.id !== p.id));
      setShown(({ [p.id]: _, ...rest }) => rest);
      if (editing === p.id) { setEditing(null); setForm(blank); setDomain(defaultDomain); }
      setStatus({ kind: 'ok', text: `Removed ${p.email}.` });
    } catch (e) { setStatus({ kind: 'err', text: errText(e) }); }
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
              {/* when editing, keep the person's current role in the list even if it is not normally assignable (e.g. a Kutlerri Admin editing another Kutlerri Admin) */}
              {(editing ? Array.from(new Set<Role>([form.role, ...assignable])) : assignable).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <div className="note">{ROLE_HELP[form.role]}</div>
            {isLocationScoped(form.role) && (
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
                    <td>{isLocationScoped(p.role) ? p.locations.join(', ') : 'All'}</td>
                    <td>
                      <div className="row end">
                        {canReveal && <button className="btn ghost sm" onClick={() => reveal(p)}>{shown[p.id] !== undefined ? 'Hide password' : 'Show password'}</button>}
                        {canEditUser(meRole, p.role) && <button className="btn ghost sm" onClick={() => startEdit(p)}>Edit / reset password</button>}
                        {canEditUser(meRole, p.role) && <button className="btn danger sm" disabled={p.email === meEmail} title={p.email === meEmail ? 'You cannot remove yourself' : ''} onClick={() => remove(p)}>Remove</button>}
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
