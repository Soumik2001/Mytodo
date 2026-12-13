import { Body, Controller, Patch } from '@nestjs/common';
import { CurrentUser, requireManager, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { TeamService } from './team.service.js';
import { text } from './validate.js';

@Controller('team')
export class TeamController {
  constructor(
    private readonly db: Db,
    private readonly team: TeamService,
  ) {}

  /** Renames the team. Managers and admins only. */
  @Patch()
  async rename(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    const name = text(body.name, 'Team name', 120);
    await this.db.run('UPDATE teams SET name = ? WHERE id = ?', [name, user.teamId]);
    await this.team.logActivity(user.teamId, user.id, `renamed the team to “${name}”`);
    return { name };
  }
}
