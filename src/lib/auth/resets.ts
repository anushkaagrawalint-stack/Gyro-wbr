import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { sendResetCodeEmail } from '../email/send';
import { setPersonPassword } from './people';
import { pgPeopleStore, type PeopleStore } from './peopleStore';
import { pgResetStore, type ResetStore } from './resetStore';

/**
 * The /forgot one-time-code flow. Two steps:
 *   requestReset(email)                 -> always a generic result (anti-enumeration), sends a code if allowed
 *   verifyReset(email, code, password)  -> checks the code and sets the new password
 *
 * Rules: 10-minute expiry, single-use, up to 5 wrong attempts per code, a 3-minute cooldown between
 * requests, and at most 3 requests per user per 24 hours. Codes are stored only as sha256(code | pepper).
 */
export const CODE_TTL_MIN = 10;
const COOLDOWN_MS = 3 * 60_000;
const MAX_PER_DAY = 3;
const MAX_ATTEMPTS = 5;

const norm = (e: string) => e.trim().toLowerCase();

/** The pepper for the code hash: the vault key, or the session secret, or a dev fallback. */
function pepper(): string {
  return process.env.PASSWORD_VAULT_KEY || process.env.SESSION_SECRET || 'gwbr-reset-pepper-dev';
}
const hashCode = (code: string) => createHash('sha256').update(`${code}|${pepper()}`).digest('hex');

const sixDigit = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * Step 1. Returns nothing meaningful on purpose: whether the email exists, and whether a throttle
 * blocked it, both look the same to the caller. A code is sent only when the email is real and no
 * throttle applies.
 */
export async function requestReset(
  email: string,
  people: PeopleStore = pgPeopleStore,
  resets: ResetStore = pgResetStore,
): Promise<void> {
  const person = await people.getByEmail(norm(email));
  if (!person) return; // unknown email: say nothing different

  const last = await resets.lastRequestAt(person.id);
  if (last && Date.now() - last.getTime() < COOLDOWN_MS) return; // cooldown: fail silently
  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000);
  if ((await resets.countSince(person.id, dayAgo)) >= MAX_PER_DAY) return; // daily cap: fail silently

  const code = sixDigit();
  await resets.create({
    id: randomUUID(),
    userId: person.id,
    email: person.email,
    codeHash: hashCode(code),
    expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000),
  });
  try {
    await sendResetCodeEmail({ to: person.email, name: person.name, code, minutes: CODE_TTL_MIN });
  } catch (e) {
    console.error('reset email failed', e); // do not leak the failure to the caller
  }
}

export class ResetError extends Error {}

/**
 * Step 2. On a correct, unexpired code with attempts left, sets the new password (hash + vault) and
 * marks the code used. Wrong email / wrong code / expired all return the same generic message.
 */
export async function verifyReset(
  email: string,
  code: string,
  newPassword: string,
  people: PeopleStore = pgPeopleStore,
  resets: ResetStore = pgResetStore,
): Promise<void> {
  if (typeof newPassword !== 'string' || newPassword.length < 8) throw new ResetError('Password must be at least 8 characters.');

  const generic = 'That code is invalid or has expired. Request a new one.';
  const person = await people.getByEmail(norm(email));
  if (!person) throw new ResetError(generic); // unknown email: same message

  const row = await resets.activeFor(person.id);
  if (!row) throw new ResetError(generic);
  if (row.attempts >= MAX_ATTEMPTS) throw new ResetError('Too many attempts on this code. Request a new one.');

  const given = Buffer.from(hashCode(String(code ?? '')));
  const want = Buffer.from(row.code_hash);
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    await resets.bumpAttempts(row.id);
    throw new ResetError(generic);
  }

  await resets.markUsed(row.id);
  await setPersonPassword(person.id, newPassword, people);
}
