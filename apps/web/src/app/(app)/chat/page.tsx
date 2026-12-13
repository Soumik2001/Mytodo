"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  File as FileIcon,
  Ban,
  Paperclip,
  Pencil,
  Reply,
  Send,
  Smile,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Attachment } from "@/components/attachment";
import { MemberAvatar, Panel } from "@/components/bits";
import { ChatPicker, type PickerMode } from "@/components/chat-pickers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatSize, type ChatKey, type Message } from "@/lib/data";
import { isOnlyEmoji } from "@/lib/emoji";
import { mentionAt, withMentions } from "@/lib/mentions";
import { useStore } from "@/lib/store";

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot size-1.5 rounded-full bg-current" />
      ))}
    </span>
  );
}

/** One of the small round buttons beside a message. */
function MessageAction({
  label,
  title,
  onClick,
  children,
}: {
  label: string;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={title}
      className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}

export default function ChatPage() {
  const {
    everyone,
    messages,
    me,
    activeChat,
    setActiveChat,
    sendMessage,
    sendGif,
    editMessage,
    deleteMessage,
    typing,
    sendTyping,
    unread,
    markChatRead,
  } = useStore();
  const [picker, setPicker] = useState<PickerMode | null>(null); // the emoji and GIF popup above the message box
  const closePicker = useCallback(() => setPicker(null), []);
  const messageInput = useRef<HTMLInputElement>(null);
  const [threadOpen, setThreadOpen] = useState(false); // mobile shows one pane at a time
  const [draft, setDraft] = useState("");
  // The message being answered, with the conversation it belongs to so it cannot leak into another.
  const [reply, setReply] = useState<{
    chat: ChatKey;
    message: Message;
  } | null>(null);
  // One of your own messages being changed, and one waiting for "Delete?" to be answered.
  const [edit, setEdit] = useState<{ chat: ChatKey; message: Message } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null); // a quoted message that was just jumped to
  // For choosing someone after typing "@": where the cursor is, which name is lit, and an "@"
  // whose list was closed with Escape.
  const [caret, setCaret] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionClosed, setMentionClosed] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [dropping, setDropping] = useState(false); // a file is being dragged over the conversation
  // File chosen but not sent yet, with a local preview address when it is a picture.
  const [pendingFile, setPendingFile] = useState<{
    file: File;
    preview: string | null;
  } | null>(null);
  const pending = pendingFile?.file ?? null;
  const pendingPreview = pendingFile?.preview ?? null;
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  // Anyone in the team can be messaged, managers included, except yourself.
  const people = everyone.filter(
    (m) => !m.invited && !m.removed && m.id !== me.id,
  );
  const partner =
    activeChat === "team" ? null : people.find((m) => m.id === activeChat);
  const thread = messages[activeChat] ?? [];
  const typingHere = typing?.chat === activeChat ? typing : null;
  const editing = edit?.chat === activeChat ? edit.message : null;
  const replyingTo =
    !editing && reply?.chat === activeChat ? reply.message : null;
  const nameOf = (msg: Message) =>
    msg.from === "me"
      ? "You"
      : (everyone.find((m) => m.id === msg.from)?.name ?? "Someone");
  const snippet = (msg: Message) =>
    msg.deleted
      ? "This message was deleted"
      : msg.text || `File: ${msg.file?.name ?? msg.lostFileName ?? ""}`;

  // Mentions work in the team chat only: a 1:1 chat has nobody else to call.
  const mention = activeChat === "team" ? mentionAt(draft, caret) : null;
  const mentionChoices =
    mention && mention.start !== mentionClosed
      ? people
          .filter(
            (m) =>
              m.name
                .toLowerCase()
                .split(" ")
                .some((w) => w.startsWith(mention.query)) ||
              m.name.toLowerCase().startsWith(mention.query),
          )
          .slice(0, 6)
      : [];
  const mentionLit = Math.min(mentionIndex, mentionChoices.length - 1);

  function pickMention(name: string) {
    if (!mention) return;
    const before = draft.slice(0, mention.start) + `@${name} `;
    setDraft(before + draft.slice(caret));
    setCaret(before.length);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      messageInput.current?.focus();
      messageInput.current?.setSelectionRange(before.length, before.length);
    });
  }

  function startEdit(message: Message) {
    setEdit({ chat: activeChat, message });
    setReply(null);
    setPending(null);
    setDeleting(null);
    setDraft(message.text);
    requestAnimationFrame(() => {
      messageInput.current?.focus();
      messageInput.current?.setSelectionRange(
        message.text.length,
        message.text.length,
      );
    });
  }

  function stopEdit() {
    setEdit(null);
    setDraft("");
  }

  function replyTo(message: Message) {
    if (message.deleted) return; // nothing left to answer
    window.getSelection()?.removeAllRanges(); // a double click also selects a word
    if (editing) stopEdit();
    setReply({ chat: activeChat, message });
    messageInput.current?.focus();
  }

  function jumpTo(id: number) {
    document
      .getElementById(`msg-${id}`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
    setFlash(id);
    setTimeout(() => setFlash((now) => (now === id ? null : now)), 1600);
  }

  function setPending(file: File | null) {
    if (pendingFile?.preview) URL.revokeObjectURL(pendingFile.preview);
    setPendingFile(
      file
        ? {
            file,
            preview: file.type.startsWith("image/")
              ? URL.createObjectURL(file)
              : null,
          }
        : null,
    );
  }

  // One file per message, whether it was picked, dropped or pasted.
  function attach(files: FileList | null | undefined) {
    if (!files?.length) return;
    setPending(files[0]);
    if (files.length > 1)
      toast.info(
        "Only the first file was attached. Send the others one at a time.",
      );
  }

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [thread.length, activeChat, typingHere]);

  // The open conversation counts as read while this tab is in front. On a phone only one pane
  // shows at a time, so it must be the conversation pane.
  const unreadHere = unread[activeChat] ?? 0;
  useEffect(() => {
    const markIfLooking = () => {
      const paneShown =
        threadOpen || window.matchMedia("(min-width: 768px)").matches;
      if (unreadHere > 0 && paneShown && !document.hidden)
        markChatRead(activeChat);
    };
    markIfLooking();
    document.addEventListener("visibilitychange", markIfLooking);
    return () =>
      document.removeEventListener("visibilitychange", markIfLooking);
  }, [unreadHere, activeChat, threadOpen, markChatRead]);

  // Puts an emoji where the cursor is, and keeps the cursor after it so several can be added in a row.
  function insertEmoji(emoji: string) {
    const el = messageInput.current;
    const at = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? at;
    setDraft(draft.slice(0, at) + emoji + draft.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + emoji.length, at + emoji.length);
    });
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setPicker(null);
    if (editing) {
      // A message with a file may be left with no caption; one without needs some text.
      if ((!draft.trim() && !editing.file) || sending) return;
      setSending(true);
      if (draft.trim() !== editing.text)
        await editMessage(editing.id, draft.trim());
      stopEdit();
      setSending(false);
      return;
    }
    if ((!draft.trim() && !pending) || sending) return;
    setSending(true);
    await sendMessage(
      activeChat,
      draft.trim(),
      pending ?? undefined,
      replyingTo?.id,
    );
    setDraft("");
    setReply(null);
    setPending(null);
    setSending(false);
  }

  // The message a reply answers, shown at the top of its bubble. Clicking it jumps to the original.
  const quoted = (msg: Message) => {
    if (!msg.replyTo) return null;
    const original = thread.find((m) => m.id === msg.replyTo);
    const mine = msg.from === "me";
    return (
      <button
        type="button"
        disabled={!original}
        onClick={() => original && jumpTo(original.id)}
        className={cn(
          "mb-1 block w-full rounded-lg border-l-4 px-2 py-1 text-left text-xs",
          msg.file && "mx-0",
          mine
            ? "border-primary-foreground/70 bg-black/15"
            : "border-primary bg-background/60",
        )}
      >
        <span className="block font-semibold">
          {original ? nameOf(original) : "Message"}
        </span>
        <span className="line-clamp-2 break-words opacity-80">
          {original ? snippet(original) : "This message is no longer available"}
        </span>
      </button>
    );
  };

  const lastOf = (key: ChatKey) => (messages[key] ?? []).at(-1);
  const preview = (key: ChatKey) => {
    const last = lastOf(key);
    if (!last) return "No messages yet";
    if (last.deleted) return "Message deleted";
    return last.text || `File: ${last.file?.name ?? last.lostFileName}`;
  };
  const hasFiles = (e: React.DragEvent) =>
    e.dataTransfer.types.includes("Files");

  return (
    <Panel className="grid h-[calc(100dvh-11.5rem)] grid-cols-[minmax(0,1fr)] overflow-hidden md:h-[calc(100dvh-7.5rem)] md:grid-cols-[18rem_minmax(0,1fr)]">
      <div
        className={cn(
          "flex min-h-0 flex-col md:border-r",
          threadOpen && "max-md:hidden",
        )}
      >
        <h1 className="border-b px-4 py-3 text-base font-semibold">Chat</h1>
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          {(["team", ...people.map((m) => m.id)] as ChatKey[]).map((key) => {
            const m = key === "team" ? null : people.find((p) => p.id === key)!;
            const count = unread[key] ?? 0;
            const someoneTyping = typing?.chat === key;
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveChat(key);
                    setThreadOpen(true);
                  }}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted",
                    activeChat === key &&
                      "bg-primary-soft hover:bg-primary-soft",
                  )}
                >
                  {m ? (
                    <MemberAvatar member={m} size="lg" showStatus />
                  ) : (
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Users className="size-4" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          "truncate font-medium",
                          count > 0 && "font-semibold",
                        )}
                      >
                        {m ? m.name : me.teamName}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-xs text-muted-foreground",
                          count > 0 && "font-medium text-primary",
                        )}
                      >
                        {lastOf(key)?.time}
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "truncate text-xs text-muted-foreground",
                          count > 0 && "font-medium text-foreground",
                          someoneTyping && "font-medium text-primary",
                        )}
                      >
                        {someoneTyping
                          ? m
                            ? "typing…"
                            : `${typing.name.split(" ")[0]} is typing…`
                          : preview(key)}
                      </span>
                      {count > 0 && (
                        <span
                          aria-label={`${count} unread`}
                          className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground"
                        >
                          {count}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div
        className={cn(
          "relative flex min-h-0 flex-col",
          !threadOpen && "max-md:hidden",
        )}
        onDragEnter={(e) => hasFiles(e) && setDropping(true)}
        onDragOver={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault(); // without this the browser opens the file instead of dropping it here
          e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node))
            setDropping(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropping(false);
          attach(e.dataTransfer.files);
        }}
      >
        {dropping && (
          <div className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-primary-soft/95 text-primary">
            <Upload className="size-8" />
            <p className="font-semibold">Drop the file to attach it</p>
          </div>
        )}

        <div className="flex items-center gap-3 border-b px-4 py-2.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-10 md:hidden"
            aria-label="Back to conversations"
            onClick={() => setThreadOpen(false)}
          >
            <ArrowLeft />
          </Button>
          <div className="min-w-0">
            <p className="truncate font-semibold">
              {partner ? partner.name : me.teamName}
            </p>
            {/* Like a messaging app: the status line turns into "typing…" while they type. */}
            <p
              role="status"
              className={cn(
                "truncate text-xs text-muted-foreground",
                typingHere && "font-medium text-primary",
              )}
            >
              {typingHere
                ? partner
                  ? "typing…"
                  : `${typingHere.name} is typing…`
                : partner
                  ? partner.seen
                  : `${people.length} members, ${people.filter((m) => m.online).length} online`}
            </p>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {thread.length === 0 && !typingHere && (
            <p className="m-auto text-muted-foreground">
              No messages yet. Say hello to{" "}
              {partner?.name.split(" ")[0] ?? "the team"}.
            </p>
          )}
          {thread.map((msg) => {
            const mine = msg.from === "me";
            const sender = mine
              ? null
              : everyone.find((m) => m.id === msg.from);
            return (
              <div
                key={msg.id}
                id={`msg-${msg.id}`}
                className={cn(
                  "group flex max-w-[80%] items-start gap-2 rounded-2xl transition-colors duration-700",
                  mine && "flex-row-reverse self-end",
                  flash === msg.id && "bg-primary-soft",
                )}
              >
                {sender && <MemberAvatar member={sender} size="sm" />}
                <div
                  className="min-w-0"
                  // Double click (double tap on a phone) answers this message.
                  onDoubleClick={() => replyTo(msg)}
                  title={msg.deleted ? undefined : "Double click to reply"}
                >
                  {sender && activeChat === "team" && (
                    <p className="mb-0.5 text-xs text-muted-foreground">
                      {sender.name}
                    </p>
                  )}
                  <div
                    className={cn(
                      "rounded-2xl",
                      // A file sits close to the bubble's edge, like a photo in a messaging app.
                      msg.file ? "p-1" : "px-3 py-2",
                      mine
                        ? "rounded-br-sm bg-primary text-primary-foreground"
                        : "rounded-bl-sm bg-muted",
                    )}
                  >
                    {msg.deleted && (
                      <p className="flex items-center gap-1.5 italic opacity-70">
                        <Ban className="size-3.5 shrink-0" />
                        {mine
                          ? "You deleted this message"
                          : "This message was deleted"}
                      </p>
                    )}
                    {!msg.deleted && quoted(msg)}
                    {msg.file && <Attachment file={msg.file} />}
                    {msg.lostFileName && (
                      <p className="flex items-center gap-2 font-medium">
                        <FileIcon className="size-4 shrink-0" />
                        {msg.lostFileName} (file not stored)
                      </p>
                    )}
                    {msg.text && (
                      <p
                        className={cn(
                          "break-words",
                          msg.file && "px-2 pt-1.5 pb-1",
                          // A message that is only emoji is shown large, as messaging apps do.
                          !msg.file &&
                            isOnlyEmoji(msg.text) &&
                            "text-3xl leading-tight",
                        )}
                      >
                        {withMentions(
                          msg.text,
                          everyone
                            .filter((m) => msg.mentions.includes(m.id))
                            .map((m) => m.name),
                          mine
                            ? "font-semibold underline underline-offset-2"
                            : "font-semibold text-primary",
                        )}
                      </p>
                    )}
                  </div>
                  <p
                    className={cn(
                      "mt-0.5 text-xs text-muted-foreground",
                      mine && "text-right",
                    )}
                  >
                    {msg.edited && !msg.deleted && "edited · "}
                    {msg.time}
                  </p>
                </div>
                {/* Shown on hover, and always (faintly) on a touch screen, which has no hover. */}
                {!msg.deleted &&
                  (deleting === msg.id ? (
                    <div className="mt-1 flex shrink-0 items-center gap-1 text-xs">
                      <span className="font-medium">Delete for everyone?</span>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          setDeleting(null);
                          if (editing?.id === msg.id) stopEdit();
                          if (reply?.message.id === msg.id) setReply(null);
                          deleteMessage(msg.id);
                        }}
                      >
                        Delete
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDeleting(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-1 flex shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-60">
                      <MessageAction
                        label={`Reply to ${nameOf(msg)}`}
                        title="Reply"
                        onClick={() => replyTo(msg)}
                      >
                        <Reply className="size-4" />
                      </MessageAction>
                      {/* Only your own messages can be changed or deleted. */}
                      {mine && (
                        <>
                          <MessageAction
                            label="Edit this message"
                            title="Edit"
                            onClick={() => startEdit(msg)}
                          >
                            <Pencil className="size-4" />
                          </MessageAction>
                          <MessageAction
                            label="Delete this message"
                            title="Delete"
                            onClick={() => setDeleting(msg.id)}
                          >
                            <Trash2 className="size-4" />
                          </MessageAction>
                        </>
                      )}
                    </div>
                  ))}
              </div>
            );
          })}
          {typingHere && (
            <div className="flex gap-2">
              {(() => {
                const typist = people.find((m) => m.name === typingHere.name);
                return typist ? (
                  <MemberAvatar member={typist} size="sm" />
                ) : null;
              })()}
              <div className="rounded-2xl rounded-bl-sm bg-muted px-3.5 py-3 text-muted-foreground">
                <TypingDots />
              </div>
            </div>
          )}
          <div ref={bottom} />
        </div>

        {pending && (
          <div className="flex items-center gap-3 border-t bg-muted/50 px-4 py-2">
            {pendingPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={pendingPreview}
                alt=""
                className="size-12 rounded-md object-cover"
              />
            ) : (
              <span className="flex size-12 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <FileIcon className="size-5" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{pending.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatSize(pending.size)}, ready to send. Add a caption if you
                like.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10"
              aria-label="Remove the attached file"
              onClick={() => setPending(null)}
            >
              <X />
            </Button>
          </div>
        )}

        <div className="relative">
          {mentionChoices.length > 0 && (
            <ul
              role="listbox"
              aria-label="Mention someone"
              className="absolute bottom-full left-2 z-20 mb-2 w-64 max-w-[calc(100%-1rem)] overflow-hidden rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
            >
              {mentionChoices.map((m, i) => (
                <li key={m.id} role="option" aria-selected={i === mentionLit}>
                  <button
                    type="button"
                    // mousedown, not click, so the message box keeps the cursor
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickMention(m.name);
                    }}
                    onMouseEnter={() => setMentionIndex(i)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left",
                      i === mentionLit && "bg-muted",
                    )}
                  >
                    <MemberAvatar member={m} size="sm" />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {m.name}
                    </span>
                    {m.online && (
                      <span className="text-xs text-muted-foreground">
                        online
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {picker && (
            <ChatPicker
              mode={picker}
              onMode={setPicker}
              onEmoji={insertEmoji}
              onGif={(gif) => {
                setPicker(null);
                sendGif(activeChat, gif.id);
              }}
              onClose={closePicker}
            />
          )}
          {editing && (
            <div className="flex items-center gap-3 border-t bg-muted/50 px-4 py-2">
              <Pencil className="size-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1 border-l-2 border-primary pl-2">
                <p className="text-xs font-semibold text-primary">
                  Editing your message
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {snippet(editing)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label="Cancel editing"
                onClick={stopEdit}
              >
                <X />
              </Button>
            </div>
          )}
          {replyingTo && (
            <div className="flex items-center gap-3 border-t bg-muted/50 px-4 py-2">
              <Reply className="size-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1 border-l-2 border-primary pl-2">
                <p className="text-xs font-semibold text-primary">
                  Replying to {nameOf(replyingTo)}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {snippet(replyingTo)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label="Cancel the reply"
                onClick={() => setReply(null)}
              >
                <X />
              </Button>
            </div>
          )}

          <form
            onSubmit={send}
            className="flex items-center gap-1 border-t p-3 sm:gap-2"
          >
            <input
              ref={fileInput}
              type="file"
              className="hidden"
              onChange={(e) => {
                attach(e.target.files);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10"
              aria-label="Attach a file"
              disabled={!!editing} // editing changes the text only
              title="Attach a file. You can also drag one in, or paste a picture."
              onClick={() => fileInput.current?.click()}
            >
              <Paperclip />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn("size-10", picker && "bg-muted")}
              aria-label="Emoji and GIFs"
              aria-expanded={!!picker}
              data-picker-toggle
              onClick={() => setPicker(picker ? null : "emoji")}
            >
              <Smile />
            </Button>
            <Input
              ref={messageInput}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setCaret(e.target.selectionStart ?? e.target.value.length);
                setMentionIndex(0);
                sendTyping(activeChat);
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
              onKeyDown={(e) => {
                if (mentionChoices.length > 0) {
                  // While the list of names is open, the arrow keys, Enter and Tab belong to it.
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    setMentionIndex(
                      (mentionLit + step + mentionChoices.length) %
                        mentionChoices.length,
                    );
                  } else if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    pickMention(mentionChoices[mentionLit].name);
                  } else if (e.key === "Escape") {
                    e.stopPropagation();
                    setMentionClosed(mention!.start);
                  }
                } else if (e.key === "Escape" && editing) {
                  stopEdit();
                } else if (e.key === "Escape" && replyingTo) {
                  setReply(null);
                }
              }}
              onPaste={(e) => {
                // A copied screenshot or file is attached; pasted text goes into the box as usual.
                if (e.clipboardData.files.length > 0) {
                  e.preventDefault();
                  attach(e.clipboardData.files);
                }
              }}
              aria-label="Message"
              placeholder={
                pending
                  ? "Add a caption"
                  : replyingTo
                    ? "Write a reply"
                    : "Write a message"
              }
              className="h-10"
            />
            <Button
              type="submit"
              size="icon"
              className="size-10"
              aria-label={editing ? "Save the change" : "Send"}
              disabled={
                (editing
                  ? !draft.trim() && !editing.file
                  : !draft.trim() && !pending) || sending
              }
            >
              <Send />
            </Button>
          </form>
        </div>
      </div>
    </Panel>
  );
}
