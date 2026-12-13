import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

// Stored as "salt:hash", both hex. db/setup.mjs writes the same format.
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}

/**
 * The starting password for someone a manager adds: their first name with a capital letter,
 * then the current year, for example "Arif2026". It is easy to guess on purpose (the manager can
 * tell them without looking it up), which is why the account must change it at first sign-in.
 */
export function defaultPassword(name: string, year = new Date().getFullYear()) {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() + year;
}

const dummy = `${'00'.repeat(16)}:${'00'.repeat(64)}`;

/** Does the same work when the user does not exist, so timing does not reveal which emails are registered. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [salt, hash] = (stored || dummy).split(':');
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex')) && !!stored;
}
