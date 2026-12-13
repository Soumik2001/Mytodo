import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Post } from '@nestjs/common';
import { CurrentUser, type AuthUser } from './auth/auth.guard.js';
import { PushService } from './push.service.js';
import { text } from './validate.js';

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('key')
  key() {
    if (!this.push.publicKey) throw new NotFoundException('Push notifications are not set up on this server');
    return { publicKey: this.push.publicKey };
  }

  /** Body is what `JSON.stringify(pushSubscription)` gives in the browser. */
  @Post('subscribe')
  @HttpCode(200)
  async subscribe(
    @CurrentUser() user: AuthUser,
    @Body() body: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } },
    @Headers('user-agent') userAgent = '',
  ) {
    await this.push.subscribe(
      user.id,
      text(body.endpoint, 'Endpoint', 2000),
      text(body.keys?.p256dh, 'Key', 255),
      text(body.keys?.auth, 'Auth', 255),
      userAgent,
    );
    return { ok: true };
  }

  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribe(@CurrentUser() user: AuthUser, @Body() body: { endpoint?: unknown }) {
    await this.push.unsubscribe(user.id, text(body.endpoint, 'Endpoint', 2000));
    return { ok: true };
  }

  /** Sends a sample notification to the signed-in user's own browsers. */
  @Post('test')
  @HttpCode(200)
  async test(@CurrentUser() user: AuthUser) {
    const sent = await this.push.sendToUser(user.id, {
      title: 'Mytodo',
      body: 'Push notifications are working on this device.',
      url: '/settings',
    });
    return { sent };
  }
}
