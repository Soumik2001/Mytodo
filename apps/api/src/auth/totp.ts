import { createHmac, randomBytes } from 'node:crypto';

// Time-based one-time passwords (RFC 6238) as used by Google Authenticator, Microsoft
// Authenticator, Authy and others: HMAC-SHA1, a new 6-digit code every 30 seconds.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PERIOD_MS = 30_000;

export function base32Encode(bytes: Buffer): string {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}

export function base32Decode(text: string): Buffer {
  let bits = '';
  for (const char of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += ALPHABET.indexOf(char).toString(2).padStart(5, '0');
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((b) => parseInt(b, 2)));
}

/** A new 160-bit secret, in the base32 form authenticator apps accept. */
export const newSecret = () => base32Encode(randomBytes(20));

/** What an authenticator app scans as a QR code. */
export const otpauthUrl = (secret: string, account: string, issuer = 'Mytodo') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}` +
  `?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

export function codeAtStep(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hash[19] & 0x0f;
  const number = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
  return String(number % 1_000_000).padStart(6, '0');
}

/**
 * Checks a code against the current 30-second step and the one on either side (for clock drift).
 * Returns the step it matched, or null. A step at or before `lastStep` is refused, so a code
 * that was already accepted cannot be replayed.
 */
export function verifyCode(secret: string, code: string, lastStep: number | null, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / PERIOD_MS);
  for (const step of [current, current - 1, current + 1]) {
    if (step > (lastStep ?? -1) && codeAtStep(secret, step) === code) return step;
  }
  return null;
}
