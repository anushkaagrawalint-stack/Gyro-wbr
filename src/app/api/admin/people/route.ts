import { PeopleError, addPerson, listPeople, ownerCanManage, toPublic, type PersonInput } from '@/lib/auth/people';
import { handle, json, requireOwner } from '@/lib/auth/request';
import { loadLocations } from '@/lib/data/config';
import { storage } from '@/lib/storage';

export const dynamic = 'force-dynamic';

/** Admins manage everyone. The owner (client login) manages owners and managers only, and never sees @kutlerri.ai logins or admins. */
export const GET = handle(async (req: Request) => {
  const me = await requireOwner(req);
  const s = storage();
  const all = await listPeople(s);
  const people = (me.role === 'admin' ? all : all.filter(ownerCanManage)).map(toPublic);
  const locations = (await loadLocations(s)).filter((l) => !l.hidden).map((l) => l.name);
  return json({ people, locations });
});

export const POST = handle(async (req: Request) => {
  const me = await requireOwner(req);
  const s = storage();
  const body = (await req.json().catch(() => ({}))) as PersonInput;
  if (me.role !== 'admin' && !ownerCanManage({ email: body.email, role: body.role })) throw new PeopleError('That access type or email domain is not available to you.');
  const known = (await loadLocations(s)).map((l) => l.name);
  const person = await addPerson(s, { email: body.email, name: body.name, role: body.role, locations: body.locations, password: body.password }, known);
  return json({ person }, 201);
});
