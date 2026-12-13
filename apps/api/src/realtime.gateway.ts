import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { findSessionUser, readSessionCookie, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { allowOrigin } from './origin.js';

const teamRoom = (teamId: number) => `team:${teamId}`;
const userRoom = (userId: number) => `user:${userId}`;

/**
 * Live events for the web app. Events sent to browsers:
 *   message  a chat message was stored
 *   typing   someone is typing in a chat
 *   presence someone came online or went offline
 *   changed  tasks, members or the activity feed changed, so reload
 *   notify   a notification for this user
 */
@WebSocketGateway({ cors: { origin: allowOrigin, credentials: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  private server: Server;

  // userId -> number of open connections (one per browser tab)
  private readonly connections = new Map<number, number>();

  constructor(private readonly db: Db) {}

  afterInit(server: Server) {
    // Runs before the connection is accepted, so an unsigned-in client never receives anything.
    server.use(async (socket, next) => {
      try {
        const token = readSessionCookie(socket.handshake.headers.cookie);
        const user = token && (await findSessionUser(this.db, token));
        if (!user) return next(new Error('Sign in first'));
        socket.data.user = user;
        next();
      } catch {
        next(new Error('Could not check sign-in'));
      }
    });
  }

  handleConnection(socket: Socket) {
    const user = socket.data.user as AuthUser;
    void socket.join([teamRoom(user.teamId), userRoom(user.id)]);
    const open = (this.connections.get(user.id) ?? 0) + 1;
    this.connections.set(user.id, open);
    if (open === 1) this.toTeam(user.teamId, 'presence');
  }

  async handleDisconnect(socket: Socket) {
    const user = socket.data.user as AuthUser | undefined;
    if (!user) return;
    const open = (this.connections.get(user.id) ?? 1) - 1;
    if (open > 0) {
      this.connections.set(user.id, open);
      return;
    }
    this.connections.delete(user.id);
    await this.db.run('UPDATE users SET last_seen_at = NOW() WHERE id = ?', [user.id]);
    this.toTeam(user.teamId, 'presence');
  }

  /** The browser sends this while the user types; `to` is "team" or a member id. */
  @SubscribeMessage('typing')
  typing(@ConnectedSocket() socket: Socket, @MessageBody() to: unknown) {
    const user = socket.data.user as AuthUser;
    if (to === 'team') {
      socket.to(teamRoom(user.teamId)).emit('typing', { chat: 'team', name: user.name });
    } else if (Number.isInteger(to)) {
      // For the recipient, the conversation is keyed by the sender's id.
      this.server.to(userRoom(to as number)).emit('typing', { chat: user.id, name: user.name });
    }
  }

  isOnline(userId: number) {
    return this.connections.has(userId);
  }

  toTeam(teamId: number, event: string, data?: unknown) {
    this.server.to(teamRoom(teamId)).emit(event, data);
  }

  toUser(userId: number, event: string, data?: unknown) {
    this.server.to(userRoom(userId)).emit(event, data);
  }
}
