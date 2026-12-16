import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { canManage, CurrentUser, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { FilesService, MAX_UPLOAD_BYTES, UPLOAD_DIR } from './files.service.js';
import { int } from './validate.js';

// Only these types are shown inside the browser. Everything else, including HTML and SVG
// (which can carry scripts), is always sent as a download.
const INLINE = /^(image\/(png|jpeg|gif|webp|avif|bmp)|video\/|audio\/|application\/pdf$)/;

@Controller('files')
export class FilesController {
  constructor(
    private readonly db: Db,
    private readonly files: FilesService,
  ) {}

  // shortcut: a file that is uploaded but never attached stays on disk. Add a cleanup job if that grows.
  /** Stores one file under a random name and returns its id, to be attached to a message, task or profile. */
  @Post()
  @UseInterceptors(FileInterceptor('file', { dest: UPLOAD_DIR, limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose a file to upload');
    // Browsers send the name as UTF-8 but multer reads it as latin1. Convert it back, unless
    // the result is not valid UTF-8 (a client that really did send latin1).
    const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const name = (decoded.includes('\uFFFD') ? file.originalname : decoded).slice(0, 255);
    const mime = (file.mimetype || 'application/octet-stream').slice(0, 127);
    const result = await this.db.run(
      'INSERT INTO files (team_id, uploader_id, stored_name, original_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?, ?)',
      [user.teamId, user.id, file.filename, name, mime, file.size],
    );
    return { id: result.insertId, name, mime, size: file.size };
  }

  /**
   * Every file attached to a task the user can see in this team (all tasks for a manager or
   * admin, their own for a member), newest first, for the Attachments page.
   */
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.db.query(
      `SELECT f.id, f.original_name AS name, f.mime_type AS mime, f.size_bytes AS size, f.created_at AS createdAt,
              f.uploader_id AS uploaderId, t.id AS taskId, t.title AS taskTitle, t.client
         FROM task_files tf JOIN files f ON f.id = tf.file_id JOIN tasks t ON t.id = tf.task_id
        WHERE t.team_id = ? AND (? OR t.assignee_id = ?)
        ORDER BY f.created_at DESC, f.id DESC LIMIT 1000`,
      [user.teamId, canManage(user), user.id],
    );
  }

  @Get(':id')
  async download(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const file = await this.files.find(int(id, 'File id'), user);
    const inline = INLINE.test(file.mime);
    res.set({
      'Content-Type': inline ? file.mime : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=86400',
    });
    // sendFile answers Range requests, which is what lets a video seek.
    res.sendFile(this.files.pathOf(file));
  }
}
