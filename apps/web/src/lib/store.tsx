"use client";

// App state for every page, loaded from the API. Each change is sent to the API and the
// data is then reloaded, so what you see is what is stored in MySQL.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { toast } from "sonner";
import { api, ApiError, uploadFile } from "@/lib/api";
import { disablePush, notifyInBackground } from "@/lib/push";
import {
  apiOrigin,
  dateInDays,
  daysUntil,
  fileUrl,
  statuses,
  timeAgo,
  tintFor,
  type Activity,
  type ChatKey,
  type FileInfo,
  type Me,
  type Member,
  type NotifyPrefs,
  type Role,
  type Message,
  type Notice,
  type Priority,
  type Status,
  type Task,
} from "@/lib/data";

type Data = {
  me: Me;
  tasks: Task[];
  /** The whole team, managers and the signed-in user included. Use it to look a person up by id. */
  everyone: Member[];
  /** The people tasks are assigned to: everyone whose role is member. */
  members: Member[];
  activity: Activity[];
  notices: Notice[];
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
  activeChat: ChatKey;
  setActiveChat: (chat: ChatKey) => void;
  moveTask: (id: number, status: Status) => void;
  addTask: (task: Omit<Task, "id" | "status" | "waiting" | "files">, files: File[]) => void;
  inviteMember: (name: string, email: string, jobTitle: string, role: Role) => void;
  setRole: (memberId: number, role: Role) => void;
  renameTeam: (name: string) => void;
  sendMessage: (chat: ChatKey, text: string, file?: File) => Promise<void>;
  setAvatar: (photo: File) => Promise<void>;
  removeAvatar: () => Promise<void>;
  saveNotifyPrefs: (prefs: NotifyPrefs) => void;
  markNoticesRead: () => void;
  /** Call when the user is looking at a conversation: clears its unread count. */
  markChatRead: (chat: ChatKey) => void;
  saveProfile: (profile: Pick<Me, "name" | "jobTitle" | "phone" | "bio">) => Promise<void>;
  signOut: () => void;
};

type MessageEvent = {
  senderId: number;
  senderName: string;
  recipientId: number | null;
  text: string;
  fileName: string | null;
};

// Shapes the API returns.
type ApiTask = {
  id: number;
  title: string;
  client: string;
  status: Status;
  priority: Priority;
  assignee: number;
  dueDate: string;
  submittedAt: string | null;
  files: FileInfo[];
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
  createdAt: string;
};

async function load(): Promise<Data> {
  const apiMe = await api<Me & { avatarFileId: number | null }>("/auth/me");
  const me: Me = {
    ...apiMe,
    avatar: apiMe.avatarFileId ? fileUrl(apiMe.avatarFileId) : undefined,
    canManage: apiMe.role !== "member",
  };
  const [tasks, team, activity, notices, messages, read] = await Promise.all([
    api<ApiTask[]>("/tasks"),
    api<ApiMember[]>("/members"),
    api<ApiActivity[]>("/activity"),
    api<ApiNotice[]>("/notifications"),
    api<ApiMessage[]>("/messages"),
    api<{ floor: number; reads: Record<string, number> }>("/messages/reads"),
  ]);

  const threads: Record<string, Message[]> = {};
  const unread: Record<string, number> = {};
  for (const m of messages) {
    const key = m.recipientId === null ? "team" : m.senderId === me.id ? m.recipientId : m.senderId;
    // Unread: from someone else, and newer than what this user has read in that conversation.
    if (m.senderId !== me.id && m.id > Math.max(read.floor, read.reads[key] ?? 0)) {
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
    });
  }

  return {
    me,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      client: t.client,
      status: t.status,
      priority: t.priority,
      assignee: t.assignee,
      due: daysUntil(t.dueDate),
      waiting: t.submittedAt
        ? Math.floor((Date.now() - new Date(t.submittedAt).getTime()) / 3_600_000)
        : undefined,
      files: t.files,
    })),
    ...splitTeam(team.map((m) => {
      const online = m.online;
      return {
        id: m.id,
        name: m.name,
        email: m.email,
        role: m.jobTitle,
        online,
        seen: m.invited
          ? "Invite sent"
          : online
            ? "Online"
            : m.lastSeenAt
              ? `Last seen ${timeAgo(m.lastSeenAt).toLowerCase()}`
              : "Never signed in",
        tint: tintFor(m.id),
        avatar: m.avatarFileId ? fileUrl(m.avatarFileId) : undefined,
        invited: !!m.invited,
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
  return { everyone, members: everyone.filter((m) => !m.isManager) };
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [activeChat, setActiveChat] = useState<ChatKey>("team");

  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setError("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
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
  const prefsRef = useRef<NotifyPrefs>({ review: true, tasks: true, direct: true, team: true });
  const notifyPrefs = data?.me.notifyPrefs;
  useEffect(() => {
    viewRef.current = { pathname, activeChat };
    if (notifyPrefs) prefsRef.current = notifyPrefs;
  }, [pathname, activeChat, notifyPrefs]);

  // The unread count goes in the browser tab title, so it shows while another tab is in front.
  const totalUnread = data?.totalUnread ?? 0;
  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) Mytodo` : "Mytodo";
  }, [totalUnread]);

  const myId = data?.me.id;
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
      if (await notifyInBackground("Mytodo", n.text, n.href)) return;
      toast(n.text, { action: { label: "Open", onClick: () => router.push(n.href) } });
    });
    socket.on("message", async (m: MessageEvent) => {
      setTyping(null);
      refresh();
      if (m.senderId === myId) return;
      const chat: ChatKey = m.recipientId === null ? "team" : m.senderId;
      if (!prefsRef.current[chat === "team" ? "team" : "direct"]) return; // switched off in Settings
      if (await notifyInBackground(m.senderName, m.text || `Sent a file: ${m.fileName}`, "/chat")) return;
      const view = viewRef.current;
      if (view.pathname === "/chat" && view.activeChat === chat) return; // already reading it
      toast(`${m.senderName}: ${m.text || m.fileName}`, {
        action: {
          label: "Reply",
          onClick: () => {
            setActiveChat(chat);
            router.push("/chat");
          },
        },
      });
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
  }, [myId, refresh, router]);

  const store = useMemo<Store | null>(() => {
    if (!data) return null;

    // Send a change, say what happened in a toast, then reload so the page shows what the database holds.
    const change = async (path: string, method: "POST" | "PATCH", body: unknown, done?: string) => {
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
      clients: [...new Set(["Internal", ...data.tasks.map((t) => t.client).filter(Boolean)])],
      error,
      reload: refresh,
      typing,
      sendTyping,
      query,
      setQuery,
      activeChat,
      setActiveChat,
      moveTask(id, status) {
        const task = data.tasks.find((t) => t.id === id);
        if (!task || task.status === status) return;
        // Show the move at once; the reload confirms or reverts it.
        setData({ ...data, tasks: data.tasks.map((t) => (t.id === id ? { ...t, status } : t)) });
        const label = statuses.find((s) => s.key === status)!.label;
        change(`/tasks/${id}`, "PATCH", { status }, `“${task.title}” moved to ${label}`);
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
      inviteMember(name, email, jobTitle, role) {
        change("/members/invite", "POST", { name, email, jobTitle, role }, `${name} was added to the team`);
      },
      setRole(memberId, role) {
        const name = data.everyone.find((m) => m.id === memberId)?.name;
        change(`/members/${memberId}/role`, "PATCH", { role }, `${name} is now ${role === "admin" ? "an admin" : `a ${role}`}`);
      },
      renameTeam(name) {
        change("/team", "PATCH", { name }, "Team renamed");
      },
      async sendMessage(chat, text, file) {
        try {
          const uploaded = file ? await uploadFile(file) : null;
          await api("/messages", { method: "POST", body: { to: chat, text, fileId: uploaded?.id } });
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The message could not be sent");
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
  }, [data, error, typing, query, activeChat, refresh, router]);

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
