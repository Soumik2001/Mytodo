// The web app is served from another port, so browsers send an Origin header with uploads,
// file downloads and the live socket. WEB_ORIGINS in .env is a comma-separated list; by default
// any host on port 3000 is accepted, which covers localhost and teammates opening the app by
// this PC's network address.
export function allowOrigin(origin: string | undefined, done: (err: Error | null, allow?: boolean) => void) {
  const listed = process.env.WEB_ORIGINS?.split(',').map((o) => o.trim());
  const ok = !origin || (listed ? listed.includes(origin) : /^https?:\/\/[^/]+:3000$/.test(origin));
  done(null, ok);
}
