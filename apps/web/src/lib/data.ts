// Shared types, labels and formatting helpers. The data itself comes from the API (see store.tsx).

export type Priority = "urgent" | "high" | "medium" | "low";
export type Status =
  | "assigned"
  | "progress"
  | "review"
  | "revision"
  | "completed"
  | "submitted"
  | "hold";

export const statuses: { key: Status; label: string; dot: string }[] = [
  { key: "assigned", label: "Work Assigned", dot: "bg-slate-400" },
  { key: "progress", label: "In Progress", dot: "bg-sky-500" },
  { key: "review", label: "In Review", dot: "bg-violet-500" },
  { key: "revision", label: "Revision", dot: "bg-orange-500" },
  { key: "completed", label: "Completed", dot: "bg-emerald-500" },
  { key: "submitted", label: "Submitted to Client", dot: "bg-teal-500" },
  { key: "hold", label: "On Hold", dot: "bg-zinc-500" },
];

export const priorities: { key: Priority; label: string; bg: string }[] = [
  { key: "urgent", label: "Urgent", bg: "bg-prio-urgent" },
  { key: "high", label: "High", bg: "bg-prio-high" },
  { key: "medium", label: "Medium", bg: "bg-prio-medium" },
  { key: "low", label: "Low", bg: "bg-prio-low" },
];

export const isOpen = (s: Status) => s !== "completed" && s !== "submitted";

/** A file stored by the API. Its bytes are served at fileUrl(id). */
export type FileInfo = { id: number; name: string; mime: string; size: number };
/**
 * Where the browser reaches the API directly: the same host as this page, on port 4000.
 * Used for uploads, file downloads and the live socket; everything else goes through /api.
 */
export const apiOrigin = () =>
  process.env.NEXT_PUBLIC_API_ORIGIN ??
  (typeof location === "undefined" ? "" : `${location.protocol}//${location.hostname}:4000`);

export const fileUrl = (id: number) => `${apiOrigin()}/files/${id}`;

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// The kinds of notification a user can switch off. Must match apps/api/src/notify-prefs.ts.
export type NotifyKind = "review" | "tasks" | "direct" | "team";
export type NotifyPrefs = Record<NotifyKind, boolean>;

// What someone may do in the team. Must match ROLES in apps/api/src/auth/auth.guard.ts.
export type Role = "admin" | "manager" | "member";
export const roleLabels: Record<Role, string> = { admin: "Admin", manager: "Manager", member: "Member" };

export type Me = {
  id: number;
  name: string;
  email: string;
  jobTitle: string;
  phone: string;
  bio: string;
  avatar?: string; // photo URL
  notifyPrefs: NotifyPrefs;
  twoFactor: boolean; // two-factor sign-in is on
  teamName: string;
  role: Role;
  /** Admins and managers: see every task, create, assign and review. */
  canManage: boolean;
};

export type Member = {
  id: number;
  name: string;
  role: string; // job title
  accessRole: Role;
  email: string;
  online: boolean;
  seen: string;
  tint: string; // avatar colour when there is no photo
  avatar?: string; // photo URL
  invited?: boolean;
};

const tints = [
  "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200",
  "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200",
  "bg-lime-100 text-lime-800 dark:bg-lime-950 dark:text-lime-200",
  "bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-200",
];
export const tintFor = (id: number) => tints[id % tints.length];

export type Task = {
  id: number;
  title: string;
  client: string;
  status: Status;
  priority: Priority;
  assignee: number; // member id
  due: number; // days from today; negative is overdue
  waiting?: number; // hours it has been in review
  files: FileInfo[];
};

export type Activity = { id: number; who: string; text: string; when: string };
export type Notice = { id: number; text: string; when: string; href: string; read: boolean };
export type Message = {
  id: number;
  from: number | "me";
  text: string;
  time: string;
  file?: FileInfo;
  /** Older messages kept only a file name, with nothing stored to open. */
  lostFileName?: string;
};
// Conversation key: "team" for the group chat, or a member id for a 1:1 chat.
export type ChatKey = "team" | number;

const DAY = 86_400_000;
const startOfToday = () => new Date().setHours(0, 0, 0, 0);

/** "2026-12-31" from the API becomes whole days from today. */
export function daysUntil(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Math.round((new Date(y, m - 1, d).getTime() - startOfToday()) / DAY);
}

/** Days from today becomes the "2026-12-31" the API expects. */
export function dateInDays(days: number) {
  const d = new Date(startOfToday() + days * DAY);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });

export function dueLabel(due: number) {
  if (due === 0) return "Today";
  if (due === 1) return "Tomorrow";
  return dayFormat.format(startOfToday() + due * DAY);
}

export function overdueLabel(due: number) {
  return `${-due} ${due === -1 ? "day" : "days"} overdue`;
}

export function waitingLabel(hours = 0) {
  if (hours < 1) return "just now";
  const n = hours < 24 ? hours : Math.floor(hours / 24);
  return `${n} ${hours < 24 ? "hour" : "day"}${n === 1 ? "" : "s"}`;
}

export function timeAgo(iso: string) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hours ago`.replace(/^1 hours/, "1 hour");
  if (minutes < 48 * 60) return "Yesterday";
  return dayFormat.format(new Date(iso));
}

export const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
