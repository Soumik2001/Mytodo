import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, HttpCode, Post, Req } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { Db } from '../db.js';
import { RealtimeGateway } from '../realtime.gateway.js';
import { text } from '../validate.js';
import { CurrentUser, hashToken, Public, readSessionCookie, type AuthUser } from './auth.guard.js';
import { defaultPassword, hashPassword, verifyPassword } from './password.js';
import { newSecret, otpauthUrl, verifyCode } from './totp.js';

export const hashRecoveryCode = (code: string) =>
  createHash('sha256').update(code.trim().toLowerCase()).digest('hex');

/** Changes to how the signed-in user signs in: email, password and two-factor. */
@Controller('auth')
export class SecurityController {
  constructor(
    private readonly db: Db,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Every change here asks for the current password, so an unattended signed-in browser is not enough. */
  private async requirePassword(user: AuthUser, password: unknown) {
    const [row] = await this.db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = ?', [
      user.id,
    ]);
    if (!(await verifyPassword(text(password, 'Current password', 200), row?.password_hash))) {
      throw new ForbiddenException('The current password is not right');
    }
  }

  @Post('me/email')
  @HttpCode(200)
  async changeEmail(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const email = text(body.email, 'Email', 190).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('That email does not look right');
    await this.requirePassword(user, body.password);
    const [taken] = await this.db.query('SELECT id FROM users WHERE email = ? AND id <> ?', [email, user.id]);
    if (taken) throw new ConflictException('Someone else already uses that email');
    await this.db.run('UPDATE users SET email = ? WHERE id = ?', [email, user.id]);
    this.realtime.toTeam(user.teamId, 'changed');
    return { email };
  }

  @Post('me/password')
  @HttpCode(200)
  async changePassword(@CurrentUser() user: AuthUser, @Req() req: Request, @Body() body: Record<string, unknown>) {
    const next = text(body.newPassword, 'New password', 200);
    if (next.length < 8) throw new BadRequestException('The new password needs at least 8 characters');
    await this.requirePassword(user, body.currentPassword);
    await this.db.run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [
      await hashPassword(next),
      user.id,
    ]);
    // Every other browser is signed out; this one stays.
    const token = readSessionCookie(req.headers.cookie);
    await this.db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [user.id, token ? hashToken(token) : '']);
    return { ok: true };
  }

  /**
   * For someone who just signed in with the default password from an invite: sets their own.
   * It needs no current password (they typed it a moment ago to sign in) but works only while
   * the account is still marked as being on its default password.
   */
  @Post('me/first-password')
  @HttpCode(200)
  async firstPassword(@CurrentUser() user: AuthUser, @Req() req: Request, @Body() body: Record<string, unknown>) {
    if (!user.mustChangePassword) throw new ForbiddenException('Use Change password in Settings');
    const next = text(body.newPassword, 'New password', 200);
    if (next.length < 8) throw new BadRequestException('The new password needs at least 8 characters');
    if (next === defaultPassword(user.name)) throw new BadRequestException('Choose a password different from the starting one');
    await this.db.run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [
      await hashPassword(next),
      user.id,
    ]);
    const token = readSessionCookie(req.headers.cookie);
    await this.db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [user.id, token ? hashToken(token) : '']);
    return { ok: true };
  }

  /** Step 1: make a secret for the authenticator app. Nothing changes until step 2 confirms a code. */
  @Post('2fa/setup')
  @HttpCode(200)
  async setupTwoFactor(@CurrentUser() user: AuthUser) {
    if (user.twoFactor) throw new ConflictException('Two-factor sign-in is already on');
    const secret = newSecret();
    await this.db.run('UPDATE users SET totp_pending = ? WHERE id = ?', [secret, user.id]);
    return { secret, otpauthUrl: otpauthUrl(secret, user.email) };
  }

  /** Step 2: prove the app is set up by sending a code. Returns one-time recovery codes, shown once. */
  @Post('2fa/enable')
  @HttpCode(200)
  async enableTwoFactor(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const [row] = await this.db.query<{ totp_pending: string | null }>('SELECT totp_pending FROM users WHERE id = ?', [
      user.id,
    ]);
    if (!row?.totp_pending) throw new BadRequestException('Start the setup again');
    const step = verifyCode(row.totp_pending, text(body.code, 'Code', 10).replace(/\s/g, ''), null);
    if (step === null) throw new BadRequestException('That code is not right. Check the time on your phone and try the next code.');

    const recoveryCodes = Array.from({ length: 8 }, () => {
      const hex = randomBytes(5).toString('hex');
      return `${hex.slice(0, 5)}-${hex.slice(5)}`;
    });
    // shortcut: the secret is stored as it is. Encrypt it with a key from .env if the database is ever hosted elsewhere.
    await this.db.run(
      'UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last_step = ?, recovery_codes = ? WHERE id = ?',
      [step, JSON.stringify(recoveryCodes.map(hashRecoveryCode)), user.id],
    );
    return { recoveryCodes };
  }

  @Post('2fa/disable')
  @HttpCode(200)
  async disableTwoFactor(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    await this.requirePassword(user, body.password);
    await this.db.run(
      'UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL, recovery_codes = NULL WHERE id = ?',
      [user.id],
    );
    return { ok: true };
  }

  private async findReset(token: unknown) {
    const [reset] = await this.db.query<{ id: number; userId: number; name: string }>(
      `SELECT r.id, r.user_id AS userId, u.name
         FROM password_resets r JOIN users u ON u.id = r.user_id
        WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > NOW()`,
      [hashToken(text(token, 'Link', 200))],
    );
    if (!reset) throw new BadRequestException('This link has expired or was already used. Ask for a new one.');
    return reset;
  }

  /** Lets the reset page say whose password it is about, or that the link is no longer valid. */
  @Public()
  @Post('reset-password/check')
  @HttpCode(200)
  async checkReset(@Body() body: Record<string, unknown>) {
    return { name: (await this.findReset(body.token)).name };
  }

  /**
   * Sets a new password from a one-time link. It also signs the person out everywhere and
   * turns two-factor off, so someone who lost their phone can get back in and set it up again.
   */
  @Public()
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() body: Record<string, unknown>) {
    const next = text(body.newPassword, 'New password', 200);
    if (next.length < 8) throw new BadRequestException('The new password needs at least 8 characters');
    const reset = await this.findReset(body.token);
    await this.db.run(
      `UPDATE users SET password_hash = ?, must_change_password = 0, totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL,
              recovery_codes = NULL WHERE id = ?`,
      [await hashPassword(next), reset.userId],
    );
    await this.db.run('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [reset.id]);
    await this.db.run('DELETE FROM sessions WHERE user_id = ?', [reset.userId]);
    return { ok: true };
  }
}
