import { PeopleError, getPerson, ownerCanManage, removePerson, updatePerson, type PersonInput } from '@/lib/auth/people';
import { handle, json, requireOwner } from '@/lib/auth/request';
import { loadLocations } from '@/lib/data/config';
import { storage } from '@/lib/storage';

type Ctx = { params: Promise<{ id: string }> };

/** An owner may only touch owner and manager logins that are not @kutlerri.ai; anyone else looks like "not found". */
async function guard(me: { role: string }, id: string, next?: Partial<PersonInput>) {
  if (me.role === 'admin') return;
  const cur = await getPerson(storage(), id);
  if (!cur || !ownerCanManage(cur)) throw new PeopleError('Person not found.');
  if (next && !ownerCanManage({ email: next.email ?? cur.email, role: (next.role ?? cur.role) })) throw new PeopleError('That access type or email domain is not available to you.');
}

/** PUT: change name, email, access type, locations, and/or reset the password (send `password`). */
export const PUT = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireOwner(req);
  const { id } = await params;
  const s = storage();
  const body = (await req.json().catch(() => ({}))) as Partial<PersonInput>;
  await guard(me, id, body);
  const known = (await loadLocations(s)).map((l) => l.name);
  const person = await updatePerson(s, id, { email: body.email, name: body.name, role: body.role, locations: body.locations, password: body.password || undefined }, me.id, known);
  return json({ person });
});

export const DELETE = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireOwner(req);
  const { id } = await params;
  if (!id) throw new PeopleError('Person not found.');
  await guard(me, id);
  await removePerson(storage(), id, me.id);
  return json({ ok: true });
});
