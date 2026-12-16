import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { canManage, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';

export const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR ?? 'uploads');
export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB ?? 50) * 1024 * 1024;
mkdirSync(UPLOAD_DIR, { recursive: true });

export type FileRow = {
  id: number;
  teamId: number;
  uploaderId: number;
  storedName: string;
  name: string;
  mime: string;
  size: number;
};

const COLUMNS = `id, team_id AS teamId, uploader_id AS uploaderId, stored_name AS storedName,
  original_name AS name, mime_type AS mime, size_bytes AS size`;

@Injectable()
export class FilesService {
  constructor(private readonly db: Db) {}

  pathOf(file: FileRow) {
    return join(UPLOAD_DIR, file.storedName);
  }

  /**
   * A file the user may see: someone's profile photo, their own upload, or a file in the team
   * they are looking at that is reachable through something they can see there (a team chat
   * message, a 1:1 message they are part of, or a task: any for a manager or admin, their own for a member).
   */
  async find(id: number, user: AuthUser): Promise<FileRow> {
    const [file] = await this.db.query<FileRow>(
      `SELECT ${COLUMNS} FROM files f
        WHERE f.id = ? AND (
              EXISTS (SELECT 1 FROM users u WHERE u.avatar_file_id = f.id)
           OR f.uploader_id = ?
           OR f.team_id = ? AND (
              EXISTS (SELECT 1 FROM messages m WHERE m.file_id = f.id
                       AND (m.recipient_id IS NULL OR m.recipient_id = ? OR m.sender_id = ?))
           OR EXISTS (SELECT 1 FROM task_files tf JOIN tasks t ON t.id = tf.task_id
                       WHERE tf.file_id = f.id AND (? OR t.assignee_id = ?))))`,
      [id, user.id, user.teamId, user.id, user.id, canManage(user), user.id],
    );
    if (!file) throw new NotFoundException('File not found');
    return file;
  }

  /** A file the user may attach to a message, task or profile: they must have uploaded it themselves. */
  async findOwn(id: number, user: AuthUser): Promise<FileRow> {
    const file = await this.find(id, user);
    if (file.uploaderId !== user.id) throw new BadRequestException('You can only attach files you uploaded');
    return file;
  }

  /**
   * Removes every file of a team, rows and disk, before the team itself is deleted. A profile
   * photo uploaded there is kept by moving it to another team its owner is in, when there is one.
   */
  async removeTeamFiles(teamId: number) {
    await this.db.run(
      `UPDATE files f JOIN users u ON u.avatar_file_id = f.id
          SET f.team_id = (SELECT tm.team_id FROM team_members tm
                            WHERE tm.user_id = u.id AND tm.removed_at IS NULL AND tm.team_id <> ?
                            ORDER BY tm.joined_at LIMIT 1)
        WHERE f.team_id = ?
          AND EXISTS (SELECT 1 FROM team_members tm
                       WHERE tm.user_id = u.id AND tm.removed_at IS NULL AND tm.team_id <> ?)`,
      [teamId, teamId, teamId],
    );
    const files = await this.db.query<FileRow>(`SELECT ${COLUMNS} FROM files WHERE team_id = ?`, [teamId]);
    await this.db.run('DELETE FROM files WHERE team_id = ?', [teamId]);
    await Promise.all(files.map((file) => unlink(this.pathOf(file)).catch(() => {})));
  }

  /** Removes the files attached to every task of a team, rows and disk, before those tasks are deleted. */
  async removeAllTaskFiles(teamId: number) {
    const files = await this.db.query<FileRow>(
      `SELECT ${COLUMNS} FROM files WHERE id IN
         (SELECT tf.file_id FROM task_files tf JOIN tasks t ON t.id = tf.task_id WHERE t.team_id = ?)`,
      [teamId],
    );
    if (!files.length) return;
    await this.db.run('DELETE FROM files WHERE id IN (?)', [files.map((f) => f.id)]);
    await Promise.all(files.map((file) => unlink(this.pathOf(file)).catch(() => {})));
  }

  /** Removes the files attached to a task, rows and disk, before the task itself is deleted. */
  async removeTaskFiles(taskId: number) {
    const files = await this.db.query<FileRow>(
      `SELECT ${COLUMNS} FROM files WHERE id IN (SELECT file_id FROM task_files WHERE task_id = ?)`,
      [taskId],
    );
    if (!files.length) return;
    await this.db.run('DELETE FROM files WHERE id IN (?)', [files.map((f) => f.id)]);
    await Promise.all(files.map((file) => unlink(this.pathOf(file)).catch(() => {})));
  }

  async remove(file: FileRow) {
    await this.db.run('DELETE FROM files WHERE id = ?', [file.id]);
    await unlink(this.pathOf(file)).catch(() => {}); // already gone is fine
  }
}
