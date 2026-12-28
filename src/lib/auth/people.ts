import { randomUUID } from 'node:crypto';
import type { Person, PublicPerson, Role } from '../types';
import { hashPassword, openPassword, passwordProblem, sealPassword, verifyPassword } from './password';
import { isUniqueViolation, pgPeopleStore, type PeopleStore } from './peopleStore';
import { ROLES, canManageUsers, isLocationScoped } from './roles';

export type { PeopleStore } from './peopleStore';
export class PeopleError extends Error {}

export const toPublic = (p: Person): PublicPerson => ({ id: p.id, email: p.email, name: p.name, role: p.role, locations: p.locations });
const norm = (e: string) => e.trim().toLowerCase();

/** Our own team's mail domain. @kutlerri.ai accounts, and every Kutlerri Admin, are visible only to a Kutlerri Admin. */
export const INTERNAL_DOMAIN = 'kutlerri.ai';
export const isInternalEmail = (e: string) => norm(e || '').endsWith('@' + INTERNAL_DOMAIN);

/** May `actor` see `target` in the People list? A Kutlerri Admin sees everyone; a Super Admin sees everyone but @kutlerri.ai / Kutlerri Admin accounts. */
export function canSeeUser(actor: Role, target: { email: string; role: Role }): boolean {
  if (!canManageUsers(actor)) return false;
  if (actor === 'kutlerri_admin') return true;
  return !isInternalEmail(target.email) && target.role !== 'kutlerri_admin';
}

export async function listPeople(store: PeopleStore = pgPeopleStore): Promise<Person[]> {
  return store.list();
}

export async function getPerson(id: string, store: PeopleStore = pgPeopleStore): Promise<Person | null> {
  return store.get(id);
}

/** People who can manage users (Kutlerri or Super Admin) - there must always be at least one. */
async function managerCount(store: PeopleStore): Promise<number> {
  return (await store.list()).filter((p) => canManageUsers(p.role)).length;
}

/** Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD when nobody exists yet: @kutlerri.ai -> Kutlerri Admin, else Super Admin. */
export async function ensureFirstAdmin(env: Record<string, string | undefined> = process.env, store: PeopleStore = pgPeopleStore): Promise<void> {
  if ((await store.list()).length > 0) return;
  const email = env.ADMIN_EMAIL, password = env.ADMIN_PASSWORD;
  if (!email || !password) return;
  if (passwordProblem(password)) throw new PeopleError('ADMIN_PASSWORD must be at least 8 characters.');
  const { salt, hash } = hashPassword(password);
  const role: Role = isInternalEmail(email) ? 'kutlerri_admin' : 'super_admin';
  const admin: Person = { id: randomUUID(), email: norm(email), name: 'Admin', role, locations: [], salt, hash, pw: sealPassword(password) };
  try {
    await store.put(admin);
  } catch (e) {
    if (!isUniqueViolation(e)) throw e; // another request created it first; fine
  }
}

export async function authenticate(email: string, password: string, store: PeopleStore = pgPeopleStore): Promise<Person | null> {
  await ensureFirstAdmin(process.env, store);
  const p = await store.getByEmail(norm(email));
  // verify against a dummy hash when the email is unknown so timing does not reveal which emails exist
  if (!p) { verifyPassword(password, '00', hashPassword('x', '00').hash); return null; }
  if (!verifyPassword(password, p.salt, p.hash)) return null;
  void store.markLogin(p.id).catch(() => {}); // best-effort; never block the sign-in
  return p;
}

/** The stored password of one person, or null when it was set before passwords were kept (reset it to make it viewable) or the key is missing. */
export async function revealPassword(id: string, store: PeopleStore = pgPeopleStore): Promise<string | null> {
  return openPassword((await store.get(id))?.pw);
}

export interface PersonInput { email: string; name: string; role: Role; locations?: string[]; password?: string }

/**
 * Maps each requested location to its canonical config spelling, matching on a normalized
 * (trimmed, lower-cased) key so case or whitespace differences do not count as a mismatch.
 * Returns the canonical names (deduped, in request order) and any that matched nothing. Storing
 * the canonical form is what keeps a person's locations from drifting out of sync with the config.
 */
function canonLocations(locations: string[], known: string[]): { canon: string[]; bad: string[] } {
  const byNorm = new Map(known.map((k) => [norm(k), k]));
  const canon: string[] = [];
  const bad: string[] = [];
  for (const l of locations) {
    const c = byNorm.get(norm(l));
    if (!c) bad.push(l);
    else if (!canon.includes(c)) canon.push(c);
  }
  return { canon, bad };
}

/** Validates the input and returns the canonical location list to store ([] for roles that see every location). */
function validate(i: PersonInput, knownLocations: string[]): string[] {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.email || '')) throw new PeopleError('Enter a valid email address.');
  if (!i.name?.trim()) throw new PeopleError('Enter a name.');
  if (!ROLES.includes(i.role)) throw new PeopleError('Choose an access type.');
  if (!isLocationScoped(i.role)) return [];
  if (!i.locations?.length) throw new PeopleError('Choose at least one location for a location-scoped manager.');
  const { canon, bad } = canonLocations(i.locations, knownLocations);
  if (bad.length) throw new PeopleError(`Unknown location: ${bad.join(', ')}`);
  return canon;
}

export async function addPerson(i: PersonInput, knownLocations: string[], store: PeopleStore = pgPeopleStore): Promise<PublicPerson> {
  const locations = validate(i, knownLocations);
  const bad = passwordProblem(i.password ?? '');
  if (bad) throw new PeopleError(bad);
  if (await store.getByEmail(norm(i.email))) throw new PeopleError('Someone with that email already exists.');
  const { salt, hash } = hashPassword(i.password!);
  const p: Person = { id: randomUUID(), email: norm(i.email), name: i.name.trim(), role: i.role, locations, salt, hash, pw: sealPassword(i.password!) };
  try {
    await store.put(p);
  } catch (e) {
    if (isUniqueViolation(e)) throw new PeopleError('Someone with that email already exists.');
    throw e;
  }
  return toPublic(p);
}

export async function updatePerson(id: string, i: Partial<PersonInput>, actorId: string, knownLocations: string[], store: PeopleStore = pgPeopleStore): Promise<PublicPerson> {
  const cur = await store.get(id);
  if (!cur) throw new PeopleError('Person not found.');
  const next = { email: i.email ?? cur.email, name: i.name ?? cur.name, role: (i.role ?? cur.role) as Role, locations: i.locations ?? cur.locations };
  const locations = validate(next, knownLocations);
  const clash = await store.getByEmail(norm(next.email));
  if (clash && clash.id !== id) throw new PeopleError('Someone with that email already exists.');
  if (canManageUsers(cur.role) && !canManageUsers(next.role)) {
    if (id === actorId) throw new PeopleError('You cannot remove your own user-management access.');
    if (await managerCount(store) <= 1) throw new PeopleError('There must always be at least one admin who can manage users.');
  }
  const upd: Person = { ...cur, email: norm(next.email), name: next.name.trim(), role: next.role, locations };
  if (i.password) {
    const bad = passwordProblem(i.password);
    if (bad) throw new PeopleError(bad);
    Object.assign(upd, hashPassword(i.password), { pw: sealPassword(i.password) });
  }
  await store.put(upd);
  return toPublic(upd);
}

/**
 * Sets one person's password, updating both the scrypt hash (for sign-in) and the AES vault copy
 * (for the admin reveal). Shared by the admin edit form and the /forgot reset flow so the two never drift.
 */
export async function setPersonPassword(id: string, newPassword: string, store: PeopleStore = pgPeopleStore): Promise<void> {
  const bad = passwordProblem(newPassword);
  if (bad) throw new PeopleError(bad);
  const cur = await store.get(id);
  if (!cur) throw new PeopleError('Person not found.');
  await store.put({ ...cur, ...hashPassword(newPassword), pw: sealPassword(newPassword) });
}

export async function removePerson(id: string, actorId: string, store: PeopleStore = pgPeopleStore): Promise<void> {
  const cur = await store.get(id);
  if (!cur) throw new PeopleError('Person not found.');
  if (id === actorId) throw new PeopleError('You cannot remove yourself.');
  if (canManageUsers(cur.role) && (await managerCount(store)) <= 1) throw new PeopleError('You cannot remove the last admin who can manage users.');
  await store.remove(id);
}

/** Replaces one person's location list (used when a location is renamed or removed). */
export async function setPersonLocations(id: string, locations: string[], store: PeopleStore = pgPeopleStore): Promise<void> {
  const cur = await store.get(id);
  if (!cur) return;
  await store.put({ ...cur, locations });
}

/** When a location is removed, strip it from every Location person; a Location person left with none is rejected by the caller. */
export async function peopleUsingLocation(name: string, store: PeopleStore = pgPeopleStore): Promise<Person[]> {
  return (await store.list()).filter((p) => isLocationScoped(p.role) && p.locations.includes(name));
}
