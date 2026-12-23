import { PeopleError, addPerson, canSeeUser, isInternalEmail, listPeople, toPublic, type PersonInput } from '@/lib/auth/people';
import { handle, json, requireManageUsers } from '@/lib/auth/request';
import { assignableRoles } from '@/lib/auth/roles';
import { loadLocations } from '@/lib/data/config';
import { sendWelcomeEmail } from '@/lib/email/send';
import { storage } from '@/lib/storage';

export const dynamic = 'force-dynamic';

/** Only user-managers (Kutlerri / Super Admin). A Super Admin never sees @kutlerri.ai or Kutlerri Admin accounts. */
export const GET = handle(async (req: Request) => {
  const me = await requireManageUsers(req);
  const s = storage();
  const all = await listPeople();
  const people = all.filter((p) => canSeeUser(me.role, p)).map(toPublic);
  const locations = (await loadLocations(s)).filter((l) => !l.hidden).map((l) => l.name);
  return json({ people, locations });
});

export const POST = handle(async (req: Request) => {
  const me = await requireManageUsers(req);
  const s = storage();
  const body = (await req.json().catch(() => ({}))) as PersonInput;
  if (!assignableRoles(me.role).includes(body.role)) throw new PeopleError('That access type is not available to you.');
  if (isInternalEmail(body.email) && me.role !== 'kutlerri_admin') throw new PeopleError('That email domain is not available to you.');
  const known = (await loadLocations(s)).map((l) => l.name);
  const person = await addPerson({ email: body.email, name: body.name, role: body.role, locations: body.locations, password: body.password }, known);
  // Welcome email with the sign-in details. Best-effort: a mail failure never undoes the created account.
  let emailed = false;
  try {
    const loginUrl = new URL('/login', req.url).toString();
    const r = await sendWelcomeEmail({ to: person.email, name: person.name, email: person.email, password: body.password!, loginUrl });
    emailed = !r.stub;
  } catch (e) {
    console.error('welcome email failed', e);
  }
  return json({ person, emailed }, 201);
});
