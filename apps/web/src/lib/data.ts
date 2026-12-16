// Shared types, labels and formatting helpers. The data itself comes from the API (see store.tsx).

export type Priority = "urgent" | "high" | "medium" | "low";
// A team's board is a list of stages the team defines itself. The app only needs each stage's
// kind. Must match apps/api/src/stages.ts.
export type StageKind = "todo" | "active" | "review" | "done" | "hold" | "archived";
/** A task in an archive stage is deleted this many days after it got there. Must match the API. */
export const ARCHIVE_DAYS = 15;
export type Stage = { id: number; name: string; color: string; kind: StageKind; position: number };

/** The client a new task starts on when the team's list has it. Must match the API. */
export const DEFAULT_CLIENT = "Internal";

export const kindLabels: Record<StageKind, string> = {
  todo: "Not started",
  active: "Being worked on",
  review: "Waiting for review",
  done: "Finished",
  hold: "On hold or waiting",
  archived: `Archive (deleted after ${ARCHIVE_DAYS} days)`,
};

/** Colour names a stage can have (stored by the API) and the dot colour for each. */
export const stageColors: Record<string, string> = {
  slate: "bg-slate-400",
  sky: "bg-sky-500",
  violet: "bg-violet-500",
  orange: "bg-orange-500",
  emerald: "bg-emerald-500",
  teal: "bg-teal-500",
  zinc: "bg-zinc-500",
  rose: "bg-rose-500",
  amber: "bg-amber-500",
};
export const stageDot = (stage: Pick<Stage, "color">) => stageColors[stage.color] ?? stageColors.slate;

export const priorities: { key: Priority; label: string; bg: string }[] = [
  { key: "urgent", label: "Urgent", bg: "bg-prio-urgent" },
  { key: "high", label: "High", bg: "bg-prio-high" },
  { key: "medium", label: "Medium", bg: "bg-prio-medium" },
  { key: "low", label: "Low", bg: "bg-prio-low" },
];

/** Open means not finished yet. */
export const isOpen = (kind: StageKind) => kind !== "done" && kind !== "archived";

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
  /** Still on the default password from an invite. */
  mustChangePassword: boolean;
  teamId: number;
  teamName: string;
  /** Every team this person is in. The one they are looking at is teamId. */
  teams: { id: number; name: string; role: Role }[];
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
  /** No longer in the team. Kept so their old tasks and messages still show a name. */
  removed?: boolean;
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
  description: string;
  client: string;
  stageId: number;
  /** The kind of the stage the task is in, copied here so pages need not look it up. */
  kind: StageKind;
  priority: Priority;
  assignee: number; // member id
  due: number; // days from today; negative is overdue
  /** The time of day it is due, "17:30", when one was set. */
  dueTime?: string;
  /** Web links that go with the task: Google Docs, Sheets and so on. */
  links: string[];
  waiting?: number; // hours it has been in review
  /** For a task in an archive stage: whole days left before it is deleted. */
  deleteIn?: number;
  files: TaskFile[];
  comments: TaskComment[];
};

export type TaskFile = FileInfo & { uploaderId: number };
export type TaskComment = { id: number; userId: number; body: string; when: string };

/** A group of tasks the dashboard can point at on the board. */
export type TaskFocus = "review" | "overdue" | "due" | "open";
export const focusLabels: Record<TaskFocus, string> = {
  review: "waiting for review",
  overdue: "overdue",
  due: "due this week",
  open: "open",
};

/** One definition of each group, shared by the dashboard counts and the board highlight. */
export function inFocus(task: Task, focus: TaskFocus) {
  if (focus === "review") return task.kind === "review";
  if (focus === "open") return isOpen(task.kind);
  // Deadlines to chase: open work that is not already in review or on hold.
  const chase = isOpen(task.kind) && task.kind !== "review" && task.kind !== "hold";
  return chase && (focus === "overdue" ? task.due < 0 : task.due >= 0 && task.due <= 4);
}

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
  /** The id of the earlier message this one answers. */
  replyTo?: number;
  /** Ids of the people mentioned with @ (team chat only). */
  mentions: number[];
  /** The sender changed the text after sending. */
  edited?: boolean;
  /** The sender deleted it: nothing is left but the fact that there was a message. */
  deleted?: boolean;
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

export function dueLabel(due: number, time?: string) {
  const day = due === 0 ? "Today" : due === 1 ? "Tomorrow" : dayFormat.format(startOfToday() + due * DAY);
  return time ? `${day}, ${clock(time)}` : day;
}

/** "23:05" as stored becomes "11:05 PM" for reading. */
export function clock(time: string) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "Deleted today" or "Deleted in 3 days", for an archived task. */
export function deleteLabel(days: number) {
  return days <= 0 ? "Deleted today" : `Deleted in ${days} ${days === 1 ? "day" : "days"}`;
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
