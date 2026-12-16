import { Injectable } from '@nestjs/common';
import { Db } from './db.js';
import { normalizePrefs, type NotifyKind } from './notify-prefs.js';
import { PushService } from './push.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { DEFAULT_CLIENT, DEFAULT_STAGES, type Stage } from './stages.js';

/** Writes that several controllers share: the activity feed and notifications. Each one also tells connected browsers. */
@Injectable()
export class TeamService {
  constructor(
    private readonly db: Db,
    private readonly realtime: RealtimeGateway,
    private readonly push: PushService,
  ) {}

  /** Adds a line to the activity feed and tells the whole team that data changed. */
  async logActivity(teamId: number, userId: number, text: string, taskId: number | null = null) {
    await this.db.run('INSERT INTO activity (team_id, user_id, text, task_id) VALUES (?, ?, ?, ?)', [
      teamId,
      userId,
      text,
      taskId,
    ]);
    this.realtime.toTeam(teamId, 'changed');
  }

  /**
   * Stores a notification and delivers it: over the live socket if the user has the app open,
   * otherwise as a push notification to their subscribed browsers.
   */
  async notify(userId: number, kind: NotifyKind, text: string, href: string) {
    if (!(await this.wants(userId, kind))) return;
    await this.db.run('INSERT INTO notifications (user_id, text, href) VALUES (?, ?, ?)', [userId, text, href]);
    if (this.realtime.isOnline(userId)) this.realtime.toUser(userId, 'notify', { text, href });
    else void this.push.sendToUser(userId, { title: 'Mytodo', body: text, url: href });
  }

  /** Has this user left notifications of this kind switched on? */
  async wants(userId: number, kind: NotifyKind) {
    const [row] = await this.db.query<{ notify_prefs: unknown }>('SELECT notify_prefs FROM users WHERE id = ?', [userId]);
    return normalizePrefs(row?.notify_prefs)[kind];
  }

  /** Tells the team's managers that a task is waiting for review. */
  async notifyManagers(teamId: number, exceptUserId: number, text: string, href: string) {
    const managers = await this.db.query<{ user_id: number }>(
      "SELECT user_id FROM team_members WHERE team_id = ? AND role IN ('manager', 'admin') AND removed_at IS NULL AND user_id <> ?",
      [teamId, exceptUserId],
    );
    await Promise.all(managers.map((m) => this.notify(m.user_id, 'review', text, href)));
  }

  /** The team's board columns, in order. */
  stages(teamId: number) {
    return this.db.query<Stage>('SELECT id, name, color, kind, position FROM team_stages WHERE team_id = ? ORDER BY position, id', [
      teamId,
    ]);
  }

  /** A new team's client list starts with the default client. */
  async createDefaultClient(teamId: number) {
    await this.db.run('INSERT IGNORE INTO clients (team_id, name) VALUES (?, ?)', [teamId, DEFAULT_CLIENT]);
  }

  async createDefaultStages(teamId: number) {
    await this.db.run('INSERT INTO team_stages (team_id, name, color, kind, position) VALUES ?', [
      DEFAULT_STAGES.map(([name, color, kind], position) => [teamId, name, color, kind, position]),
    ]);
  }

  /** Is this person currently in the team (not removed)? Returns their name, or undefined. */
  async activeMember(teamId: number, userId: number) {
    const [member] = await this.db.query<{ name: string; role: 'admin' | 'manager' | 'member' }>(
      `SELECT u.name, tm.role FROM team_members tm JOIN users u ON u.id = tm.user_id
        WHERE tm.team_id = ? AND tm.user_id = ? AND tm.removed_at IS NULL`,
      [teamId, userId],
    );
    return member;
  }
}
