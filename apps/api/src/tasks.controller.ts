import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { canManage, CurrentUser, requireManager, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { FilesService } from './files.service.js';
import { TeamService } from './team.service.js';
import { int, oneOf, text } from './validate.js';

const STATUS_LABELS = {
  assigned: 'Work Assigned',
  progress: 'In Progress',
  review: 'In Review',
  revision: 'Revision',
  completed: 'Completed',
  submitted: 'Submitted to Client',
  hold: 'On Hold',
} as const;
type Status = keyof typeof STATUS_LABELS;
const STATUSES = Object.keys(STATUS_LABELS) as Status[];
const PRIORITIES = ['urgent', 'high', 'medium', 'low'] as const;

// What a member may do with their own task. A manager may make any move.
const MEMBER_MOVES: Partial<Record<Status, Status[]>> = {
  assigned: ['progress'],
  progress: ['review'],
  revision: ['progress'],
};

const TASK_COLUMNS = `id, title, client, status, priority, assignee_id AS assignee,
  due_date AS dueDate, submitted_at AS submittedAt`;

@Controller('tasks')
export class TasksController {
  constructor(
    private readonly db: Db,
    private readonly team: TeamService,
    private readonly files: FilesService,
  ) {}

  /** Managers and admins get the whole team's tasks. A member gets only the tasks assigned to them. */
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const own = canManage(user) ? '' : ' AND assignee_id = ?';
    const params = canManage(user) ? [user.teamId] : [user.teamId, user.id];
    const [tasks, files] = await Promise.all([
      this.db.query<{ id: number }>(`SELECT ${TASK_COLUMNS} FROM tasks WHERE team_id = ?${own} ORDER BY id`, params),
      this.db.query<{ taskId: number }>(
        `SELECT tf.task_id AS taskId, f.id, f.original_name AS name, f.mime_type AS mime, f.size_bytes AS size
           FROM task_files tf JOIN files f ON f.id = tf.file_id
          WHERE f.team_id = ? ORDER BY f.id`,
        [user.teamId],
      ),
    ]);
    return tasks.map((t) => ({
      ...t,
      files: files.filter((f) => f.taskId === t.id).map(({ taskId: _, ...file }) => file),
    }));
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    requireManager(user);
    const title = text(body.title, 'Title', 200);
    const client = text(body.client, 'Client', 120, false);
    const priority = oneOf(body.priority, 'Priority', PRIORITIES);
    const assignee = int(body.assignee, 'Assignee');
    const dueDate = text(body.dueDate, 'Due date', 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(dueDate))) {
      throw new BadRequestException("Due date must look like 2026-12-31");
    }

    // Attachments are files the manager uploaded through POST /files just before creating the task.
    const fileIds = Array.isArray(body.fileIds) ? body.fileIds.slice(0, 10) : [];
    const attachments = await Promise.all(fileIds.map((id) => this.files.findOwn(int(id, 'File'), user)));

    const [member] = await this.db.query<{ name: string }>(
      `SELECT u.name FROM team_members tm JOIN users u ON u.id = tm.user_id
        WHERE tm.team_id = ? AND tm.user_id = ?`,
      [user.teamId, assignee],
    );
    if (!member) throw new NotFoundException('That member is not in your team');

    const result = await this.db.run(
      `INSERT INTO tasks (team_id, title, client, priority, assignee_id, created_by, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [user.teamId, title, client, priority, assignee, user.id, dueDate],
    );
    await this.db.run(
      "INSERT INTO task_status_history (task_id, to_status, changed_by) VALUES (?, 'assigned', ?)",
      [result.insertId, user.id],
    );
    if (attachments.length) {
      await this.db.run('INSERT INTO task_files (task_id, file_id) VALUES ?', [
        attachments.map((f) => [result.insertId, f.id]),
      ]);
    }
    await this.team.logActivity(user.teamId, user.id, `assigned “${title}” to ${member.name}`, result.insertId);
    if (assignee !== user.id) await this.team.notify(assignee, 'tasks', `${user.name} assigned you “${title}”`, '/tasks');
    return { id: result.insertId };
  }

  @Patch(':id')
  async move(@CurrentUser() user: AuthUser, @Param('id') idParam: string, @Body() body: Record<string, unknown>) {
    const id = int(idParam, 'Task id');
    const status = oneOf(body.status, 'Status', STATUSES);

    const [task] = await this.db.query<{ title: string; status: Status; assignee_id: number }>(
      'SELECT title, status, assignee_id FROM tasks WHERE id = ? AND team_id = ?',
      [id, user.teamId],
    );
    // A member cannot see other people's tasks, so to them such a task does not exist.
    if (!task || (!canManage(user) && task.assignee_id !== user.id)) throw new NotFoundException('Task not found');
    if (task.status === status) return { ok: true };

    if (!canManage(user) && !MEMBER_MOVES[task.status]?.includes(status)) {
      throw new ForbiddenException('Only a manager can make this move');
    }

    await this.db.run(
      `UPDATE tasks SET status = ?, submitted_at = ${status === 'review' ? 'NOW()' : 'NULL'} WHERE id = ?`,
      [status, id],
    );
    await this.db.run(
      'INSERT INTO task_status_history (task_id, from_status, to_status, changed_by) VALUES (?, ?, ?, ?)',
      [id, task.status, status, user.id],
    );
    await this.team.logActivity(user.teamId, user.id, `moved “${task.title}” to ${STATUS_LABELS[status]}`, id);

    if (status === 'review') {
      await this.team.notifyManagers(user.teamId, user.id, `${user.name} submitted “${task.title}” for review`, '/');
    } else if (task.assignee_id !== user.id) {
      await this.team.notify(task.assignee_id, 'tasks', `“${task.title}” was moved to ${STATUS_LABELS[status]}`, '/tasks');
    }
    return { ok: true };
  }
}
