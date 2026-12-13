import type { ExecutionContext } from '@nestjs/common';
import { AuthGuard, readSessionCookie, SESSION_COOKIE } from './auth.guard.js';

describe('AuthGuard', () => {
  it('lets socket messages through, since sockets are checked when they connect', async () => {
    // No database or reflector is needed: the guard must return before touching either.
    const guard = new AuthGuard(undefined as never, undefined as never);
    const wsContext = { getType: () => 'ws' } as unknown as ExecutionContext;
    await expect(guard.canActivate(wsContext)).resolves.toBe(true);
  });
});

describe('readSessionCookie', () => {
  it('finds the session token among other cookies', () => {
    expect(readSessionCookie(`theme=dark; ${SESSION_COOKIE}=abc123; other=1`)).toBe('abc123');
    expect(readSessionCookie('theme=dark')).toBeUndefined();
    expect(readSessionCookie(undefined)).toBeUndefined();
  });
});
