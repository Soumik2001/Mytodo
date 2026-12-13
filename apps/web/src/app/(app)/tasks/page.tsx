"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, Paperclip, X } from "lucide-react";
import { MemberAvatar, PageHeader, PriorityBadge, selectClass } from "@/components/bits";
import { NewTaskDialog } from "@/components/new-task-dialog";
import { TaskDialog } from "@/components/task-dialog";
import { cn } from "@/lib/utils";
import {
  dueLabel,
  focusLabels,
  inFocus,
  isOpen,
  overdueLabel,
  priorities,
  stageDot,
} from "@/lib/data";
import { useStore } from "@/lib/store";

export default function TasksPage() {
  const { tasks, stages, members, everyone, me, query, moveTask, taskFocus, setTaskFocus } = useStore();
  // The group a dashboard tile asked for. It is taken once when the board opens, then stays
  // highlighted until cleared, so coming back to the board later starts plain.
  const [focus, setFocus] = useState(taskFocus);
  const firstFocused = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setTaskFocus(null);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    firstFocused.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center", inline: "center" });
  }, [setTaskFocus]);
  const [member, setMember] = useState("all");
  const [priority, setPriority] = useState("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null); // id of the stage a card is being dragged over

  const q = query.trim().toLowerCase();
  const visible = tasks.filter(
    (t) =>
      (member === "all" || t.assignee === Number(member)) &&
      (priority === "all" || t.priority === priority) &&
      (!q || `${t.title} ${t.client}`.toLowerCase().includes(q))
  );
  const memberOf = (id: number) => everyone.find((m) => m.id === id)!;
  const selected = tasks.find((t) => t.id === openId);
  const focused = focus ? visible.filter((t) => inFocus(t, focus)) : [];

  return (
    <>
      <PageHeader
        title="Tasks"
        description={
          me.canManage
            ? "Drag a card to another column, or open it to edit it, comment or add files."
            : "These are the tasks assigned to you. Open one to see the details, comment, and add your finished work."
        }
      >
        {me.canManage && <NewTaskDialog />}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          hidden={!me.canManage}
          aria-label="Filter by member"
          value={member}
          onChange={(e) => setMember(e.target.value)}
          className={selectClass}
        >
          <option value="all">All members</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          className={selectClass}
        >
          <option value="all">All priorities</option>
          {priorities.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">
          {visible.length} of {tasks.length} tasks{q && `, matching “${query.trim()}”`}
        </span>
        {focus && (
          <span className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary-soft pr-1 pl-3 font-medium text-primary max-md:h-10">
            {focused.length} {focusLabels[focus]} highlighted
            <button
              type="button"
              onClick={() => setFocus(null)}
              aria-label="Clear the highlight"
              className="flex size-7 items-center justify-center rounded-md hover:bg-primary/10 max-md:size-9"
            >
              <X className="size-4" />
            </button>
          </span>
        )}
      </div>

      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
        {stages.map((s) => {
          const column = visible.filter((t) => t.stageId === s.id);
          return (
            <section
              key={s.id}
              aria-label={s.name}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(s.id);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => {
                moveTask(Number(e.dataTransfer.getData("text/plain")), s.id);
                setDragOver(null);
              }}
              className={cn(
                "flex w-72 shrink-0 snap-start flex-col rounded-xl border bg-muted/50 transition-colors",
                dragOver === s.id && "border-primary bg-primary-soft"
              )}
            >
              <h2 className="flex items-center gap-2 px-3 py-2.5 font-semibold">
                <span aria-hidden className={cn("size-2 rounded-full", stageDot(s))} />
                {s.name}
                <span className="font-normal text-muted-foreground">{column.length}</span>
              </h2>
              <ul className="flex min-h-24 flex-col gap-2 px-2 pb-2">
                {column.map((t) => (
                  <li key={t.id}>
                    <button
                      ref={t.id === focused[0]?.id ? firstFocused : undefined}
                      type="button"
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", String(t.id))}
                      onClick={() => setOpenId(t.id)}
                      className={cn(
                        "w-full rounded-lg border bg-card p-3 text-left shadow-xs transition-shadow hover:shadow-md",
                        focus && inFocus(t, focus) && "border-primary bg-primary-soft ring-1 ring-primary"
                      )}
                    >
                      <span className="block font-medium">{t.title}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{t.client}</span>
                      <span className="mt-3 flex items-center gap-2">
                        <PriorityBadge priority={t.priority} />
                        <span
                          className={cn(
                            "text-xs text-muted-foreground",
                            isOpen(t.kind) && t.due < 0 && "font-medium text-destructive"
                          )}
                        >
                          {isOpen(t.kind) && t.due < 0 ? overdueLabel(t.due) : dueLabel(t.due)}
                        </span>
                        {t.files.length > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 text-xs text-muted-foreground"
                            title={`${t.files.length} attached`}
                          >
                            <Paperclip className="size-3.5" />
                            {t.files.length}
                          </span>
                        )}
                        {t.comments.length > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 text-xs text-muted-foreground"
                            title={`${t.comments.length} ${t.comments.length === 1 ? "comment" : "comments"}`}
                          >
                            <MessageSquare className="size-3.5" />
                            {t.comments.length}
                          </span>
                        )}
                        <span className="ml-auto" title={memberOf(t.assignee).name}>
                          <MemberAvatar member={memberOf(t.assignee)} size="sm" />
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
                {column.length === 0 && (
                  <li className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                    No tasks
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>

      {selected && <TaskDialog task={selected} onClose={() => setOpenId(null)} />}
    </>
  );
}
