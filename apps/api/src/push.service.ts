import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { sendNotification, WebPushError } from 'web-push';
import { Db } from './db.js';

export type PushMessage = {
  title: string;
  body: string;
  url: string;
  /**
   * Set for a chat message, so the notification can offer Reply and Mark as read and so several
   * messages in one conversation show as one notification. `chat` is the conversation as the
   * receiver sees it: "team", or the sender's id for a 1:1 chat.
   */
  message?: { id: number; teamId: number; chat: 'team' | number };
};

// The server sends a request to whatever endpoint a browser registers, so only the real
// push services are accepted. Anything else could be used to make the server call other hosts.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge, Brave, Opera
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /\.notify\.windows\.com$/, // older Edge
  /\.push\.apple\.com$/, // Safari
];

const hashEndpoint = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex');

/** Web Push: notifications that reach a browser even when the app is not open. */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  private readonly vapid =
    process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
      ? {
          subject: process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
          publicKey: process.env.VAPID_PUBLIC_KEY,
          privateKey: process.env.VAPID_PRIVATE_KEY,
        }
      : null;

  constructor(private readonly db: Db) {
    if (!this.vapid) this.log.warn('VAPID keys are not set in .env, so push notifications are off.');
  }

  /** The key a browser needs to subscribe, or null when push is not set up. */
  get publicKey() {
    return this.vapid?.publicKey ?? null;
  }

  async subscribe(userId: number, endpoint: string, p256dh: string, auth: string, userAgent: string) {
    let url: URL;
    try {
      url = new URL(endpoint);
    } catch {
      throw new BadRequestException('That push subscription is not valid');
    }
    if (url.protocol !== 'https:' || !PUSH_HOSTS.some((host) => host.test(url.hostname))) {
      throw new BadRequestException('That browser push service is not supported');
    }
    // The same browser may sign in as someone else later, so the row follows the latest user.
    await this.db.run(
      `INSERT INTO push_subscriptions (user_id, endpoint, endpoint_hash, p256dh, auth, user_agent)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
      [userId, endpoint, hashEndpoint(endpoint), p256dh, auth, userAgent.slice(0, 255)],
    );
  }

  unsubscribe(userId: number, endpoint: string) {
    return this.db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint_hash = ?', [
      userId,
      hashEndpoint(endpoint),
    ]);
  }

  /** Sends to every browser the user has subscribed. Returns how many were reached. */
  async sendToUser(userId: number, message: PushMessage): Promise<number> {
    if (!this.vapid) return 0;
    const subscriptions = await this.db.query<{ id: number; endpoint: string; p256dh: string; auth: string }>(
      'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
      [userId],
    );
    const payload = JSON.stringify({ ...message, body: message.body.slice(0, 300) });
    const results = await Promise.all(
      subscriptions.map(async (s) => {
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { vapidDetails: this.vapid!, TTL: 24 * 60 * 60 }, // the push service keeps it for a day if the device is off
          );
          return true;
        } catch (e) {
          // 404 or 410 means the browser dropped the subscription, so it is removed.
          if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) {
            await this.db.run('DELETE FROM push_subscriptions WHERE id = ?', [s.id]);
          } else {
            this.log.warn(`Push to user ${userId} failed: ${e instanceof Error ? e.message : e}`);
          }
          return false;
        }
      }),
    );
    return results.filter(Boolean).length;
  }
}
