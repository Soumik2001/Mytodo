// What a user can choose to be notified about (Settings > Notifications).
// A choice applies to every channel: the bell list, toasts and push.
export const NOTIFY_KINDS = ['review', 'tasks', 'direct', 'team'] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];
export type NotifyPrefs = Record<NotifyKind, boolean>;

/** Everything is on until the user turns it off, so stored prefs only need the "false" entries. */
export function normalizePrefs(stored: unknown): NotifyPrefs {
  const saved = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  return Object.fromEntries(NOTIFY_KINDS.map((kind) => [kind, saved[kind] !== false])) as NotifyPrefs;
}
