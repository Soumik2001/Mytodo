"use client";

import { useState } from "react";
import { Send, X } from "lucide-react";
import { MemberAvatar } from "@/components/bits";
import { Input } from "@/components/ui/input";
import type { Member } from "@/lib/data";

/**
 * The pop-up for a chat message that arrives while you are somewhere else in the app:
 * who sent it, where, what it says, and a box to answer without leaving the page.
 */
export function MessageToast({
  sender,
  name,
  where,
  text,
  onOpen,
  onReply,
  onDismiss,
}: {
  sender?: Pick<Member, "name" | "tint" | "online" | "avatar">;
  name: string;
  /** "Direct message" or the team's name. */
  where: string;
  text: string;
  onOpen: () => void;
  /** Sends the reply; resolves to false if it could not be sent. */
  onReply: (text: string) => Promise<boolean>;
  onDismiss: () => void;
}) {
  const [reply, setReply] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim() || state !== "idle") return;
    setState("sending");
    if (await onReply(reply.trim())) {
      setState("sent");
      setTimeout(onDismiss, 900);
    } else {
      setState("idle");
    }
  }

  return (
    <div className="w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg">
      <div className="flex items-start gap-3">
        <MemberAvatar member={sender ?? { name, tint: "bg-muted text-muted-foreground", online: false }} size="lg" />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left" title="Open this conversation">
          <span className="flex items-baseline gap-2">
            <span className="truncate font-semibold">{name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{where}</span>
          </span>
          <span className="mt-0.5 line-clamp-3 break-words">{text}</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-mt-1 -mr-1 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {state === "sent" ? (
        <p role="status" className="mt-3 font-medium text-primary">
          Reply sent
        </p>
      ) : (
        <form onSubmit={send} className="mt-3 flex items-center gap-2">
          <Input
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            aria-label={`Reply to ${name}`}
            placeholder="Reply"
            maxLength={5000}
            className="h-9"
          />
          <button
            type="submit"
            aria-label="Send reply"
            disabled={!reply.trim() || state === "sending"}
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
          >
            <Send className="size-4" />
          </button>
        </form>
      )}
    </div>
  );
}
