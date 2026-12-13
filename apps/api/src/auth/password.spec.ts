import { hashPassword, verifyPassword } from './password.js';

describe('password hashing', () => {
  it('accepts the right password and rejects a wrong one', async () => {
    const stored = await hashPassword('correct horse');
    expect(await verifyPassword('correct horse', stored)).toBe(true);
    expect(await verifyPassword('wrong horse', stored)).toBe(false);
  });

  it('rejects any password when the user has no hash', async () => {
    expect(await verifyPassword('anything', null)).toBe(false);
    expect(await verifyPassword('', undefined)).toBe(false);
  });
});

describe('defaultPassword', () => {
  it('is the first name with a capital letter, then the year', async () => {
    const { defaultPassword } = await import('./password.js');
    expect(defaultPassword('Arif Dhali', 2026)).toBe('Arif2026');
    expect(defaultPassword('  soumik  mondal ', 2026)).toBe('Soumik2026');
    expect(defaultPassword('PRIYA', 2027)).toBe('Priya2027');
  });
});
