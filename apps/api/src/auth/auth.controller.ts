import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { Db } from '../db.js';
import { FilesService } from '../files.service.js';
import { normalizePrefs, NOTIFY_KINDS } from '../notify-prefs.js';
import { RealtimeGateway } from '../realtime.gateway.js';
import { int, text } from '../validate.js';
import {
  CurrentUser,
  hashToken,
  Public,
  readSessionCookie,
  SESSION_COOKIE,
  type AuthUser,
} from './auth.guard.js';
import { verifyPassword } from './password.js';
import { hashRecoveryCode } from './security.controller.js';
import { verifyCode } from './totp.js';

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

// shortcut: failed sign-ins are counted in memory, per email. Move to @nestjs/throttler if this runs on more than one process.
const failures = new Map<string, { count: number; lockedUntil: number }>();

@Controller('auth')
export class AuthController {
  constructor(
    private readonly db: Db,
    private readonly realtime: RealtimeGateway,
    private readonly files: FilesService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    const email = text(body.email, 'Email', 190).toLowerCase();
    const password = text(body.password, 'Password', 200);

    const attempt = failures.get(email);
    if (attempt && attempt.lockedUntil > Date.now()) {
      throw new HttpException('Too many attempts. Try again in a minute.', 429);
    }

    const [user] = await this.db.query<{
      id: number;
      password_hash: string | null;
      totp_secret: string | null;
      totp_last_step: number | null;
      recovery_codes: string[] | null;
    }>('SELECT id, password_hash, totp_secret, totp_last_step, recovery_codes FROM users WHERE email = ?', [email]);
    const fail = (message: string) => {
      const count = (attempt?.count ?? 0) + 1;
      failures.set(email, { count, lockedUntil: count >= 5 ? Date.now() + 60_000 : 0 });
      return new UnauthorizedException(message);
    };
    if (!(await verifyPassword(password, user?.password_hash))) throw fail('Wrong email or password');

    // Two-factor: the password alone is not enough. The first request comes without a code and is
    // told to ask for one; the second carries the authenticator code or a one-time recovery code.
    if (user.totp_secret) {
      if (body.code == null || body.code === '') return { twoFactor: true };
      const code = text(body.code, 'Code', 20).replace(/\s/g, '');
      const step = verifyCode(user.totp_secret, code, user.totp_last_step);
      if (step !== null) {
        await this.db.run('UPDATE users SET totp_last_step = ? WHERE id = ?', [step, user.id]);
      } else {
        const hashed = hashRecoveryCode(code);
        const remaining = (user.recovery_codes ?? []).filter((c) => c !== hashed);
        if (remaining.length === (user.recovery_codes ?? []).length) throw fail('That code is not right');
        await this.db.run('UPDATE users SET recovery_codes = ? WHERE id = ?', [JSON.stringify(remaining), user.id]);
      }
    }
    failures.delete(email);

    const [membership] = await this.db.query(
      'SELECT 1 FROM team_members WHERE user_id = ? AND removed_at IS NULL LIMIT 1',
      [user.id],
    );
    if (!membership) throw new ForbiddenException('You are not in any team. Ask a manager to add you.');

    const token = randomBytes(32).toString('hex');
    await this.db.run(
      'INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 30 DAY)',
      [user.id, hashToken(token)],
    );
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: THIRTY_DAYS,
      path: '/',
    });
    return { ok: true };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readSessionCookie(req.headers.cookie);
    if (token) await this.db.run('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  @Patch('me')
  async updateProfile(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    await this.db.run('UPDATE users SET name = ?, job_title = ?, phone = ?, bio = ? WHERE id = ?', [
      text(body.name, 'Name', 120),
      text(body.jobTitle, 'Job title', 120, false),
      text(body.phone, 'Phone', 40, false),
      text(body.bio, 'Bio', 2000, false),
      user.id,
    ]);
    this.realtime.toTeam(user.teamId, 'changed');
    return { ok: true };
  }

  /** Saves which kinds of notification the user wants. Body: { review, tasks, direct, team } booleans. */
  @Patch('me/notifications')
  async updateNotifications(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    for (const kind of NOTIFY_KINDS) {
      if (typeof body[kind] !== 'boolean') throw new BadRequestException(`${kind} must be true or false`);
    }
    const prefs = normalizePrefs(body);
    await this.db.run('UPDATE users SET notify_prefs = ? WHERE id = ?', [JSON.stringify(prefs), user.id]);
    return prefs;
  }

  /** Sets the profile photo to an image the user uploaded through POST /files. */
  @Post('me/avatar')
  @HttpCode(200)
  async setAvatar(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const file = await this.files.findOwn(int(body.fileId, 'File'), user);
    if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(file.mime)) {
      await this.files.remove(file);
      throw new BadRequestException('A profile photo must be a PNG, JPEG, GIF, WebP or AVIF image');
    }
    if (file.size > 5 * 1024 * 1024) {
      await this.files.remove(file);
      throw new BadRequestException('A profile photo can be at most 5 MB');
    }
    await this.removeAvatar(user);
    await this.db.run('UPDATE users SET avatar_file_id = ? WHERE id = ?', [file.id, user.id]);
    this.realtime.toTeam(user.teamId, 'changed');
    return { ok: true };
  }

  @Delete('me/avatar')
  async deleteAvatar(@CurrentUser() user: AuthUser) {
    await this.removeAvatar(user);
    this.realtime.toTeam(user.teamId, 'changed');
    return { ok: true };
  }

  private async removeAvatar(user: AuthUser) {
    if (!user.avatarFileId) return;
    const old = await this.files.find(user.avatarFileId, user).catch(() => null);
    await this.db.run('UPDATE users SET avatar_file_id = NULL WHERE id = ?', [user.id]);
    if (old) await this.files.remove(old);
  }
}
