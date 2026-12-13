import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  ForbiddenException,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CurrentUser, hashToken, requireManager, ROLES, type AuthUser, type Role } from './auth/auth.guard.js';
import { Db } from './db.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { TeamService } from './team.service.js';
import { int, oneOf, text } from './validate.js';

/** A manager may hand out the manager and member roles. Only an admin may make or unmake an admin. */
function requireMayGrant(user: AuthUser, ...roles: Role[]) {
  requireManager(user);
  if (user.role !== 'admin' && roles.includes('admin')) {
    throw new ForbiddenException('Only an admin can give or take away the admin role');
  }
}

@Controller('members')
export class MembersController {
  constructor(
    private readonly db: Db,
    private readonly team: TeamService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Everyone in the team, the signed-in user included. */
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const members = await this.db.query<{ id: number }>(
      `SELECT u.id, u.name, u.email, u.job_title AS jobTitle, tm.role,
              u.last_seen_at AS lastSeenAt, u.password_hash IS NULL AS invited,
              u.avatar_file_id AS avatarFileId
         FROM team_members tm JOIN users u ON u.id = tm.user_id
        WHERE tm.team_id = ?
        ORDER BY tm.joined_at, u.id`,
      [user.teamId],
    );
    // Online means the member has a live socket connection right now.
    return members.map((m) => ({ ...m, online: this.realtime.isOnline(m.id) }));
  }

  // shortcut: an invited member is created without a password and cannot sign in yet.
  // Add the emailed invite link and set-password page with the email feature.
  @Post('invite')
  async invite(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    const name = text(body.name, 'Name', 120);
    const email = text(body.email, 'Email', 190).toLowerCase();
    const jobTitle = text(body.jobTitle, 'Job title', 120, false);
    const role = body.role === undefined ? 'member' : oneOf(body.role, 'Role', ROLES);
    requireMayGrant(user, role);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("That email does not look right");

    const [existing] = await this.db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) throw new ConflictException('Someone with that email already exists');

    const created = await this.db.run('INSERT INTO users (name, email, job_title) VALUES (?, ?, ?)', [
      name,
      email,
      jobTitle,
    ]);
    await this.db.run('INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)', [
      user.teamId,
      created.insertId,
      role,
    ]);
    await this.team.logActivity(user.teamId, user.id, `invited ${name} to the team`);
    return { id: created.insertId };
  }

  /** Changes someone's role in the team. Nobody can change their own, so a team never loses its last admin. */
  @Patch(':id/role')
  async setRole(@CurrentUser() user: AuthUser, @Param('id') idParam: string, @Body() body: Record<string, unknown>) {
    const id = int(idParam, 'Member id');
    const role = oneOf(body.role, 'Role', ROLES);
    if (id === user.id) throw new ForbiddenException('You cannot change your own role');
    const [member] = await this.db.query<{ name: string; role: Role }>(
      `SELECT u.name, tm.role FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ? AND tm.user_id = ?`,
      [user.teamId, id],
    );
    if (!member) throw new NotFoundException('That member is not in your team');
    requireMayGrant(user, role, member.role);
    if (member.role !== role) {
      await this.db.run('UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?', [role, user.teamId, id]);
      await this.team.logActivity(user.teamId, user.id, `made ${member.name} ${role === 'admin' ? 'an admin' : `a ${role}`}`);
    }
    return { ok: true };
  }

  /**
   * Makes a one-time link the member can use to set a new password: for a forgotten password,
   * or for an invited member's first sign-in. The manager passes the link on themselves,
   * since this app sends no email. Valid for 24 hours.
   */
  @Post(':id/reset-link')
  @HttpCode(200)
  async resetLink(@CurrentUser() user: AuthUser, @Param('id') idParam: string) {
    requireManager(user);
    const id = int(idParam, 'Member id');
    const [member] = await this.db.query<{ name: string }>(
      `SELECT u.name FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ? AND tm.user_id = ?`,
      [user.teamId, id],
    );
    if (!member) throw new NotFoundException('That member is not in your team');
    const token = randomBytes(32).toString('hex');
    await this.db.run(
      'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 24 HOUR)',
      [id, hashToken(token)],
    );
    return { name: member.name, path: `/reset-password?token=${token}` };
  }
}
