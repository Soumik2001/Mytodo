import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { Db } from '../db.js';
import { normalizePrefs, type NotifyPrefs } from '../notify-prefs.js';

export const SESSION_COOKIE = 'mytodo_session';
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export type AuthUser = {
  id: number;
  name: string;
  email: string;
  jobTitle: string;
  phone: string;
  bio: string;
  avatarFileId: number | null;
  notifyPrefs: NotifyPrefs;
  twoFactor: boolean;
  /** Still on the default password from an invite; only the /auth routes work until it is changed. */
  mustChangePassword: boolean;
  teamId: number;
  teamName: string;
  role: Role;
};

export const ROLES = ['admin', 'manager', 'member'] as const;
export type Role = (typeof ROLES)[number];

/** Admins and managers run the team: they see every task and can create, assign and review. */
export const canManage = (user: Pick<AuthUser, 'role'>) => user.role !== 'member';

/** Marks a route that works without signing in. */
export const Public = () => SetMetadata('public', true);

/** The signed-in user, attached by AuthGuard. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user as AuthUser,
);

export function requireManager(user: AuthUser) {
  if (!canManage(user)) throw new ForbiddenException('Only a manager or admin can do this');
}

/** Pulls the session token out of a Cookie header (HTTP request or socket handshake). */
export function readSessionCookie(cookieHeader: string | undefined): string | undefined {
  const match = (cookieHeader ?? '').match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
  return match?.[1];
}

/**
 * The signed-in user, in the team their browser is looking at: the one saved on the session
 * (POST /team/switch), or the first team they joined. Teams they were removed from do not count.
 */
export async function findSessionUser(db: Db, token: string): Promise<AuthUser | undefined> {
  const [user] = await db.query<AuthUser>(
    `SELECT u.id, u.name, u.email, u.job_title AS jobTitle, u.phone, COALESCE(u.bio, '') AS bio,
            u.avatar_file_id AS avatarFileId, u.notify_prefs AS notifyPrefs, u.totp_secret IS NOT NULL AS twoFactor,
            u.must_change_password AS mustChangePassword,
            t.id AS teamId, t.name AS teamName, tm.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN team_members tm ON tm.user_id = u.id AND tm.removed_at IS NULL
       JOIN teams t ON t.id = tm.team_id
      WHERE s.token_hash = ? AND s.expires_at > NOW()
      ORDER BY (t.id <=> s.team_id) DESC, tm.joined_at, t.id
      LIMIT 1`,
    [hashToken(token)],
  );
  if (user) {
    user.notifyPrefs = normalizePrefs(user.notifyPrefs);
    user.twoFactor = !!user.twoFactor; // MySQL gives 0 or 1
    user.mustChangePassword = !!user.mustChangePassword;
  }
  return user;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly db: Db,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    // Socket messages also pass through this global guard. A socket was already checked
    // when it connected (RealtimeGateway.afterInit), so only HTTP requests are checked here.
    if (ctx.getType() !== 'http') return true;
    if (this.reflector.getAllAndOverride('public', [ctx.getHandler(), ctx.getClass()])) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = readSessionCookie(req.headers.cookie);
    const user = token && (await findSessionUser(this.db, token));
    if (!user) throw new UnauthorizedException('Sign in first');

    await this.db.run('UPDATE users SET last_seen_at = NOW() WHERE id = ?', [user.id]);
    req.user = user;
    // Someone still on a default password can reach only the account routes, to set their own.
    if (user.mustChangePassword && !req.path.startsWith('/auth/')) {
      throw new ForbiddenException('Choose your own password first');
    }
    return true;
  }
}
