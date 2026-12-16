"use client";

// App state for every page, loaded from the API. Each change is sent to the API and the
// data is then reloaded, so what you see is what is stored in MySQL.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { toast } from "sonner";
import { api, ApiError, uploadFile } from "@/lib/api";
import { MessageToast } from "@/components/message-toast";
import { disablePush, notifyInBackground } from "@/lib/push";
import { ARCHIVE_DAYS,
  apiOrigin,
  dateInDays,
  daysUntil,
  fileUrl,
  timeAgo,
  tintFor,
  type Activity,
  type ChatKey,
  type Me,
  type Member,
  type NotifyPrefs,
  type Role,
  type Message,
  type Notice,
  type Priority,
  type Stage,
  type Task,
  type TaskFile,
  type TaskFocus,
} from "@/lib/data";

type Data = {
  me: Me;
  /** The columns of this team's board, in order. */
  stages: Stage[];
  tasks: Task[];
  /** The whole team, managers and the signed-in user included. Use it to look a person up by id. */
  everyone: Member[];
  /** The people tasks are assigned to: everyone whose role is member and who is still in the team. */
  members: Member[];
  activity: Activity[];
  notices: Notice[];
  /** The team's client list, which managers keep. */
  clientList: { id: number; name: string }[];
  messages: Record<string, Message[]>;
  /** Unread messages per conversation ("team" or a member id), and the total. */
  unread: Record<string, number>;
  totalUnread: number;
};

type Store = Data & {
  clients: string[];
  error: string;
  /** Fetches everything again, for a component that changed something through the API itself. */
  reload: () => Promise<void>;
  /** Who is typing right now, and in which conversation. */
  typing: { chat: ChatKey; name: string } | null;
  sendTyping: (chat: ChatKey) => void;
  query: string;
  setQuery: (q: string) => void;
  /** Set by a dashboard tile just before going to the board, which highlights that group once. */
  taskFocus: TaskFocus | null;
  setTaskFocus: (focus: TaskFocus | null) => void;
  /** One task to scroll to and highlight for a moment, set by opening a notification. */
  taskSpot: number | null;
  setTaskSpot: (id: number | null) => void;
  /**
   * Goes where a notification points: "/tasks?task=12" opens the board on that task,
   * "/chat?with=5" (or "with=team") opens that conversation.
   */
  openLink: (href: string) => void;
  markNoticeRead: (id: number) => void;
  activeChat: ChatKey;
  setActiveChat: (chat: ChatKey) => void;
  moveTask: (id: number, stageId: number) => void;
  /** Where "Approve" and "Send back" put a task: the first finished stage, and the first working stage after review. */
  approveStage: Stage | undefined;
  sendBackStage: Stage | undefined;
  addTask: (task: NewTask, files: File[]) => void;
  updateTask: (id: number, changes: Partial<NewTask>) => void;
  /** Deletes every task of the team being looked at. */
  deleteAllTasks: () => void;
  /** Sends the assigned member a notification about the task and when it is due. */
  remindTask: (id: number, name: string) => void;
  /** `done` replaces the usual "Task deleted" message. */
  deleteTask: (id: number, done?: string) => void;
  addComment: (taskId: number, body: string) => Promise<void>;
  attachToTask: (taskId: number, files: File[]) => void;
  detachFromTask: (taskId: number, fileId: number) => void;
  saveStages: (stages: StageInput[]) => Promise<boolean>;
  switchTeam: (teamId: number) => void;
  createTeam: (name: string) => void;
  removeMember: (memberId: number) => void;
  /** Adds someone to the team. Resolves to their id and whether they already had an account, or null if it failed. */
  inviteMember: (name: string, email: string, jobTitle: string, role: Role) => Promise<{ id: number; existing?: boolean; defaultPassword?: string } | null>;
  setRole: (memberId: number, role: Role) => void;
  renameTeam: (name: string) => void;
  /** Deletes the team being looked at. `name` must be its name, typed by the user to confirm. */
  deleteTeam: (name: string) => Promise<void>;
  addClient: (name: string) => void;
  deleteClient: (id: number, name: string) => void;
  /** `replyTo` is the id of the message being answered. */
  sendMessage: (chat: ChatKey, text: string, file?: File, replyTo?: number) => Promise<void>;
  /** Sends a GIF picked from search: the API stores a copy, which then goes out like any file. */
  sendGif: (chat: ChatKey, gifId: string) => Promise<void>;
  /** Change or delete one of your own messages. */
  editMessage: (id: number, text: string) => Promise<void>;
  deleteMessage: (id: number) => Promise<void>;
  setAvatar: (photo: File) => Promise<void>;
  removeAvatar: () => Promise<void>;
  saveNotifyPrefs: (prefs: NotifyPrefs) => void;
  markNoticesRead: () => void;
  /** Call when the user is looking at a conversation: clears its unread count. */
  markChatRead: (chat: ChatKey) => void;
  saveProfile: (profile: Pick<Me, "name" | "jobTitle" | "phone" | "bio">) => Promise<void>;
  signOut: () => void;
};

/** What a manager fills in for a task. `due` is days from today. */
export type NewTask = Pick<Task, "title" | "description" | "client" | "priority" | "assignee" | "due" | "dueTime" | "links">;
/** A stage as the workflow editor sends it: no id means a new stage. */
export type StageInput = Pick<Stage, "name" | "color" | "kind"> & { id?: number };

type MessageEvent = {
  id: number;
  teamId: number;
  teamName: string;
  senderId: number;
  senderName: string;
  recipientId: number | null;
  /** Ids of the people the message mentions with @. */
  mentions?: number[];
  text: string;
  fileName: string | null;
};

// Shapes the API returns.
type ApiTask = {
  id: number;
  title: string;
  description: string;
  client: string;
  stageId: number;
  priority: Priority;
  assignee: number;
  dueDate: string;
  dueTime: string | null;
  links: string[] | null;
  submittedAt: string | null;
  archivedAt: string | null;
  files: TaskFile[];
  comments: { id: number; userId: number; body: string; createdAt: string }[];
};
type ApiMember = {
  id: number;
  name: string;
  email: string;
  jobTitle: string;
  lastSeenAt: string | null;
  invited: number;
  role: Role;
  online: boolean; // has a live socket connection
  avatarFileId: number | null;
  removed: number;
};
type ApiActivity = { id: number; userId: number; name: string; text: string; createdAt: string };
type ApiNotice = { id: number; text: string; href: string; isRead: number; createdAt: string };
type ApiMessage = {
  id: number;
  senderId: number;
  recipientId: number | null;
  body: string;
  fileName: string | null;
  fileId: number | null;
  fileMime: string | null;
  fileSize: number | null;
  replyToId: number | null;
  mentions: number[] | null;
  edited: 0 | 1;
  deleted: 0 | 1;
  createdAt: string;
};

async function load(): Promise<Data> {
  const apiMe = await api<Me & { avatarFileId: number | null }>("/auth/me");
  // Someone on a default password can do nothing else until they choose their own. This is
  // checked before any other request, because the API refuses all of them with a 403.
  if (apiMe.mustChangePassword) throw new ApiError(428, "Choose your own password first");
  const teams = await api<Me["teams"]>("/team/mine");
  const me: Me = {
    ...apiMe,
    teams,
    avatar: apiMe.avatarFileId ? fileUrl(apiMe.avatarFileId) : undefined,
    canManage: apiMe.role !== "member",
  };
  const [stages, tasks, team, activity, notices, messages, read, clientList] = await Promise.all([
    api<Stage[]>("/team/stages"),
    api<ApiTask[]>("/tasks"),
    api<ApiMember[]>("/members"),
    api<ApiActivity[]>("/activity"),
    api<ApiNotice[]>("/notifications"),
    api<ApiMessage[]>("/messages"),
    api<{ floor: number; reads: Record<string, number> }>("/messages/reads"),
    api<{ id: number; name: string }[]>("/clients"),
  ]);

  const threads: Record<string, Message[]> = {};
  const unread: Record<string, number> = {};
  for (const m of messages) {
    const key = m.recipientId === null ? "team" : m.senderId === me.id ? m.recipientId : m.senderId;
    // Unread: from someone else, and newer than what this user has read in that conversation.
    if (m.senderId !== me.id && !m.deleted && m.id > Math.max(read.floor, read.reads[key] ?? 0)) {
      unread[key] = (unread[key] ?? 0) + 1;
    }
    (threads[key] ??= []).push({
      id: m.id,
      from: m.senderId === me.id ? "me" : m.senderId,
      text: m.body,
      time: new Date(m.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      file:
        m.fileId !== null
          ? { id: m.fileId, name: m.fileName ?? "File", mime: m.fileMime ?? "", size: m.fileSize ?? 0 }
          : undefined,
      lostFileName: m.fileId === null ? (m.fileName ?? undefined) : undefined,
      replyTo: m.replyToId ?? undefined,
      mentions: m.mentions ?? [],
      edited: !!m.edited,
      deleted: !!m.deleted,
    });
  }

  return {
    me,
    stages,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      client: t.client,
      stageId: t.stageId,
      kind: stages.find((s) => s.id === t.stageId)?.kind ?? "todo",
      priority: t.priority,
      assignee: t.assignee,
      due: daysUntil(t.dueDate),
      dueTime: t.dueTime ?? undefined,
      links: t.links ?? [],
      deleteIn: t.archivedAt
        ? Math.max(0, ARCHIVE_DAYS - Math.floor((Date.now() - new Date(t.archivedAt).getTime()) / 86_400_000))
        : undefined,
      waiting: t.submittedAt
        ? Math.floor((Date.now() - new Date(t.submittedAt).getTime()) / 3_600_000)
        : undefined,
      files: t.files,
      comments: t.comments.map((c) => ({ id: c.id, userId: c.userId, body: c.body, when: timeAgo(c.createdAt) })),
    })),
    ...splitTeam(team.map((m) => {
      const online = m.online;
      return {
        id: m.id,
        name: m.name,
        email: m.email,
        role: m.jobTitle,
        online,
        seen: m.removed
          ? "Removed from the team"
          : m.invited
          ? "Has not signed in yet"
          : online
            ? "Online"
            : m.lastSeenAt
              ? `Last seen ${timeAgo(m.lastSeenAt).toLowerCase()}`
              : "Never signed in",
        tint: tintFor(m.id),
        avatar: m.avatarFileId ? fileUrl(m.avatarFileId) : undefined,
        invited: !!m.invited,
        removed: !!m.removed,
        accessRole: m.role,
        isManager: m.role !== "member",
      };
    })),
    activity: activity.map((a) => ({
      id: a.id,
      who: a.userId === me.id ? "You" : a.name,
      text: a.text,
      when: timeAgo(a.createdAt),
    })),
    notices: notices.map((n) => ({
      id: n.id,
      text: n.text,
      href: n.href,
      read: !!n.isRead,
      when: timeAgo(n.createdAt),
    })),
    clientList,
    messages: threads,
    unread,
    totalUnread: Object.values(unread).reduce((a, b) => a + b, 0),
  };
}

// The one live connection for this browser tab. It lives outside React because only event
// handlers use it, never rendering.
let liveSocket: Socket | null = null;
let lastTypingSent = 0;

function sendTyping(chat: ChatKey) {
  if (Date.now() - lastTypingSent < 2000) return; // at most one signal every 2 seconds
  lastTypingSent = Date.now();
  liveSocket?.emit("typing", chat);
}

function splitTeam(everyone: (Member & { isManager: boolean })[]) {
  return { everyone, members: everyone.filter((m) => !m.isManager && !m.removed) };
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [activeChat, setActiveChat] = useState<ChatKey>("team");
  const [taskFocus, setTaskFocus] = useState<TaskFocus | null>(null);
  const [taskSpot, setTaskSpot] = useState<number | null>(null);
  const openLink = useCallback(
    (href: string) => {
      const url = new URL(href, location.origin);
      const task = url.searchParams.get("task");
      const chat = url.searchParams.get("with");
      if (task) setTaskSpot(Number(task));
      if (chat) setActiveChat(chat === "team" ? "team" : Number(chat));
      router.push(url.pathname);
    },
    [router]
  );

  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setError("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else if (e instanceof ApiError && e.status === 428) router.replace("/welcome");
      else setError(e instanceof Error ? e.message : "Could not load data");
    }
  }, [router]);

  // Keep relative times ("5 min ago") fresh, and recover if a live event was missed.
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  // Live events over Socket.IO. The handlers read the latest page and chat through a ref,
  // so the socket is opened once per signed-in user, not on every render.
  const pathname = usePathname();
  const [typing, setTyping] = useState<Store["typing"]>(null);
  const viewRef = useRef({ pathname, activeChat });
  const peopleRef = useRef<Member[]>([]);
  const everyone = data?.everyone;
  const prefsRef = useRef<NotifyPrefs>({ review: true, tasks: true, direct: true, team: true });
  const notifyPrefs = data?.me.notifyPrefs;
  useEffect(() => {
    viewRef.current = { pathname, activeChat };
    if (notifyPrefs) prefsRef.current = notifyPrefs;
    if (everyone) peopleRef.current = everyone;
  }, [pathname, activeChat, notifyPrefs, everyone]);

  // A click on a system notification arrives here: from the service worker to a tab that is
  // already open, or in the address ("#chat=<team>:<chat>") of a tab it opened for the purpose.
  const myTeam = data?.me.teamId;
  useEffect(() => {
    if (myTeam === undefined) return;
    const open = async (url: string, message?: { teamId: number; chat: ChatKey }) => {
      if (message) {
        // The conversation may be in another of the user's teams.
        if (message.teamId !== myTeam) {
          await api("/team/switch", { method: "POST", body: { teamId: message.teamId } }).catch(() => {});
          await refresh();
        }
        setActiveChat(message.chat);
        router.push(url);
      } else {
        openLink(url);
      }
    };
    const fromHash = /^#chat=(\d+):(team|\d+)$/.exec(location.hash);
    if (fromHash) {
      history.replaceState(null, "", location.pathname);
      void open("/chat", { teamId: Number(fromHash[1]), chat: fromHash[2] === "team" ? "team" : Number(fromHash[2]) });
    }
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: globalThis.MessageEvent) => {
      if (e.data?.type === "open") void open(e.data.url ?? "/", e.data.message);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [myTeam, refresh, router, openLink]);

  // The unread count goes in the browser tab title, so it shows while another tab is in front.
  const totalUnread = data?.totalUnread ?? 0;
  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) Mytodo` : "Mytodo";
  }, [totalUnread]);

  // The socket belongs to one user in one team, so it is reopened when either changes.
  const myId = data?.me.id;
  const myTeamId = data?.me.teamId;
  useEffect(() => {
    if (myId === undefined) return;
    const socket = io(apiOrigin(), { withCredentials: true });
    liveSocket = socket;
    let typingTimer: ReturnType<typeof setTimeout>;

    socket.on("changed", refresh);
    socket.on("presence", refresh);
    socket.io.on("reconnect", refresh);
    // When this tab is in the background, a system notification is shown instead of a toast.
    socket.on("notify", async (n: { text: string; href: string }) => {
      refresh();
      if (await notifyInBackground({ title: "Mytodo", body: n.text, url: n.href })) return;
      toast(n.text, { action: { label: "Open", onClick: () => openLink(n.href) } });
    });
    socket.on("message", async (m: MessageEvent) => {
      setTyping(null);
      refresh();
      if (m.senderId === myId) return;
      const chat: ChatKey = m.recipientId === null ? "team" : m.senderId;
      // Being mentioned gets through even when team chat notifications are switched off in Settings.
      const mentioned = myId !== undefined && !!m.mentions?.includes(myId);
      if (!mentioned && !prefsRef.current[chat === "team" ? "team" : "direct"]) return;
      const body = m.text || `Sent a file: ${m.fileName}`;
      const meta = { id: m.id, teamId: m.teamId, chat };
      // Tab in the background: a system notification, with Reply and Mark as read.
      const title = mentioned
        ? `${m.senderName} mentioned you in ${m.teamName}`
        : chat === "team"
          ? `${m.senderName} in ${m.teamName}`
          : m.senderName;
      if (await notifyInBackground({ title, body, url: "/chat", message: meta })) return;
      const view = viewRef.current;
      if (view.pathname === "/chat" && view.activeChat === chat) return; // already reading it
      // Elsewhere in the app: a card with the sender, the message and a reply box.
      toast.custom(
        (id) => (
          <MessageToast
            sender={peopleRef.current.find((p) => p.id === m.senderId)}
            name={m.senderName}
            where={mentioned ? `mentioned you in ${m.teamName}` : chat === "team" ? m.teamName : "Direct message"}
            text={body}
            onDismiss={() => toast.dismiss(id)}
            onOpen={() => {
              toast.dismiss(id);
              setActiveChat(chat);
              router.push("/chat");
            }}
            onReply={async (text) => {
              try {
                await api("/messages", { method: "POST", body: { to: chat, text, teamId: m.teamId } });
                // Answering it means it has been read.
                await api("/messages/read", { method: "POST", body: { chat, messageId: m.id, teamId: m.teamId } });
                refresh();
                return true;
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "The reply could not be sent");
                return false;
              }
            }}
          />
        ),
        { duration: 15_000 }
      );
    });
    socket.on("typing", (t: { chat: ChatKey; name: string }) => {
      setTyping(t);
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => setTyping(null), 3000);
    });

    return () => {
      clearTimeout(typingTimer);
      socket.disconnect();
      liveSocket = null;
    };
  }, [myId, myTeamId, refresh, router, openLink]);

  const store = useMemo<Store | null>(() => {
    if (!data) return null;

    // Send a change, say what happened in a toast, then reload so the page shows what the database holds.
    const change = async (path: string, method: "POST" | "PATCH" | "DELETE", body: unknown, done?: string) => {
      try {
        await api(path, { method, body });
        if (done) toast.success(done);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "That change could not be saved");
      }
      await refresh();
    };

    // For slower work such as uploads: one toast that goes from "working" to done or failed.
    const withProgress = async (working: string, done: string, work: () => Promise<unknown>) => {
      const id = toast.loading(working);
      try {
        await work();
        toast.success(done, { id });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "That did not work", { id });
      }
      await refresh();
    };

    return {
      ...data,
      // Names to choose from for a task: the team's list.
      clients: data.clientList.map((c) => c.name),
      error,
      reload: refresh,
      typing,
      sendTyping,
      query,
      setQuery,
      taskFocus,
      setTaskFocus,
      taskSpot,
      setTaskSpot,
      openLink,
      markNoticeRead(id) {
        change("/notifications/read", "POST", { id });
      },
      activeChat,
      setActiveChat,
      moveTask(id, stageId) {
        const task = data.tasks.find((t) => t.id === id);
        const stage = data.stages.find((s) => s.id === stageId);
        if (!task || !stage || task.stageId === stageId) return;
        // Show the move at once; the reload confirms or reverts it.
        setData({ ...data, tasks: data.tasks.map((t) => (t.id === id ? { ...t, stageId, kind: stage.kind, deleteIn: stage.kind === "archived" ? ARCHIVE_DAYS : undefined } : t)) });
        change(`/tasks/${id}`, "PATCH", { stageId }, `“${task.title}” moved to ${stage.name}`);
      },
      // Approving moves a task to the stage that follows review on the board (on the default
      // board, "Submitted to Client"). A board with nothing after review falls back to a finished stage.
      approveStage:
        data.stages.find((s) => s.position > (data.stages.find((r) => r.kind === "review")?.position ?? Infinity)) ??
        data.stages.find((s) => s.kind === "done"),
      sendBackStage:
        data.stages.find((s) => s.kind === "active" && s.position > (data.stages.find((r) => r.kind === "review")?.position ?? -1)) ??
        data.stages.find((s) => s.kind === "active"),
      updateTask(id, { due, ...changes }) {
        change(`/tasks/${id}`, "PATCH", { ...changes, ...(due === undefined ? {} : { dueDate: dateInDays(due) }) },
          "Task saved"
        );
      },
      deleteAllTasks() {
        change("/tasks", "DELETE", { confirm: "delete all tasks" }, "All tasks deleted");
      },
      remindTask(id, name) {
        change(`/tasks/${id}/remind`, "POST", undefined, `Reminder sent to ${name}`);
      },
      deleteTask(id, done = "Task deleted") {
        change(`/tasks/${id}`, "DELETE", undefined, done);
      },
      async addComment(taskId, body) {
        await change(`/tasks/${taskId}/comments`, "POST", { body });
      },
      attachToTask(taskId, files) {
        withProgress("Uploading…", files.length === 1 ? "File attached" : `${files.length} files attached`, async () => {
          const uploaded = await Promise.all(files.map(uploadFile));
          await api(`/tasks/${taskId}/files`, { method: "POST", body: { fileIds: uploaded.map((f) => f.id) } });
        });
      },
      detachFromTask(taskId, fileId) {
        change(`/tasks/${taskId}/files/${fileId}`, "DELETE", undefined, "Attachment removed");
      },
      async saveStages(stages) {
        try {
          await api("/team/stages", { method: "PUT", body: { stages } });
          toast.success("Board stages saved");
          await refresh();
          return true;
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The stages could not be saved");
          return false;
        }
      },
      // Tasks, people and chat all belong to a team, so after switching everything is loaded again.
      async switchTeam(teamId) {
        try {
          await api("/team/switch", { method: "POST", body: { teamId } });
          setActiveChat("team");
          await refresh();
          router.push("/");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not switch team");
        }
      },
      async deleteTeam(name) {
        try {
          await api("/team", { method: "DELETE", body: { name } });
          setActiveChat("team");
          await refresh();
          toast.success(`${name} was deleted`);
          router.push("/");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not delete the team");
        }
      },
      addClient(name) {
        change("/clients", "POST", { name }, `${name} added to the client list`);
      },
      deleteClient(id, name) {
        change(`/clients/${id}`, "DELETE", undefined, `${name} removed from the client list`);
      },
      async createTeam(name) {
        try {
          await api("/team", { method: "POST", body: { name } });
          setActiveChat("team");
          await refresh();
          toast.success(`${name} created. Invite people to get started.`);
          router.push("/teams");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not create the team");
        }
      },
      async removeMember(memberId) {
        try {
          const r = await api<{ name: string; openTasks: number }>(`/members/${memberId}`, { method: "DELETE" });
          toast.success(
            r.openTasks > 0
              ? `${r.name} was removed. They still have ${r.openTasks} open ${r.openTasks === 1 ? "task" : "tasks"} to reassign on the board.`
              : `${r.name} was removed from the team`
          );
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not remove them");
        }
        await refresh();
      },
      addTask({ due, ...task }, files) {
        const name = data.members.find((m) => m.id === task.assignee)?.name;
        withProgress(files.length ? "Uploading attachments…" : "Creating task…", `Task assigned to ${name}`, async () => {
          const uploaded = await Promise.all(files.map(uploadFile));
          await api("/tasks", {
            method: "POST",
            body: { ...task, dueDate: dateInDays(due), fileIds: uploaded.map((f) => f.id) },
          });
        });
      },
      async inviteMember(name, email, jobTitle, role) {
        try {
          const added = await api<{ id: number; existing?: boolean; defaultPassword?: string }>("/members/invite", {
            method: "POST",
            body: { name, email, jobTitle, role },
          });
          if (added.existing) toast.success(`${name} already has an account and is now in this team`);
          await refresh();
          return added;
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not add them");
          return null;
        }
      },
      setRole(memberId, role) {
        const name = data.everyone.find((m) => m.id === memberId)?.name;
        change(`/members/${memberId}/role`, "PATCH", { role }, `${name} is now ${role === "admin" ? "an admin" : `a ${role}`}`);
      },
      renameTeam(name) {
        change("/team", "PATCH", { name }, "Team renamed");
      },
      async sendMessage(chat, text, file, replyTo) {
        try {
          const uploaded = file ? await uploadFile(file) : null;
          await api("/messages", { method: "POST", body: { to: chat, text, fileId: uploaded?.id, replyTo } });
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The message could not be sent");
        }
        await refresh();
      },
      async editMessage(id, text) {
        try {
          await api(`/messages/${id}`, { method: "PATCH", body: { text } });
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The message could not be changed");
        }
        await refresh();
      },
      async deleteMessage(id) {
        try {
          await api(`/messages/${id}`, { method: "DELETE" });
          toast.success("Message deleted");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The message could not be deleted");
        }
        await refresh();
      },
      async sendGif(chat, gifId) {
        try {
          const saved = await api<{ id: number }>(`/gifs/${gifId}/save`, { method: "POST" });
          await api("/messages", { method: "POST", body: { to: chat, text: "", fileId: saved.id } });
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The GIF could not be sent");
        }
        await refresh();
      },
      setAvatar(photo) {
        return withProgress("Uploading photo…", "Profile photo updated", async () => {
          const uploaded = await uploadFile(photo);
          await api("/auth/me/avatar", { method: "POST", body: { fileId: uploaded.id } });
        });
      },
      saveNotifyPrefs(prefs) {
        // Show the switch flip at once; the reload confirms it.
        setData({ ...data, me: { ...data.me, notifyPrefs: prefs } });
        change("/auth/me/notifications", "PATCH", prefs, "Notification settings saved");
      },
      removeAvatar() {
        return withProgress("Removing photo…", "Profile photo removed", () =>
          api("/auth/me/avatar", { method: "DELETE" })
        );
      },
      markChatRead(chat) {
        const last = data.messages[chat]?.at(-1);
        if (!last || !data.unread[chat]) return;
        // Clear the badge at once; the reload confirms it.
        const { [chat]: cleared, ...rest } = data.unread;
        setData({ ...data, unread: rest, totalUnread: data.totalUnread - cleared });
        api("/messages/read", { method: "POST", body: { chat, messageId: last.id } }).catch(() => {});
      },
      markNoticesRead() {
        change("/notifications/read", "POST", undefined, "Notifications marked as read");
      },
      async saveProfile(profile) {
        try {
          await api("/auth/me", { method: "PATCH", body: profile });
          toast.success("Profile saved");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not save your profile");
        }
        await refresh();
      },
      async signOut() {
        await disablePush().catch(() => {}); // a signed-out browser must not keep getting notifications
        await api("/auth/logout", { method: "POST" }).catch(() => {});
        toast.success("Signed out");
        router.replace("/login");
      },
    };
  }, [data, error, typing, query, taskFocus, taskSpot, openLink, activeChat, refresh, router]);

  if (!store) {
    return (
      <p role="status" className="flex min-h-screen items-center justify-center text-muted-foreground">
        {error || "Loading…"}
      </p>
    );
  }
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}
