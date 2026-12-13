import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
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
import { defaultPassword, hashPassword } from './auth/password.js';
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

  /**
   * Everyone in the team, the signed-in user included. People who were removed are listed too,
   * marked `removed`, so their old tasks and messages can still show a name.
   */
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const members = await this.db.query<{ id: number }>(
      `SELECT u.id, u.name, u.email, u.job_title AS jobTitle, tm.role,
              u.last_seen_at AS lastSeenAt, u.last_seen_at IS NULL AS invited, -- has never signed in
              u.avatar_file_id AS avatarFileId, tm.removed_at IS NOT NULL AS removed
         FROM team_members tm JOIN users u ON u.id = tm.user_id
        WHERE tm.team_id = ?
        ORDER BY tm.joined_at, u.id`,
      [user.teamId],
    );
    // Online means the member has a live socket connection right now.
    return members.map((m) => ({ ...m, online: this.realtime.isOnline(m.id) }));
  }

  /**
   * Adds someone to the team. A new person can sign in at once with the email given here and a
   * default password (first name plus the year, see defaultPassword), which is returned so the
   * manager can pass it on; they must choose their own at first sign-in. Someone who already has
   * an account, for example in another team, is simply added and keeps their own sign-in.
   */
  @Post('invite')
  async invite(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    const name = text(body.name, 'Name', 120);
    const email = text(body.email, 'Email', 190).toLowerCase();
    const jobTitle = text(body.jobTitle, 'Job title', 120, false);
    const role = body.role === undefined ? 'member' : oneOf(body.role, 'Role', ROLES);
    requireMayGrant(user, role);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("That email does not look right");

    const [existing] = await this.db.query<{ id: number; name: string; hasPassword: number }>(
      'SELECT id, name, password_hash IS NOT NULL AS hasPassword FROM users WHERE email = ?',
      [email],
    );
    if (existing) {
      if (await this.team.activeMember(user.teamId, existing.id)) throw new ConflictException('That person is already in this team');
      // Also brings back someone who was removed earlier.
      await this.db.run(
        `INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE role = VALUES(role), removed_at = NULL, joined_at = NOW()`,
        [user.teamId, existing.id, role],
      );
      await this.team.logActivity(user.teamId, user.id, `added ${existing.name} to the team`);
      await this.team.notify(existing.id, 'tasks', `${user.name} added you to ${user.teamName}`, '/');
      // Someone invited before default passwords existed, who never set one, gets one now.
      if (!existing.hasPassword) {
        const starting = defaultPassword(existing.name);
        await this.db.run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', [
          await hashPassword(starting),
          existing.id,
        ]);
        return { id: existing.id, defaultPassword: starting };
      }
      return { id: existing.id, existing: true };
    }

    const starting = defaultPassword(name);
    const created = await this.db.run(
      // chat_read_floor: messages sent before they joined do not count as unread for them.
      `INSERT INTO users (name, email, job_title, password_hash, must_change_password, chat_read_floor)
       SELECT ?, ?, ?, ?, 1, COALESCE(MAX(id), 0) FROM messages`,
      [name, email, jobTitle, await hashPassword(starting)],
    );
    await this.db.run('INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)', [
      user.teamId,
      created.insertId,
      role,
    ]);
    await this.team.logActivity(user.teamId, user.id, `invited ${name} to the team`);
    return { id: created.insertId, defaultPassword: starting };
  }

  /**
   * Removes someone from the team, or cancels an invite. They lose access to this team at once.
   * Their tasks and messages stay; open tasks should be reassigned from the board.
   */
  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id') idParam: string) {
    const id = int(idParam, 'Member id');
    if (id === user.id) throw new ForbiddenException('You cannot remove yourself');
    const member = await this.team.activeMember(user.teamId, id);
    if (!member) throw new NotFoundException('That member is not in your team');
    requireMayGrant(user, member.role); // only an admin can remove an admin
    await this.db.run('UPDATE team_members SET removed_at = NOW() WHERE team_id = ? AND user_id = ?', [user.teamId, id]);
    const [{ open }] = await this.db.query<{ open: number }>(
      `SELECT COUNT(*) AS open FROM tasks t JOIN team_stages s ON s.id = t.stage_id
        WHERE t.team_id = ? AND t.assignee_id = ? AND s.kind <> 'done'`,
      [user.teamId, id],
    );
    await this.team.logActivity(user.teamId, user.id, `removed ${member.name} from the team`);
    this.realtime.toUser(id, 'changed'); // their open pages reload and find they are out
    return { name: member.name, openTasks: open };
  }

  /** Changes someone's role in the team. Nobody can change their own, so a team never loses its last admin. */
  @Patch(':id/role')
  async setRole(@CurrentUser() user: AuthUser, @Param('id') idParam: string, @Body() body: Record<string, unknown>) {
    const id = int(idParam, 'Member id');
    const role = oneOf(body.role, 'Role', ROLES);
    if (id === user.id) throw new ForbiddenException('You cannot change your own role');
    const member = await this.team.activeMember(user.teamId, id);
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
    const member = await this.team.activeMember(user.teamId, id);
    if (!member) throw new NotFoundException('That member is not in your team');
    const token = randomBytes(32).toString('hex');
    await this.db.run(
      'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 24 HOUR)',
      [id, hashToken(token)],
    );
    return { name: member.name, path: `/reset-password?token=${token}` };
  }
}
