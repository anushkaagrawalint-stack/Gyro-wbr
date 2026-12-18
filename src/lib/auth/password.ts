import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEYLEN = 64;

/** Salted scrypt hash. The password itself is never stored. */
export function hashPassword(password: string, salt: string = randomBytes(16).toString('hex')): { salt: string; hash: string } {
  const hash = scryptSync(password, salt, KEYLEN).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, hash: string): boolean {
  const a = Buffer.from(scryptSync(password, salt, KEYLEN).toString('hex'), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function passwordProblem(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  return null;
}

/**
 * Recoverable copy of a password so an admin can look it up (AES-256-GCM). Needs PASSWORD_VAULT_KEY (16+ characters);
 * without it nothing is kept and only the one-way hash exists. Never sent to the browser except through the admin-only reveal route.
 */
function vaultKey(): Buffer | null {
  const k = process.env.PASSWORD_VAULT_KEY;
  return k && k.length >= 16 ? scryptSync(k, 'gwbr-password-vault', 32) : null;
}
export const vaultReady = () => vaultKey() !== null;

export function sealPassword(password: string): string | undefined {
  const key = vaultKey();
  if (!key) return undefined;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(password, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

export function openPassword(sealed: string | undefined): string | null {
  const key = vaultKey();
  if (!key || !sealed) return null;
  try {
    const [iv, tag, enc] = sealed.split('.').map((x) => Buffer.from(x, 'base64'));
    const d = createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
  } catch { return null; }   // wrong key or damaged value
}
