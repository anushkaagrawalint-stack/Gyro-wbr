import { PeopleError, canSeeUser, getPerson, isInternalEmail, removePerson, updatePerson, type PersonInput } from '@/lib/auth/people';
import { handle, json, requireManageUsers } from '@/lib/auth/request';
import { assignableRoles, canDeleteUser, canEditUser } from '@/lib/auth/roles';
import { loadLocations } from '@/lib/data/config';
import { storage } from '@/lib/storage';
import type { PublicPerson } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Who `me` may touch: a person they can see and are allowed to edit. The Kutlerri Admin account and
 * (for a Super Admin) other Super Admins are off-limits; those look like "not found". A role change
 * must stay within what `me` can assign, and only a Kutlerri Admin may set an @kutlerri.ai email.
 */
async function guard(me: PublicPerson, id: string, next?: Partial<PersonInput>) {
  const cur = await getPerson(id);
  if (!cur || !canSeeUser(me.role, cur)) throw new PeopleError('Person not found.');
  if (!canEditUser(me.role, cur.role)) throw new PeopleError('You cannot change this account.');
  if (next?.role && next.role !== cur.role && !assignableRoles(me.role).includes(next.role)) throw new PeopleError('That access type is not available to you.');
  if (next?.email && isInternalEmail(next.email) && me.role !== 'kutlerri_admin') throw new PeopleError('That email domain is not available to you.');
  return cur;
}

/** PUT: change name, email, access type, locations, and/or reset the password (send `password`). */
export const PUT = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireManageUsers(req);
  const { id } = await params;
  const s = storage();
  const body = (await req.json().catch(() => ({}))) as Partial<PersonInput>;
  await guard(me, id, body);
  const known = (await loadLocations(s)).map((l) => l.name);
  const person = await updatePerson(id, { email: body.email, name: body.name, role: body.role, locations: body.locations, password: body.password || undefined }, me.id, known);
  return json({ person });
});

export const DELETE = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireManageUsers(req);
  const { id } = await params;
  if (!id) throw new PeopleError('Person not found.');
  const cur = await getPerson(id);
  if (!cur || !canSeeUser(me.role, cur)) throw new PeopleError('Person not found.');
  if (!canDeleteUser(me.role, cur.role)) throw new PeopleError('You cannot remove this account.');
  await removePerson(id, me.id);
  return json({ ok: true });
});
