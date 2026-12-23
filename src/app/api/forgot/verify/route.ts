import { verifyReset } from '@/lib/auth/resets';
import { handle, HttpError } from '@/lib/auth/request';

export const dynamic = 'force-dynamic';

/** Step 2 of /forgot: submit the code and a new password. ResetError -> 400 with a generic message. */
export const POST = handle(async (req: Request) => {
  if (req.headers.get('x-requested-with') !== 'gwbr') throw new HttpError(403, 'Forbidden.');
  const body = (await req.json().catch(() => ({}))) as { email?: string; code?: string; password?: string };
  await verifyReset(String(body.email ?? ''), String(body.code ?? ''), String(body.password ?? ''));
  return Response.json({ ok: true });
});
