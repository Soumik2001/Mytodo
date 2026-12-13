import { base32Decode, base32Encode, codeAtStep, verifyCode } from './totp.js';

// Test values from RFC 6238, appendix B (SHA-1, secret "12345678901234567890"), last 6 digits.
const secret = base32Encode(Buffer.from('12345678901234567890'));
const vectors: [seconds: number, code: string][] = [
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
];

describe('TOTP', () => {
  it('round-trips base32', () => {
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
  });

  it('matches the RFC 6238 test values', () => {
    for (const [seconds, code] of vectors) expect(codeAtStep(secret, Math.floor(seconds / 30))).toBe(code);
  });

  it('accepts the current code and the one either side, and nothing else', () => {
    const now = 1234567890 * 1000;
    const step = Math.floor(1234567890 / 30);
    expect(verifyCode(secret, '005924', null, now)).toBe(step);
    expect(verifyCode(secret, codeAtStep(secret, step - 1), null, now)).toBe(step - 1);
    expect(verifyCode(secret, codeAtStep(secret, step + 1), null, now)).toBe(step + 1);
    expect(verifyCode(secret, codeAtStep(secret, step - 2), null, now)).toBeNull();
    expect(verifyCode(secret, '000000', null, now)).toBeNull();
    expect(verifyCode(secret, 'abcdef', null, now)).toBeNull();
  });

  it('refuses a code that was already used', () => {
    const now = 1234567890 * 1000;
    const step = Math.floor(1234567890 / 30);
    expect(verifyCode(secret, '005924', step, now)).toBeNull();
  });
});
