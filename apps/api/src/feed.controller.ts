import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { canManage, CurrentUser, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { FilesService } from './files.service.js';
import { findMentions } from './mentions.js';
import { PushService } from './push.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { TeamService } from './team.service.js';
import { int, text } from './validate.js';

/** Activity feed, notifications and chat messages. */
@Controller()
export class FeedController {
  constructor(
    private readonly db: Db,
    private readonly team: TeamService,
    private readonly realtime: RealtimeGateway,
    private readonly files: FilesService,
    private readonly push: PushService,
  ) {}

  /** The team's recent activity. A member sees only what they did and what happened to their own tasks. */
  @Get('activity')
  activity(@CurrentUser() user: AuthUser) {
    const own = canManage(user)
      ? ''
      : ' AND (a.user_id = ? OR a.task_id IN (SELECT id FROM tasks WHERE assignee_id = ?))';
    return this.db.query(
      `SELECT a.id, a.user_id AS userId, u.name, a.text, a.created_at AS createdAt
         FROM activity a JOIN users u ON u.id = a.user_id
        WHERE a.team_id = ?${own} ORDER BY a.created_at DESC, a.id DESC LIMIT 20`,
      canManage(user) ? [user.teamId] : [user.teamId, user.id, user.id],
    );
  }

  @Get('notifications')
  notifications(@CurrentUser() user: AuthUser) {
    return this.db.query(
      `SELECT id, text, href, read_at IS NOT NULL AS isRead, created_at AS createdAt
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 20`,
      [user.id],
    );
  }

  @Post('notifications/read')
  @HttpCode(200)
  async markRead(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown> = {}) {
    // With an id, only that notification (the one just opened); without, all of them.
    const one = body?.id == null ? null : int(body.id, 'Notification');
    await this.db.run(
      `UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL${one === null ? '' : ' AND id = ?'}`,
      one === null ? [user.id] : [user.id, one],
    );
    return { ok: true };
  }

  /** The team chat plus the signed-in user's own 1:1 messages. */
  @Get('messages')
  messages(@CurrentUser() user: AuthUser) {
    return this.db.query(
      `SELECT m.id, m.sender_id AS senderId, m.recipient_id AS recipientId, m.body,
              COALESCE(f.original_name, m.file_name) AS fileName,
              f.id AS fileId, f.mime_type AS fileMime, f.size_bytes AS fileSize,
              m.reply_to_id AS replyToId, m.mentions, m.created_at AS createdAt,
              m.edited_at IS NOT NULL AS edited, m.deleted_at IS NOT NULL AS deleted
         FROM messages m LEFT JOIN files f ON f.id = m.file_id
        WHERE m.team_id = ? AND (m.recipient_id IS NULL OR m.recipient_id = ? OR m.sender_id = ?)
        ORDER BY m.created_at, m.id`,
      [user.teamId, user.id, user.id],
    );
  }

  /** How far the signed-in user has read each conversation, for unread counts. */
  @Get('messages/reads')
  async reads(@CurrentUser() user: AuthUser) {
    const [rows, [me]] = await Promise.all([
      this.db.query<{ chat_key: string; last_message_id: number }>(
        'SELECT chat_key, last_message_id FROM chat_reads WHERE user_id = ? AND chat_key LIKE ?',
        [user.id, `t${user.teamId}:%`],
      ),
      this.db.query<{ chat_read_floor: number }>('SELECT chat_read_floor FROM users WHERE id = ?', [user.id]),
    ]);
    return {
      floor: me?.chat_read_floor ?? 0,
      // Stored as "t<team id>:team" or "t<team id>:<user id>"; the web app gets the part after the colon.
      reads: Object.fromEntries(rows.map((r) => [r.chat_key.split(':')[1], r.last_message_id])),
    };
  }

  /** Marks a conversation as read up to a message. `chat` is "team" or the other person's id. */
  @Post('messages/read')
  @HttpCode(200)
  async markChatRead(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const { teamId } = await this.teamOf(user, body);
    const chat = `t${teamId}:${body.chat === 'team' ? 'team' : int(body.chat, 'Chat')}`;
    const messageId = int(body.messageId, 'Message');
    await this.db.run(
      `INSERT INTO chat_reads (user_id, chat_key, last_message_id) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE last_message_id = GREATEST(last_message_id, VALUES(last_message_id))`,
      [user.id, chat, messageId],
    );
    // The user's other tabs and devices drop their unread badge too.
    this.realtime.toUser(user.id, 'changed');
    return { ok: true };
  }

  /**
   * The team a chat request is about. Normally the one the browser is looking at; a reply sent
   * from a system notification names the team itself (`teamId`), because the notification may be
   * about another of the user's teams.
   */
  private async teamOf(user: AuthUser, body: Record<string, unknown>) {
    if (body.teamId == null || Number(body.teamId) === user.teamId) return { teamId: user.teamId, teamName: user.teamName };
    const teamId = int(body.teamId, 'Team');
    if (!(await this.team.activeMember(teamId, user.id))) throw new NotFoundException('You are not in that team');
    const [team] = await this.db.query<{ name: string }>('SELECT name FROM teams WHERE id = ?', [teamId]);
    return { teamId, teamName: team.name };
  }

  /** One of the signed-in user's own messages in the team they are looking at; 404 for anything else. */
  private async ownMessage(id: string, user: AuthUser) {
    const [message] = await this.db.query<{ id: number; recipient_id: number | null; file_id: number | null }>(
      'SELECT id, recipient_id, file_id FROM messages WHERE id = ? AND team_id = ? AND sender_id = ? AND deleted_at IS NULL',
      [int(id, 'Message'), user.teamId, user.id],
    );
    if (!message) throw new NotFoundException('That message is not yours to change');
    return message;
  }

  /** Everyone who can see a message reloads the conversation. */
  private announce(user: AuthUser, recipient: number | null) {
    if (recipient === null) this.realtime.toTeam(user.teamId, 'changed');
    else {
      this.realtime.toUser(recipient, 'changed');
      this.realtime.toUser(user.id, 'changed');
    }
  }

  /** Changes the text of your own message. It is then shown as edited. */
  @Patch('messages/:id')
  async edit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    const message = await this.ownMessage(id, user);
    // A message with a file may have its caption removed; one without must keep some text.
    const newText = text(body.text, 'Message', 5000, message.file_id === null);
    let mentions: number[] = [];
    if (message.recipient_id === null && newText.includes('@')) {
      const members = await this.db.query<{ id: number; name: string }>(
        `SELECT u.id, u.name FROM team_members tm JOIN users u ON u.id = tm.user_id
          WHERE tm.team_id = ? AND tm.removed_at IS NULL AND u.id <> ?`,
        [user.teamId, user.id],
      );
      mentions = findMentions(newText, members);
    }
    await this.db.run('UPDATE messages SET body = ?, mentions = ?, edited_at = NOW() WHERE id = ?', [
      newText,
      mentions.length ? JSON.stringify(mentions) : null,
      message.id,
    ]);
    this.announce(user, message.recipient_id);
    return { ok: true };
  }

  /**
   * Deletes your own message for everyone. The row stays, emptied, so the conversation shows
   * "This message was deleted" and replies to it still make sense; its file is removed from disk.
   */
  @Delete('messages/:id')
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const message = await this.ownMessage(id, user);
    const file = message.file_id === null ? null : await this.files.find(message.file_id, user).catch(() => null);
    await this.db.run(
      "UPDATE messages SET body = '', file_name = NULL, file_id = NULL, mentions = NULL, deleted_at = NOW() WHERE id = ?",
      [message.id],
    );
    if (file) await this.files.remove(file);
    this.announce(user, message.recipient_id);
    return { ok: true };
  }

  /** `fileId` is a file uploaded through POST /files; a message needs text, a file, or both. */
  @Post('messages')
  async send(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const { teamId, teamName } = await this.teamOf(user, body);
    const file = body.fileId == null ? null : await this.files.findOwn(int(body.fileId, 'File'), user);
    const fileName = file?.name ?? null;
    const message = text(body.text, 'Message', 5000, !file);
    const recipient = body.to === 'team' ? null : int(body.to, 'Recipient');

    if (recipient !== null) {
      const member = await this.team.activeMember(teamId, recipient);
      if (!member) throw new NotFoundException('That member is not in your team');
    }

    // A reply quotes an earlier message, which must be in this same conversation.
    let replyTo: number | null = null;
    if (body.replyTo != null) {
      replyTo = int(body.replyTo, 'Reply');
      const [quoted] = await this.db.query<{ sender_id: number; recipient_id: number | null }>(
        'SELECT sender_id, recipient_id FROM messages WHERE id = ? AND team_id = ?',
        [replyTo, teamId],
      );
      const sameChat =
        quoted &&
        (recipient === null
          ? quoted.recipient_id === null
          : (quoted.sender_id === user.id && quoted.recipient_id === recipient) ||
            (quoted.sender_id === recipient && quoted.recipient_id === user.id));
      if (!sameChat) throw new NotFoundException('The message you are replying to is not in this conversation');
    }

    // In the team chat, "@Full Name" mentions that person.
    let mentions: number[] = [];
    if (recipient === null && message.includes('@')) {
      const members = await this.db.query<{ id: number; name: string }>(
        `SELECT u.id, u.name FROM team_members tm JOIN users u ON u.id = tm.user_id
          WHERE tm.team_id = ? AND tm.removed_at IS NULL AND u.id <> ?`,
        [teamId, user.id],
      );
      mentions = findMentions(message, members);
    }

    const result = await this.db.run(
      'INSERT INTO messages (team_id, sender_id, recipient_id, body, file_id, reply_to_id, mentions) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [teamId, user.id, recipient, message, file?.id ?? null, replyTo, mentions.length ? JSON.stringify(mentions) : null],
    );
    // Push the message to everyone who can see it: the whole team, or the two people in a 1:1 chat.
    const event = {
      id: result.insertId,
      teamId,
      teamName,
      senderId: user.id,
      senderName: user.name,
      recipientId: recipient,
      text: message,
      fileName,
      mentions,
    };
    const pushBody = message || `Sent a file: ${fileName}`;
    if (recipient === null) {
      this.realtime.toTeam(teamId, 'message', event);
      // Teammates who do not have the app open get a push instead.
      const others = await this.db.query<{ user_id: number }>(
        'SELECT user_id FROM team_members WHERE team_id = ? AND removed_at IS NULL AND user_id <> ?',
        [teamId, user.id],
      );
      for (const { user_id } of others) {
        // Being mentioned gets through even with team chat notifications switched off,
        // and leaves a line under the bell.
        const mentioned = mentions.includes(user_id);
        if (mentioned) {
          await this.db.run('INSERT INTO notifications (user_id, text, href) VALUES (?, ?, ?)', [
            user_id,
            `${user.name} mentioned you in ${teamName}`,
            '/chat?with=team',
          ]);
        }
        if (!this.realtime.isOnline(user_id) && (mentioned || (await this.team.wants(user_id, 'team')))) {
          void this.push.sendToUser(user_id, {
            title: mentioned ? `${user.name} mentioned you in ${teamName}` : `${user.name} in ${teamName}`,
            body: pushBody,
            url: '/chat',
            message: { id: result.insertId, teamId, chat: 'team' },
          });
        }
      }
    } else {
      this.realtime.toUser(recipient, 'message', event);
      this.realtime.toUser(user.id, 'message', event);
      // The stored notification is for someone who is offline now and opens the app later.
      if (recipient !== user.id && !this.realtime.isOnline(recipient) && (await this.team.wants(recipient, 'direct'))) {
        await this.db.run('INSERT INTO notifications (user_id, text, href) VALUES (?, ?, ?)', [
          recipient,
          `${user.name} sent you a message`,
          `/chat?with=${user.id}`,
        ]);
        void this.push.sendToUser(recipient, {
          title: user.name,
          body: pushBody,
          url: '/chat',
          message: { id: result.insertId, teamId, chat: user.id },
        });
      }
    }
    return { id: result.insertId };
  }
}
