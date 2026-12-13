import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser, hashToken, readSessionCookie, requireManager, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { STAGE_COLORS, STAGE_KINDS } from './stages.js';
import { TeamService } from './team.service.js';
import { int, oneOf, text } from './validate.js';

@Controller('team')
export class TeamController {
  constructor(
    private readonly db: Db,
    private readonly team: TeamService,
  ) {}

  private setSessionTeam(req: Request, teamId: number) {
    const token = readSessionCookie(req.headers.cookie);
    return this.db.run('UPDATE sessions SET team_id = ? WHERE token_hash = ?', [teamId, token ? hashToken(token) : '']);
  }

  /** Every team the signed-in user is in, with their role there. */
  @Get('mine')
  mine(@CurrentUser() user: AuthUser) {
    return this.db.query(
      `SELECT t.id, t.name, tm.role FROM team_members tm JOIN teams t ON t.id = tm.team_id
        WHERE tm.user_id = ? AND tm.removed_at IS NULL ORDER BY tm.joined_at, t.id`,
      [user.id],
    );
  }

  /** Makes this browser look at another of the user's teams. The web app reloads afterwards. */
  @Post('switch')
  @HttpCode(200)
  async switch(@CurrentUser() user: AuthUser, @Req() req: Request, @Body() body: Record<string, unknown>) {
    const teamId = int(body.teamId, 'Team');
    if (!(await this.team.activeMember(teamId, user.id))) throw new ForbiddenException('You are not in that team');
    await this.setSessionTeam(req, teamId);
    return { ok: true };
  }

  /** Creates a new team with the default stages. Whoever creates it is its admin and is switched to it. */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Req() req: Request, @Body() body: Record<string, unknown>) {
    requireManager(user); // members cannot start teams
    const name = text(body.name, 'Team name', 120);
    const created = await this.db.run('INSERT INTO teams (name, created_by) VALUES (?, ?)', [name, user.id]);
    await this.db.run("INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, 'admin')", [created.insertId, user.id]);
    await this.team.createDefaultStages(created.insertId);
    await this.setSessionTeam(req, created.insertId);
    return { id: created.insertId, name };
  }

  /** Renames the team. Managers and admins only. */
  @Patch()
  async rename(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    const name = text(body.name, 'Team name', 120);
    await this.db.run('UPDATE teams SET name = ? WHERE id = ?', [name, user.teamId]);
    await this.team.logActivity(user.teamId, user.id, `renamed the team to “${name}”`);
    return { name };
  }

  @Get('stages')
  stages(@CurrentUser() user: AuthUser) {
    return this.team.stages(user.teamId);
  }

  /**
   * Replaces the team's board columns. Body: { stages: [{ id?, name, color, kind }] } in board
   * order. A stage with an id is kept (and may be renamed, recoloured or moved); one without is
   * new; an existing stage left out is deleted, which is refused while tasks are still in it.
   */
  @Put('stages')
  async saveStages(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    if (!Array.isArray(body.stages) || body.stages.length === 0) throw new BadRequestException('A board needs at least one stage');
    if (body.stages.length > 12) throw new BadRequestException('A board can have at most 12 stages');

    const current = await this.team.stages(user.teamId);
    const wanted = (body.stages as Record<string, unknown>[]).map((s) => ({
      id: s.id == null ? null : int(s.id, 'Stage'),
      name: text(s.name, 'Stage name', 60),
      color: oneOf(s.color, 'Colour', STAGE_COLORS),
      kind: oneOf(s.kind, 'Kind', STAGE_KINDS),
    }));
    for (const s of wanted) {
      if (s.id !== null && !current.some((c) => c.id === s.id)) throw new BadRequestException('One of the stages is not on this board');
    }
    const names = wanted.map((s) => s.name.toLowerCase());
    if (new Set(names).size !== names.length) throw new BadRequestException('Two stages cannot have the same name');
    // New tasks need somewhere to start, and finished work needs somewhere to end up.
    if (!wanted.some((s) => s.kind === 'todo')) throw new BadRequestException('Keep at least one "Not started" stage');
    if (!wanted.some((s) => s.kind === 'done')) throw new BadRequestException('Keep at least one "Finished" stage');

    const removed = current.filter((c) => !wanted.some((s) => s.id === c.id));
    for (const stage of removed) {
      const [{ n }] = await this.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM tasks WHERE stage_id = ?', [stage.id]);
      if (n > 0) {
        throw new ConflictException(`“${stage.name}” still has ${n} ${n === 1 ? 'task' : 'tasks'}. Move them to another stage first.`);
      }
    }

    for (const [position, s] of wanted.entries()) {
      if (s.id === null) {
        await this.db.run('INSERT INTO team_stages (team_id, name, color, kind, position) VALUES (?, ?, ?, ?, ?)', [
          user.teamId, s.name, s.color, s.kind, position,
        ]);
      } else {
        await this.db.run('UPDATE team_stages SET name = ?, color = ?, kind = ?, position = ? WHERE id = ?', [
          s.name, s.color, s.kind, position, s.id,
        ]);
      }
    }
    if (removed.length) await this.db.run('DELETE FROM team_stages WHERE id IN (?)', [removed.map((s) => s.id)]);
    await this.team.logActivity(user.teamId, user.id, 'changed the board stages');
    return this.team.stages(user.teamId);
  }
}
