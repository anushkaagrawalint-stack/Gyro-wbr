import { cookies } from 'next/headers';
import type { PublicPerson, Role } from '../types';
import { ensureFirstAdmin, getPerson, toPublic } from './people';
import { canEditBudget, canEditLocations, canEditMappings, canManageData, canManageUsers, canViewPasswords } from './roles';
import { COOKIE_NAME, readSessionToken } from './session';

/** The signed-in person, re-read from the database on every request (so a removed person loses access at once). */
export async function currentPerson(): Promise<PublicPerson | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  const sess = readSessionToken(token);
  if (!sess) return null;
  await ensureFirstAdmin();
  const p = await getPerson(sess.uid);
  return p ? toPublic(p) : null;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) { super(message); }
}

/** Mutating requests must come from our own pages: a custom header a cross-site form cannot send. */
function checkCsrf(req: Request): void {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.get('x-requested-with') !== 'gwbr') throw new HttpError(403, 'Forbidden.');
}

export async function requirePerson(req: Request): Promise<PublicPerson> {
  checkCsrf(req);
  const p = await currentPerson();
  if (!p) throw new HttpError(401, 'Please sign in.');
  return p;
}

/** Checks a capability server-side (re-read from the DB), returning the signed-in person. */
async function requireCap(req: Request, ok: (r: Role) => boolean, msg = 'Not allowed.'): Promise<PublicPerson> {
  const p = await requirePerson(req);
  if (!ok(p.role)) throw new HttpError(403, msg);
  return p;
}

/** Manage users (Kutlerri or Super Admin): the People & access screen. */
export const requireManageUsers = (req: Request) => requireCap(req, canManageUsers, 'Not allowed to manage users.');
/** General data/config screens: weeks, catering, delivery apps, formatting (Kutlerri or Super Admin). */
export const requireManageData = (req: Request) => requireCap(req, canManageData, 'Not allowed.');
/** Edit the store-locations config (Kutlerri or Super Admin). */
export const requireEditLocations = (req: Request) => requireCap(req, canEditLocations, 'Not allowed to edit locations.');
/** Edit the dining-option mapping (Kutlerri Admin only). */
export const requireEditMappings = (req: Request) => requireCap(req, canEditMappings, 'Only a Kutlerri Admin can edit the mapping.');
/** Type in the budget (Kutlerri, Super or Corporate Admin). */
export const requireEditBudget = (req: Request) => requireCap(req, canEditBudget, 'Not allowed to edit the budget.');
/** Reveal a stored password (Kutlerri Admin only). */
export const requireViewPasswords = (req: Request) => requireCap(req, canViewPasswords, 'Only a Kutlerri Admin can view passwords.');

/** Wraps a route handler: HttpError and expected domain errors become JSON with the right status. */
export function handle<A extends unknown[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try {
      return await fn(...a);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
      const name = (e as Error)?.constructor?.name;
      if (name === 'WeekConflict') return Response.json({ error: (e as Error).message, conflict: true }, { status: 409 });
      if (name === 'UnmappedError') return Response.json({ error: (e as Error).message, unmapped: (e as unknown as { unmapped: unknown }).unmapped }, { status: 422 });
      if (name === 'PeopleError' || name === 'ConfigError' || name === 'WeekError' || name === 'ResetError') return Response.json({ error: (e as Error).message }, { status: 400 });
      console.error(e);
      return Response.json({ error: 'Something went wrong on the server.' }, { status: 500 });
    }
  };
}

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
