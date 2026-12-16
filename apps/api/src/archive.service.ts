import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Db } from './db.js';
import { FilesService } from './files.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { ARCHIVE_DAYS } from './stages.js';

/**
 * Deletes tasks that have sat in an "archived" stage for ARCHIVE_DAYS, with their comments,
 * history and files. Runs when the API starts and then once an hour.
 */
// shortcut: a plain timer, which is enough for one API process. Use @nestjs/schedule with
// @nestjs/locks if the API ever runs as several instances.
@Injectable()
export class ArchiveService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ArchiveService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly db: Db,
    private readonly files: FilesService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit() {
    void this.purge();
    this.timer = setInterval(() => void this.purge(), 60 * 60 * 1000);
    this.timer.unref(); // never keeps the process alive by itself
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Returns how many tasks were deleted. */
  async purge() {
    try {
      // The stage must still be an archive: if a manager changed its type, the tasks are safe.
      const expired = await this.db.query<{ id: number; teamId: number }>(
        `SELECT t.id, t.team_id AS teamId FROM tasks t JOIN team_stages s ON s.id = t.stage_id
          WHERE s.kind = 'archived' AND t.archived_at IS NOT NULL AND t.archived_at < NOW() - INTERVAL ? DAY`,
        [ARCHIVE_DAYS],
      );
      for (const task of expired) {
        await this.files.removeTaskFiles(task.id);
        await this.db.run('DELETE FROM tasks WHERE id = ?', [task.id]); // comments, history and file links go with it
      }
      for (const teamId of new Set(expired.map((t) => t.teamId))) this.realtime.toTeam(teamId, 'changed');
      if (expired.length) this.logger.log(`Deleted ${expired.length} tasks archived more than ${ARCHIVE_DAYS} days ago`);
      return expired.length;
    } catch (error) {
      this.logger.error('Could not clear old archived tasks', error as Error);
      return 0;
    }
  }
}
