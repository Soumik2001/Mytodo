import { BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { CurrentUser, requireManager, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { TeamService } from './team.service.js';
import { DEFAULT_CLIENT } from './stages.js';
import { int, text } from './validate.js';

/**
 * The team's list of clients, which tasks are filed under. A task stores the client's name as
 * text, so deleting a client takes it off the list for new tasks and leaves existing tasks as they are.
 */
@Controller('clients')
export class ClientsController {
  constructor(
    private readonly db: Db,
    private readonly team: TeamService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.db.query('SELECT id, name FROM clients WHERE team_id = ? ORDER BY name', [user.teamId]);
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    const name = text(body.name, 'Client name', 120);
    // The table's unique key is on (team, name) and MySQL compares names without regard to capitals.
    const [existing] = await this.db.query('SELECT id FROM clients WHERE team_id = ? AND name = ?', [user.teamId, name]);
    if (existing) throw new ConflictException(`“${name}” is already on the client list`);
    const created = await this.db.run('INSERT INTO clients (team_id, name) VALUES (?, ?)', [user.teamId, name]);
    await this.team.logActivity(user.teamId, user.id, `added the client “${name}”`);
    this.realtime.toTeam(user.teamId, 'changed');
    return { id: created.insertId, name };
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    requireManager(user);
    const [client] = await this.db.query<{ id: number; name: string }>(
      'SELECT id, name FROM clients WHERE id = ? AND team_id = ?',
      [int(id, 'Client'), user.teamId],
    );
    if (!client) throw new NotFoundException('That client is not on this team’s list');
    if (client.name === DEFAULT_CLIENT) throw new BadRequestException(`“${DEFAULT_CLIENT}” is the default client and stays on the list`);
    await this.db.run('DELETE FROM clients WHERE id = ?', [client.id]);
    await this.team.logActivity(user.teamId, user.id, `removed the client “${client.name}”`);
    this.realtime.toTeam(user.teamId, 'changed');
    return { ok: true };
  }
}
