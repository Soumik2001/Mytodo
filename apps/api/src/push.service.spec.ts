import { PushService } from './push.service.js';

describe('PushService.subscribe', () => {
  const run = vi.fn().mockResolvedValue({});
  const push = new PushService({ run } as never);
  const subscribe = (endpoint: string) => push.subscribe(1, endpoint, 'key', 'auth', 'test-agent');

  it('accepts the real browser push services', async () => {
    await subscribe('https://fcm.googleapis.com/fcm/send/abc');
    await subscribe('https://updates.push.services.mozilla.com/wpush/v2/abc');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('refuses endpoints that would make the server call some other host', async () => {
    await expect(subscribe('http://fcm.googleapis.com/fcm/send/abc')).rejects.toThrow();
    await expect(subscribe('https://localhost:3306/')).rejects.toThrow();
    await expect(subscribe('https://fcm.googleapis.com.evil.example/x')).rejects.toThrow();
    await expect(subscribe('not a url')).rejects.toThrow();
  });
});
