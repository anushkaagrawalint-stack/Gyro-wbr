import { requestReset } from '@/lib/auth/resets';
import { handle, HttpError } from '@/lib/auth/request';

export const dynamic = 'force-dynamic';

/** Step 1 of /forgot: ask for a code. Always a generic "ok" so it never reveals which emails exist. */
export const POST = handle(async (req: Request) => {
  if (req.headers.get('x-requested-with') !== 'gwbr') throw new HttpError(403, 'Forbidden.');
  const body = (await req.json().catch(() => ({}))) as { email?: string };
  const email = String(body.email ?? '').trim();
  if (email) await requestReset(email);
  return Response.json({ ok: true });
});
