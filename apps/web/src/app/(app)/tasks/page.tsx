"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Trash2,
  Columns3,
  List,
  MessageSquare,
  Paperclip,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  MemberAvatar,
  PageHeader,
  PriorityBadge,
  selectClass,
} from "@/components/bits";
import { NewTaskDialog } from "@/components/new-task-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TaskDialog } from "@/components/task-dialog";
import { cn } from "@/lib/utils";
import {
  ARCHIVE_DAYS,
  deleteLabel,
  dueLabel,
  focusLabels,
  inFocus,
  isOpen,
  overdueLabel,
  priorities,
  stageDot,
} from "@/lib/data";
import { useStore } from "@/lib/store";

// Board or list: the choice is remembered in this browser.
type View = "board" | "list";
const VIEW_KEY = "mytodo-task-view";
const viewChanged = "mytodo-task-view-changed";
function subscribeToView(onChange: () => void) {
  window.addEventListener(viewChanged, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(viewChanged, onChange);
    window.removeEventListener("storage", onChange);
  };
}
const readView = (): View =>
  localStorage.getItem(VIEW_KEY) === "list" ? "list" : "board";
function saveView(view: View) {
  localStorage.setItem(VIEW_KEY, view);
  window.dispatchEvent(new Event(viewChanged));
}

export default function TasksPage() {
  const {
    tasks,
    stages,
    members,
    everyone,
    me,
    query,
    moveTask,
    deleteAllTasks,
    taskFocus,
    setTaskFocus,
    taskSpot,
    setTaskSpot,
  } = useStore();
  // A notification was opened: bring its task into view and keep it lit for a few seconds.
  useEffect(() => {
    if (taskSpot === null) return;
    const card = document.getElementById(`task-${taskSpot}`);
    if (card) {
      const reduce = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      card.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "center",
        inline: "center",
      });
    } else {
      toast.info(
        "That task is not on the board any more, or a filter is hiding it.",
      );
    }
    const timer = setTimeout(() => setTaskSpot(null), 5000);
    return () => clearTimeout(timer);
  }, [taskSpot, setTaskSpot]);
  // The group a dashboard tile asked for. It is taken once when the board opens, then stays
  // highlighted until cleared, so coming back to the board later starts plain.
  const [focus, setFocus] = useState(taskFocus);
  const firstFocused = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setTaskFocus(null);
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    firstFocused.current?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "center",
      inline: "center",
    });
  }, [setTaskFocus]);
  const view = useSyncExternalStore(
    subscribeToView,
    readView,
    () => "board" as View,
  );
  const [member, setMember] = useState("all");
  const [priority, setPriority] = useState("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [confirmAll, setConfirmAll] = useState(false); // the "Delete all tasks?" question
  const [dragOver, setDragOver] = useState<number | null>(null); // id of the stage a card is being dragged over

  const q = query.trim().toLowerCase();
  const visible = tasks.filter(
    (t) =>
      (member === "all" || t.assignee === Number(member)) &&
      (priority === "all" || t.priority === priority) &&
      (!q || `${t.title} ${t.client}`.toLowerCase().includes(q)),
  );
  const memberOf = (id: number) => everyone.find((m) => m.id === id)!;
  const selected = tasks.find((t) => t.id === openId);
  // For the list: unfinished work first, then by due date (overdue at the top), then by priority.
  const rank = (p: string) => priorities.findIndex((x) => x.key === p);
  const listed = [...visible].sort(
    (a, b) =>
      Number(!isOpen(a.kind)) - Number(!isOpen(b.kind)) ||
      a.due - b.due ||
      rank(a.priority) - rank(b.priority),
  );
  const focused = focus
    ? (view === "list" ? listed : visible).filter((t) => inFocus(t, focus))
    : [];

  return (
    <>
      <PageHeader
        title="Tasks"
        description={
          me.canManage
            ? view === "board"
              ? "Drag a card to another column, or open it to edit it, comment or add files."
              : "Every task in one list, most urgent first. Open one to edit it, comment or add files."
            : "These are the tasks assigned to you. Open one to see the details, comment, and add your finished work."
        }
      >
        {me.canManage && (
          <>
            <NewTaskDialog />
            <Button
              variant="outline"
              className="h-9 text-destructive hover:bg-destructive/10 hover:text-destructive max-md:h-10"
              disabled={tasks.length === 0}
              onClick={() => setConfirmAll(true)}
            >
              <Trash2 />
              Delete all tasks
            </Button>
          </>
        )}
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
          {visible.length} of {tasks.length} tasks
          {q && `, matching “${query.trim()}”`}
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
        <div
          role="group"
          aria-label="How to show the tasks"
          className="ml-auto inline-flex rounded-lg border bg-card p-0.5"
        >
          {(
            [
              ["board", "Board", Columns3],
              ["list", "List", List],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => saveView(key)}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-md px-3 font-medium text-muted-foreground transition-colors hover:text-foreground max-md:h-9",
                view === key &&
                  "bg-primary-soft text-primary hover:text-primary",
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "list" && (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
          <table className="w-full min-w-[640px] text-left">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Task</th>
                <th className="px-3 py-2.5 font-medium">Stage</th>
                <th className="px-3 py-2.5 font-medium">Priority</th>
                <th className="px-3 py-2.5 font-medium">Due</th>
                {me.canManage && (
                  <th className="px-3 py-2.5 font-medium">Assigned to</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {listed.map((t) => {
                const stage = stages.find((s) => s.id === t.stageId);
                const late = isOpen(t.kind) && t.due < 0;
                return (
                  <tr
                    key={t.id}
                    id={`task-${t.id}`}
                    className={cn(
                      "transition-colors duration-700 hover:bg-muted/50",
                      t.id === taskSpot &&
                        "bg-primary-soft hover:bg-primary-soft",
                      focus &&
                        inFocus(t, focus) &&
                        "bg-primary-soft hover:bg-primary-soft",
                      !isOpen(t.kind) && "text-muted-foreground",
                    )}
                  >
                    <td className="px-4 py-2.5">
                      <button
                        ref={t.id === focused[0]?.id ? firstFocused : undefined}
                        type="button"
                        onClick={() => setOpenId(t.id)}
                        className="block w-full text-left"
                      >
                        <span className="flex items-center gap-2 font-medium text-foreground">
                          {t.title}
                          {t.files.length > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 text-xs font-normal text-muted-foreground"
                              title={`${t.files.length} attached`}
                            >
                              <Paperclip className="size-3.5" />
                              {t.files.length}
                            </span>
                          )}
                          {t.comments.length > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 text-xs font-normal text-muted-foreground"
                              title={`${t.comments.length} ${t.comments.length === 1 ? "comment" : "comments"}`}
                            >
                              <MessageSquare className="size-3.5" />
                              {t.comments.length}
                            </span>
                          )}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {t.client || "Internal"}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      {/* The list has no columns to drag between, so the stage is changed here. */}
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            stage && stageDot(stage),
                          )}
                        />
                        <select
                          aria-label={`Stage of ${t.title}`}
                          value={t.stageId}
                          onChange={(e) =>
                            moveTask(t.id, Number(e.target.value))
                          }
                          className={cn(
                            selectClass,
                            "h-8 max-w-44 text-foreground",
                          )}
                        >
                          {stages.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5 whitespace-nowrap",
                        late && "font-medium text-destructive",
                      )}
                    >
                      {t.deleteIn !== undefined
                        ? deleteLabel(t.deleteIn)
                        : late
                          ? overdueLabel(t.due)
                          : dueLabel(t.due, t.dueTime)}
                    </td>
                    {me.canManage && (
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-2 whitespace-nowrap text-foreground">
                          <MemberAvatar
                            member={memberOf(t.assignee)}
                            size="sm"
                          />
                          {memberOf(t.assignee).name}
                        </span>
                      </td>
                    )}
                  </tr>
                );
              })}
              {listed.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-muted-foreground"
                  >
                    No tasks match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div
        className={cn(
          "flex snap-x gap-3 overflow-x-auto pb-4",
          view === "list" && "hidden",
        )}
      >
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
                "flex w-72 shrink-0 snap-start flex-col rounded-xl border bg-muted/50 transition-colors 2xl:w-80",
                dragOver === s.id && "border-primary bg-primary-soft",
              )}
            >
              <h2 className="flex items-center gap-2 px-3 py-2.5 font-semibold">
                <span
                  aria-hidden
                  className={cn("size-2 rounded-full", stageDot(s))}
                />
                {s.name}
                <span className="font-normal text-muted-foreground">
                  {column.length}
                </span>
              </h2>
              {s.kind === "archived" && (
                <p className="px-3 pb-2 text-xs text-muted-foreground">
                  Tasks here are deleted after {ARCHIVE_DAYS} days, with their
                  comments and files.
                </p>
              )}
              <ul className="flex min-h-24 flex-col gap-2 px-2 pb-2">
                {column.map((t) => (
                  <li key={t.id}>
                    <button
                      ref={t.id === focused[0]?.id ? firstFocused : undefined}
                      type="button"
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", String(t.id))
                      }
                      onClick={() => setOpenId(t.id)}
                      id={view === "board" ? `task-${t.id}` : undefined}
                      className={cn(
                        "w-full rounded-lg border bg-card p-3 text-left shadow-xs transition-[box-shadow,background-color,border-color] duration-700 hover:shadow-md",
                        t.id === taskSpot &&
                          "border-primary bg-primary-soft ring-1 ring-primary",
                        focus &&
                          inFocus(t, focus) &&
                          "border-primary bg-primary-soft ring-1 ring-primary",
                      )}
                    >
                      <span className="block font-medium">{t.title}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {t.client}
                      </span>
                      <span className="mt-3 flex items-center gap-2">
                        <PriorityBadge priority={t.priority} />
                        <span
                          className={cn(
                            "text-xs text-muted-foreground",
                            isOpen(t.kind) &&
                              t.due < 0 &&
                              "font-medium text-destructive",
                          )}
                        >
                          {t.deleteIn !== undefined
                            ? deleteLabel(t.deleteIn)
                            : isOpen(t.kind) && t.due < 0
                              ? overdueLabel(t.due)
                              : dueLabel(t.due, t.dueTime)}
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
                        <span
                          className="ml-auto"
                          title={memberOf(t.assignee).name}
                        >
                          <MemberAvatar
                            member={memberOf(t.assignee)}
                            size="sm"
                          />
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

      {selected && (
        <TaskDialog task={selected} onClose={() => setOpenId(null)} />
      )}

      <Dialog open={confirmAll} onOpenChange={setConfirmAll}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Delete all {tasks.length} {tasks.length === 1 ? "task" : "tasks"}?
            </DialogTitle>
            <DialogDescription>
              Every task in {me.teamName} is deleted for everyone, in every
              stage, with its comments and attached files. This cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          {tasks.length !== visible.length && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 font-medium">
              Your filters are showing {visible.length} of them, but all{" "}
              {tasks.length} will be deleted.
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAll(false)}
            >
              Keep the tasks
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmAll(false);
                deleteAllTasks();
              }}
            >
              Delete all tasks
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
