import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { canManage, CurrentUser, requireManager, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { FilesService } from './files.service.js';
import { DEFAULT_CLIENT, memberMayMove, type StageKind } from './stages.js';
import { TeamService } from './team.service.js';
import { int, oneOf, text } from './validate.js';

const PRIORITIES = ['urgent', 'high', 'medium', 'low'] as const;

const TASK_COLUMNS = `t.id, t.title, COALESCE(t.description, '') AS description, t.client, t.stage_id AS stageId,
  t.priority, t.assignee_id AS assignee, t.due_date AS dueDate, TIME_FORMAT(t.due_time, '%H:%i') AS dueTime, t.links, t.submitted_at AS submittedAt, t.archived_at AS archivedAt`;

type TaskRow = {
  id: number;
  title: string;
  stageId: number;
  stageName: string;
  stageKind: StageKind;
  assigneeId: number;
  createdBy: number;
};

function dueDate(value: unknown) {
  const date = text(value, 'Due date', 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new BadRequestException('Due date must look like 2026-12-31');
  }
  return date;
}

/** The time of day a task is due, "17:30", or null when only the day matters. */
function dueTime(value: unknown) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new BadRequestException('Due time must look like 17:30');
  }
  return value;
}

/** Up to 10 web links (Google Docs, Sheets and so on). Only http and https addresses are kept. */
function links(value: unknown) {
  if (value == null) return null;
  if (!Array.isArray(value) || value.length > 10) throw new BadRequestException('A task can have up to 10 links');
  const clean = value.map((link) => {
    const url = text(link, 'Link', 2000);
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new BadRequestException('Each link must be a full web address, starting with https://');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('Each link must be a full web address, starting with https://');
    }
    return url;
  });
  return clean.length ? JSON.stringify([...new Set(clean)]) : null;
}

@Controller('tasks')
export class TasksController {
  constructor(
    private readonly db: Db,
    private readonly team: TeamService,
    private readonly files: FilesService,
  ) {}

  /**
   * A task the user may see and act on: any task in the team for a manager or admin, only their
   * own for a member. To a member, someone else's task does not exist.
   */
  private async find(idParam: string, user: AuthUser): Promise<TaskRow> {
    const [task] = await this.db.query<TaskRow>(
      `SELECT t.id, t.title, t.stage_id AS stageId, s.name AS stageName, s.kind AS stageKind,
              t.assignee_id AS assigneeId, t.created_by AS createdBy
         FROM tasks t JOIN team_stages s ON s.id = t.stage_id
        WHERE t.id = ? AND t.team_id = ?`,
      [int(idParam, 'Task id'), user.teamId],
    );
    if (!task || (!canManage(user) && task.assigneeId !== user.id)) throw new NotFoundException('Task not found');
    return task;
  }

  /** Tells the other people involved in a task (its assignee and whoever created it), except the one acting. */
  private async notifyOthers(task: TaskRow, user: AuthUser, message: string) {
    const others = new Set([task.assigneeId, task.createdBy]);
    others.delete(user.id);
    for (const id of others) {
      if (await this.team.activeMember(user.teamId, id)) await this.team.notify(id, 'tasks', message, `/tasks?task=${task.id}`);
    }
  }

  // shortcut: every task comes with its files and comments in one response, which keeps the board
  // live with a single reload. Load comments per task instead if a team's history grows large.
  /** Managers and admins get the whole team's tasks. A member gets only the tasks assigned to them. */
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const own = canManage(user) ? '' : ' AND t.assignee_id = ?';
    const params = canManage(user) ? [user.teamId] : [user.teamId, user.id];
    const [tasks, files, comments] = await Promise.all([
      this.db.query<{ id: number }>(`SELECT ${TASK_COLUMNS} FROM tasks t WHERE t.team_id = ?${own} ORDER BY t.id`, params),
      this.db.query<{ taskId: number }>(
        `SELECT tf.task_id AS taskId, f.id, f.original_name AS name, f.mime_type AS mime, f.size_bytes AS size,
                f.uploader_id AS uploaderId
           FROM task_files tf JOIN files f ON f.id = tf.file_id JOIN tasks t ON t.id = tf.task_id
          WHERE t.team_id = ?${own} ORDER BY f.id`,
        params,
      ),
      this.db.query<{ taskId: number }>(
        `SELECT c.task_id AS taskId, c.id, c.user_id AS userId, c.body, c.created_at AS createdAt
           FROM task_comments c JOIN tasks t ON t.id = c.task_id
          WHERE t.team_id = ?${own} ORDER BY c.id`,
        params,
      ),
    ]);
    const of = <T extends { taskId: number }>(rows: T[], id: number) =>
      rows.filter((r) => r.taskId === id).map(({ taskId: _, ...rest }) => rest);
    return tasks.map((t) => ({ ...t, files: of(files, t.id), comments: of(comments, t.id) }));
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    const title = text(body.title, 'Title', 200);
    const description = text(body.description, 'Description', 10_000, false);
    const client = text(body.client, 'Client', 120, false) || DEFAULT_CLIENT;
    const priority = oneOf(body.priority, 'Priority', PRIORITIES);
    const assignee = int(body.assignee, 'Assignee');
    const due = dueDate(body.dueDate);
    const time = dueTime(body.dueTime);
    const taskLinks = links(body.links);

    // Attachments are files the manager uploaded through POST /files just before creating the task.
    const fileIds = Array.isArray(body.fileIds) ? body.fileIds.slice(0, 10) : [];
    const attachments = await Promise.all(fileIds.map((id) => this.files.findOwn(int(id, 'File'), user)));

    const member = await this.team.activeMember(user.teamId, assignee);
    if (!member) throw new NotFoundException('That member is not in your team');
    // A new task starts in the team's first "not started" stage.
    const first = (await this.team.stages(user.teamId)).find((s) => s.kind === 'todo');
    if (!first) throw new BadRequestException('This team has no "not started" stage. Add one in the workflow settings.');

    const result = await this.db.run(
      `INSERT INTO tasks (team_id, title, description, client, priority, assignee_id, created_by, due_date, due_time, links, stage_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [user.teamId, title, description || null, client, priority, assignee, user.id, due, time, taskLinks, first.id],
    );
    await this.db.run('INSERT INTO task_status_history (task_id, to_status, changed_by) VALUES (?, ?, ?)', [
      result.insertId,
      first.name,
      user.id,
    ]);
    if (attachments.length) {
      await this.db.run('INSERT INTO task_files (task_id, file_id) VALUES ?', [
        attachments.map((f) => [result.insertId, f.id]),
      ]);
    }
    await this.team.logActivity(user.teamId, user.id, `assigned “${title}” to ${member.name}`, result.insertId);
    if (assignee !== user.id) await this.team.notify(assignee, 'tasks', `${user.name} assigned you “${title}”`, `/tasks?task=${result.insertId}`);
    return { id: result.insertId };
  }

  /**
   * Changes a task. `stageId` moves it on the board, which a member may do with their own task
   * within the limits of memberMayMove. Every other field is for managers and admins only.
   */
  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @Param('id') idParam: string, @Body() body: Record<string, unknown>) {
    const task = await this.find(idParam, user);
    const editing = ['title', 'description', 'client', 'priority', 'assignee', 'dueDate', 'dueTime', 'links'].filter((k) => k in body);

    if (editing.length) {
      requireManager(user);
      const set: string[] = [];
      const values: unknown[] = [];
      if ('title' in body) (set.push('title = ?'), values.push(text(body.title, 'Title', 200)));
      if ('description' in body) (set.push('description = ?'), values.push(text(body.description, 'Description', 10_000, false) || null));
      if ('client' in body) (set.push('client = ?'), values.push(text(body.client, 'Client', 120, false) || DEFAULT_CLIENT));
      if ('priority' in body) (set.push('priority = ?'), values.push(oneOf(body.priority, 'Priority', PRIORITIES)));
      if ('dueDate' in body) (set.push('due_date = ?'), values.push(dueDate(body.dueDate)));
      if ('dueTime' in body) (set.push('due_time = ?'), values.push(dueTime(body.dueTime)));
      if ('links' in body) (set.push('links = ?'), values.push(links(body.links)));
      let newAssignee: { id: number; name: string } | null = null;
      if ('assignee' in body) {
        const id = int(body.assignee, 'Assignee');
        const member = await this.team.activeMember(user.teamId, id);
        if (!member) throw new NotFoundException('That member is not in your team');
        set.push('assignee_id = ?');
        values.push(id);
        if (id !== task.assigneeId) newAssignee = { id, name: member.name };
      }
      await this.db.run(`UPDATE tasks SET ${set.join(', ')} WHERE id = ?`, [...values, task.id]);
      const title = 'title' in body ? String(values[0]) : task.title;
      if (newAssignee) {
        await this.team.logActivity(user.teamId, user.id, `reassigned “${title}” to ${newAssignee.name}`, task.id);
        if (newAssignee.id !== user.id) await this.team.notify(newAssignee.id, 'tasks', `${user.name} assigned you “${title}”`, `/tasks?task=${task.id}`);
      } else {
        await this.team.logActivity(user.teamId, user.id, `edited “${title}”`, task.id);
        await this.notifyOthers(task, user, `${user.name} edited “${title}”`);
      }
    }

    if ('stageId' in body) {
      const stageId = int(body.stageId, 'Stage');
      const stage = (await this.team.stages(user.teamId)).find((s) => s.id === stageId);
      if (!stage) throw new NotFoundException('That stage is not on this team\'s board');
      if (stage.id !== task.stageId) {
        if (!canManage(user) && !memberMayMove(task.stageKind, stage.kind)) {
          throw new ForbiddenException('Only a manager can make this move');
        }
        await this.db.run(
          // archived_at starts the countdown to deletion (see ArchiveService); moving out again stops it.
          `UPDATE tasks SET stage_id = ?, submitted_at = ${stage.kind === 'review' ? 'NOW()' : 'NULL'},
                  archived_at = ${stage.kind === 'archived' ? 'NOW()' : 'NULL'} WHERE id = ?`,
          [stage.id, task.id],
        );
        await this.db.run(
          'INSERT INTO task_status_history (task_id, from_status, to_status, changed_by) VALUES (?, ?, ?, ?)',
          [task.id, task.stageName, stage.name, user.id],
        );
        await this.team.logActivity(user.teamId, user.id, `moved “${task.title}” to ${stage.name}`, task.id);
        if (stage.kind === 'review') {
          await this.team.notifyManagers(user.teamId, user.id, `${user.name} submitted “${task.title}” for review`, `/tasks?task=${task.id}`);
        } else if (task.assigneeId !== user.id && (await this.team.activeMember(user.teamId, task.assigneeId))) {
          await this.team.notify(task.assigneeId, 'tasks', `“${task.title}” was moved to ${stage.name}`, `/tasks?task=${task.id}`);
        }
      }
    }
    return { ok: true };
  }

  /**
   * Deletes every task of the team being looked at, with comments, history and files.
   * Managers and admins only. The body must say { confirm: "delete all tasks" }, so it cannot
   * happen through a stray request.
   */
  @Delete()
  async removeAll(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    if (body?.confirm !== 'delete all tasks') throw new BadRequestException('Confirm that every task should be deleted');
    const [{ n }] = await this.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM tasks WHERE team_id = ?', [user.teamId]);
    await this.files.removeAllTaskFiles(user.teamId);
    await this.db.run('DELETE FROM tasks WHERE team_id = ?', [user.teamId]); // comments, history and file links go with them
    await this.team.logActivity(user.teamId, user.id, `deleted all ${n} tasks`);
    return { deleted: n };
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id') idParam: string) {
    requireManager(user);
    const task = await this.find(idParam, user);
    const attached = await this.db.query<{ file_id: number }>('SELECT file_id FROM task_files WHERE task_id = ?', [task.id]);
    await this.db.run('DELETE FROM tasks WHERE id = ?', [task.id]); // comments, history and file links go with it
    for (const { file_id } of attached) {
      const file = await this.files.find(file_id, user).catch(() => null);
      if (file) await this.files.remove(file);
    }
    await this.team.logActivity(user.teamId, user.id, `deleted “${task.title}”`);
    return { ok: true };
  }

  /** A manager or admin nudges the assigned member about a task: a notification that says when it is due. */
  @Post(':id/remind')
  @HttpCode(200)
  async remind(@CurrentUser() user: AuthUser, @Param('id') idParam: string) {
    requireManager(user);
    const task = await this.find(idParam, user);
    if (task.assigneeId === user.id) throw new BadRequestException('This task is assigned to you');
    if (!(await this.team.activeMember(user.teamId, task.assigneeId))) {
      throw new BadRequestException('The person this task is assigned to is no longer in the team');
    }
    const [{ days }] = await this.db.query<{ days: number }>(
      'SELECT DATEDIFF(due_date, CURDATE()) AS days FROM tasks WHERE id = ?',
      [task.id],
    );
    const when =
      days < 0
        ? `is ${-days} ${days === -1 ? 'day' : 'days'} overdue`
        : days === 0
          ? 'is due today'
          : days === 1
            ? 'is due tomorrow'
            : `is due in ${days} days`;
    await this.team.notify(task.assigneeId, 'tasks', `Reminder from ${user.name}: “${task.title}” ${when}`, `/tasks?task=${task.id}`);
    await this.team.logActivity(user.teamId, user.id, `sent a reminder about “${task.title}”`, task.id);
    return { ok: true };
  }

  @Post(':id/comments')
  async comment(@CurrentUser() user: AuthUser, @Param('id') idParam: string, @Body() body: Record<string, unknown>) {
    const task = await this.find(idParam, user);
    const comment = text(body.body, 'Comment', 5000);
    const result = await this.db.run('INSERT INTO task_comments (task_id, user_id, body) VALUES (?, ?, ?)', [
      task.id,
      user.id,
      comment,
    ]);
    await this.team.logActivity(user.teamId, user.id, `commented on “${task.title}”`, task.id);
    await this.notifyOthers(task, user, `${user.name} commented on “${task.title}”`);
    return { id: result.insertId };
  }

  /** Adds files (uploaded through POST /files) to a task. A member can do this on their own task, for example to hand in finished work. */
  @Post(':id/files')
  @HttpCode(200)
  async attach(@CurrentUser() user: AuthUser, @Param('id') idParam: string, @Body() body: Record<string, unknown>) {
    const task = await this.find(idParam, user);
    if (!Array.isArray(body.fileIds) || body.fileIds.length === 0) throw new BadRequestException('Choose at least one file');
    const [{ n }] = await this.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM task_files WHERE task_id = ?', [task.id]);
    if (n + body.fileIds.length > 30) throw new BadRequestException('A task can have at most 30 attachments');
    const attachments = await Promise.all(body.fileIds.map((id) => this.files.findOwn(int(id, 'File'), user)));
    await this.db.run('INSERT IGNORE INTO task_files (task_id, file_id) VALUES ?', [attachments.map((f) => [task.id, f.id])]);
    const what = attachments.length === 1 ? `“${attachments[0].name}”` : `${attachments.length} files`;
    await this.team.logActivity(user.teamId, user.id, `attached ${what} to “${task.title}”`, task.id);
    await this.notifyOthers(task, user, `${user.name} attached ${what} to “${task.title}”`);
    return { ok: true };
  }

  /** Removes an attachment. A manager or admin can remove any; a member only the ones they added. */
  @Delete(':id/files/:fileId')
  async detach(@CurrentUser() user: AuthUser, @Param('id') idParam: string, @Param('fileId') fileParam: string) {
    const task = await this.find(idParam, user);
    const file = await this.files.find(int(fileParam, 'File id'), user);
    const [linked] = await this.db.query('SELECT 1 FROM task_files WHERE task_id = ? AND file_id = ?', [task.id, file.id]);
    if (!linked) throw new NotFoundException('That file is not attached to this task');
    if (!canManage(user) && file.uploaderId !== user.id) {
      throw new ForbiddenException('You can only remove attachments you added');
    }
    await this.files.remove(file); // deleting the file row removes the link too
    await this.team.logActivity(user.teamId, user.id, `removed “${file.name}” from “${task.title}”`, task.id);
    return { ok: true };
  }
}
