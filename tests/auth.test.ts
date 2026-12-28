import { beforeAll, describe, expect, it } from 'vitest';
import { allowedLocations, tabsFor } from '../src/lib/auth/access';
import { addPerson, authenticate, ensureFirstAdmin, listPeople, PeopleError, removePerson, updatePerson } from '../src/lib/auth/people';
import { hashPassword, verifyPassword } from '../src/lib/auth/password';
import { createSessionToken, readSessionToken } from '../src/lib/auth/session';
import { memoryPeople } from './helpers/memoryPeople';

beforeAll(() => { process.env.SESSION_SECRET = 'test-secret-test-secret-test'; });

const LOCS = ['Fondren', 'Katy', 'Spring'];

describe('passwords', () => {
  it('hashes with a salt and verifies', () => {
    const a = hashPassword('correct horse'), b = hashPassword('correct horse');
    expect(a.hash).not.toBe(b.hash); // different salts
    expect(a.hash).not.toContain('correct');
    expect(verifyPassword('correct horse', a.salt, a.hash)).toBe(true);
    expect(verifyPassword('wrong', a.salt, a.hash)).toBe(false);
  });
});

describe('session cookie', () => {
  it('round-trips, rejects tampering and expiry', () => {
    const t = createSessionToken('u1', 1_000_000);
    expect(readSessionToken(t, 1_000_000)?.uid).toBe('u1');
    const [body, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ uid: 'admin', exp: 9_999_999_999 })).toString('base64url');
    expect(readSessionToken(`${forged}.${sig}`, 1_000_000)).toBeNull();
    expect(readSessionToken(`${body}.${sig.slice(0, -2)}xx`, 1_000_000)).toBeNull();
    expect(readSessionToken(t, 1_000_000 + 13 * 3600 * 1000)).toBeNull(); // 13 h later
    expect(readSessionToken('garbage')).toBeNull();
    expect(readSessionToken(undefined)).toBeNull();
  });
});

describe('people', () => {
  const s = memoryPeople();
  it('creates the first admin from env, stores only a hash, and signs in', async () => {
    await ensureFirstAdmin({ ADMIN_EMAIL: 'Boss@Example.com', ADMIN_PASSWORD: 'longenough1' }, s);
    const people = await listPeople(s);
    expect(people).toHaveLength(1);
    expect(people[0].email).toBe('boss@example.com');
    expect(JSON.stringify(people)).not.toContain('longenough1'); // the plaintext is never kept on the record
    expect((await authenticate('BOSS@example.com', 'longenough1', s))?.role).toBe('super_admin'); // not @kutlerri.ai
    expect(await authenticate('boss@example.com', 'nope', s)).toBeNull();
    expect(await authenticate('who@example.com', 'longenough1', s)).toBeNull();
  });

  it('adds, edits and validates people', async () => {
    const c = await addPerson({ email: 'c@x.com', name: 'Cee', role: 'corporate_admin', password: 'password1' }, LOCS, s);
    expect(c.role).toBe('corporate_admin');
    await expect(addPerson({ email: 'c@x.com', name: 'Dup', role: 'corporate_admin', password: 'password1' }, LOCS, s)).rejects.toThrow(/already exists/);
    await expect(addPerson({ email: 'l@x.com', name: 'L', role: 'general_mgr', locations: [], password: 'password1' }, LOCS, s)).rejects.toThrow(/at least one location/);
    await expect(addPerson({ email: 'l@x.com', name: 'L', role: 'general_mgr', locations: ['Nowhere'], password: 'password1' }, LOCS, s)).rejects.toThrow(/Unknown location/);
    await expect(addPerson({ email: 'l@x.com', name: 'L', role: 'corporate_admin', password: 'short' }, LOCS, s)).rejects.toThrow(/8 characters/);
    const l = await addPerson({ email: 'l@x.com', name: 'Ell', role: 'general_mgr', locations: ['Katy'], password: 'password1' }, LOCS, s);
    const upd = await updatePerson(l.id, { locations: ['Katy', 'Spring'], password: 'newpassword9' }, 'someone', LOCS, s);
    expect(upd.locations).toEqual(['Katy', 'Spring']);
    // a location typed with different case/whitespace is stored in its canonical config spelling, never a drifted copy
    const drift = await updatePerson(l.id, { locations: [' katy ', 'SPRING'] }, 'someone', LOCS, s);
    expect(drift.locations).toEqual(['Katy', 'Spring']);
    expect(await authenticate('l@x.com', 'password1', s)).toBeNull(); // reset password took effect
    expect((await authenticate('l@x.com', 'newpassword9', s))?.id).toBe(l.id);
  });

  it('cannot remove yourself or the last user-manager', async () => {
    const admin = (await listPeople(s)).find((p) => p.role === 'super_admin')!;
    await expect(removePerson(admin.id, admin.id, s)).rejects.toBeInstanceOf(PeopleError);
    const other = (await listPeople(s)).find((p) => p.role === 'corporate_admin')!;
    await expect(removePerson(admin.id, other.id, s)).rejects.toThrow(/last admin/);
    await expect(updatePerson(admin.id, { role: 'corporate_admin' }, admin.id, LOCS, s)).rejects.toThrow(/own user-management/);
    await expect(updatePerson(admin.id, { role: 'corporate_admin' }, other.id, LOCS, s)).rejects.toThrow(/at least one admin/);
    await removePerson(other.id, admin.id, s);
    expect((await listPeople(s)).some((p) => p.id === other.id)).toBe(false);
  });
});

describe('access levels', () => {
  it('shows the Admin tab to roles that can open it, and location-scoped people a Marketing tab for their own campaigns', () => {
    expect(tabsFor('super_admin')).toContain('Admin');
    expect(tabsFor('corporate_admin')).toContain('Admin');
    expect(tabsFor('corporate_admin')).toContain('Marketing');
    expect(tabsFor('general_mgr')).toContain('Marketing');
    expect(tabsFor('general_mgr')).toContain('Catering');
    expect(tabsFor('general_mgr')).not.toContain('Admin');
    expect(tabsFor('franchise_mgr')).not.toContain('Admin');
    expect(tabsFor('general_mgr')).toContain('Location');
    expect(tabsFor('general_mgr')).not.toContain('Budget');
  });
  it('limits location-scoped people to their locations (and keeps configured order)', () => {
    expect(allowedLocations({ role: 'super_admin', locations: [] }, LOCS)).toEqual(LOCS);
    expect(allowedLocations({ role: 'corporate_admin', locations: [] }, LOCS)).toEqual(LOCS);
    expect(allowedLocations({ role: 'general_mgr', locations: ['Spring', 'Fondren'] }, LOCS)).toEqual(['Fondren', 'Spring']);
    expect(allowedLocations({ role: 'franchise_mgr', locations: ['Hidden one'] }, LOCS)).toEqual([]);
    // a stored name that drifted only by case or whitespace still matches the config name
    expect(allowedLocations({ role: 'general_mgr', locations: [' spring ', 'FONDREN'] }, LOCS)).toEqual(['Fondren', 'Spring']);
  });
});
