import { revealPassword } from '@/lib/auth/people';
import { vaultReady } from '@/lib/auth/password';
import { handle, json, requireViewPasswords } from '@/lib/auth/request';

export const dynamic = 'force-dynamic';

/** Admins only: the stored password of one account. `password` is null for accounts set before this existed (reset them once). */
export const GET = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  await requireViewPasswords(req);
  const { id } = await params;
  return json({ password: await revealPassword(id), vault: vaultReady() });
});
