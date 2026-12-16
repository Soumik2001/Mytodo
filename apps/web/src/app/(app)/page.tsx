"use client";

import { useState } from "react";
import Link from "next/link";
import { BellRing, Check, Undo2 } from "lucide-react";
import {
  selectClass,
  MemberAvatar,
  PageHeader,
  Panel,
  PriorityBadge,
} from "@/components/bits";
import { NewTaskDialog } from "@/components/new-task-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  dueLabel,
  inFocus,
  isOpen,
  overdueLabel,
  priorities,
  stageDot,
  waitingLabel,
  type TaskFocus,
} from "@/lib/data";
import { useStore } from "@/lib/store";

// Every panel in the bottom row: one height, with the list inside scrolling.
const panel = "flex h-[30rem] min-w-0 flex-col overflow-hidden";
const scroll = "min-h-0 flex-1 overflow-y-auto";

export default function DashboardPage() {
  const {
    tasks,
    stages,
    members,
    everyone,
    me,
    activity,
    moveTask,
    approveStage,
    sendBackStage,
    setTaskFocus,
    openLink,
    remindTask,
  } = useStore();
  // The two dropdowns of the open-tasks panel, and the tasks a reminder was just sent for.
  const [priority, setPriority] = useState("all");
  const [person, setPerson] = useState("all");
  const [reminded, setReminded] = useState<number[]>([]);
  const isManager = me.canManage;
  const memberOf = (id: number) => everyone.find((m) => m.id === id)!;

  const open = tasks.filter((t) => isOpen(t.kind));
  // Oldest submission first.
  const review = tasks
    .filter((t) => t.kind === "review")
    .sort((a, b) => (b.waiting ?? 0) - (a.waiting ?? 0));
  const overdue = tasks.filter((t) => inFocus(t, "overdue"));
  const dueSoon = tasks.filter((t) => inFocus(t, "due"));
  const deadlines = [...overdue, ...dueSoon].sort((a, b) => a.due - b.due);

  // A member only receives their own tasks, so only their own row means anything.
  const workload = members
    .filter((m) => !m.invited && (isManager || m.id === me.id))
    .map((m) => {
      const mine = open.filter((t) => t.assignee === m.id);
      return {
        member: m,
        total: mine.length,
        counts: priorities.map(
          (p) => mine.filter((t) => t.priority === p.key).length,
        ),
        nearest: Math.min(
          ...mine.filter((t) => t.kind !== "hold").map((t) => t.due),
        ),
      };
    })
    .sort((a, b) => b.total - a.total);
  const maxOpen = Math.max(1, ...workload.map((w) => w.total));

  // The open tasks, narrowed by the two dropdowns. Highest priority first; inside a priority,
  // overdue and then the nearest due date, with waiting tasks (on hold, with the client) last.
  const waiting = (kind: string) => Number(kind === "hold");
  const rank = (p: string) => priorities.findIndex((x) => x.key === p);
  const filtered = open
    .filter(
      (t) =>
        (priority === "all" || t.priority === priority) &&
        (person === "all" || t.assignee === Number(person)),
    )
    .sort(
      (a, b) =>
        rank(a.priority) - rank(b.priority) ||
        waiting(a.kind) - waiting(b.kind) ||
        a.due - b.due,
    );
  const stageOf = (id: number) => stages.find((s) => s.id === id);

  // Each tile opens the board with its tasks highlighted.
  const summary: { focus: TaskFocus; label: string; value: number }[] = [
    { focus: "review", label: "Waiting for review", value: review.length },
    { focus: "overdue", label: "Overdue", value: overdue.length },
    { focus: "due", label: "Due this week", value: dueSoon.length },
    { focus: "open", label: "Open tasks", value: open.length },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${review.length} waiting for your review, ${overdue.length} overdue, ${dueSoon.length} due this week.`}
      >
        {isManager && <NewTaskDialog />}
      </PageHeader>

      <Panel className="mb-6 grid grid-cols-2 divide-x divide-y overflow-hidden lg:grid-cols-4 lg:divide-y-0">
        {summary.map((s) => (
          <Link
            key={s.focus}
            href="/tasks"
            onClick={() => setTaskFocus(s.focus)}
            title={`Show these ${s.value} on the task board`}
            className="p-4 transition-colors hover:bg-muted/60"
          >
            <p className="text-muted-foreground">{s.label}</p>
            <p className="mt-1 text-3xl font-semibold tracking-tight">
              {s.value}
            </p>
          </Link>
        ))}
      </Panel>

      {review.length > 0 && (
        <div className="mb-6">
          <Panel
            title={isManager ? "Needs your review" : "Waiting for review"}
            action={
              <span className="text-muted-foreground">
                {review.length} tasks
              </span>
            }
          >
            <ul className="divide-y">
              {review.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3"
                >
                  <MemberAvatar member={memberOf(t.assignee)} />
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-medium">{t.title}</p>
                    <p className="truncate text-muted-foreground">
                      {memberOf(t.assignee).name}, {t.client}, waiting{" "}
                      {waitingLabel(t.waiting)}
                    </p>
                  </div>
                  <PriorityBadge priority={t.priority} />
                  {/* Only a manager can approve or send back; the API enforces the same rule. */}
                  <div
                    className={cn(
                      "flex gap-2 max-sm:w-full",
                      !isManager && "hidden",
                    )}
                  >
                    <Button
                      className="h-9 max-sm:h-10 max-sm:flex-1"
                      disabled={!approveStage}
                      title={approveStage && `Moves it to ${approveStage.name}`}
                      onClick={() =>
                        approveStage && moveTask(t.id, approveStage.id)
                      }
                    >
                      <Check />
                      Approve
                    </Button>
                    <Button
                      variant="outline"
                      className="h-9 max-sm:h-10 max-sm:flex-1"
                      disabled={!sendBackStage}
                      title={
                        sendBackStage && `Moves it to ${sendBackStage.name}`
                      }
                      onClick={() =>
                        sendBackStage && moveTask(t.id, sendBackStage.id)
                      }
                    >
                      <Undo2 />
                      Send back
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}

      {/* Five panels side by side on a wide screen. Each keeps one height and scrolls inside,
          so the row stays level however long a list gets. */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <Panel
          title={isManager ? "Team workload" : "My workload"}
          className={panel}
        >
          <ul className={cn(scroll, "divide-y")}>
            {workload.map(({ member, total, counts, nearest }) => (
              <li key={member.id} className="grid gap-2 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <MemberAvatar member={member} showStatus />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{member.name}</p>
                    {/* "Online", or when they were last here. */}
                    <p
                      className={cn(
                        "truncate text-xs",
                        member.online
                          ? "font-medium text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground",
                      )}
                      title={member.seen}
                    >
                      {member.seen}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p>
                      <span className="font-semibold">{total}</span>{" "}
                      <span className="text-muted-foreground">open</span>
                    </p>
                    <p
                      className={cn(
                        "text-xs text-muted-foreground",
                        Number.isFinite(nearest) &&
                          nearest < 0 &&
                          "font-medium text-destructive",
                      )}
                    >
                      {total === 0
                        ? "Nothing due"
                        : !Number.isFinite(nearest)
                          ? "All waiting"
                          : nearest < 0
                            ? overdueLabel(nearest)
                            : `Due ${dueLabel(nearest).toLowerCase()}`}
                    </p>
                  </div>
                </div>
                <div
                  role="img"
                  aria-label={counts
                    .map((c, i) => `${c} ${priorities[i].label.toLowerCase()}`)
                    .join(", ")}
                  className="h-2 overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="flex h-full gap-px"
                    style={{ width: `${(total / maxOpen) * 100}%` }}
                  >
                    {counts.map((c, i) =>
                      c > 0 ? (
                        <span
                          key={i}
                          className={priorities[i].bg}
                          style={{ flexGrow: c }}
                        />
                      ) : null,
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="flex flex-wrap gap-x-3 border-t px-4 py-2 text-xs text-muted-foreground">
            {priorities.map((p) => (
              <span key={p.key} className="inline-flex items-center gap-1.5">
                <span aria-hidden className={cn("size-2 rounded-full", p.bg)} />
                {p.label}
              </span>
            ))}
          </p>
        </Panel>

        <Panel
          title={isManager ? "Open tasks by priority" : "My open tasks"}
          action={
            <span className="text-muted-foreground">{filtered.length}</span>
          }
          className={panel}
        >
          <div className="flex gap-2 border-b p-2">
            <select
              aria-label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className={cn(selectClass, "h-8 min-w-0 flex-1 px-2")}
            >
              <option value="all">All priorities</option>
              {priorities.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label} (
                  {
                    open.filter(
                      (t) =>
                        t.priority === p.key &&
                        (person === "all" || t.assignee === Number(person)),
                    ).length
                  }
                  )
                </option>
              ))}
            </select>
            {isManager && (
              <select
                aria-label="Member"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                className={cn(selectClass, "h-8 min-w-0 flex-1 px-2")}
              >
                <option value="all">All members</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center text-muted-foreground">
              No open tasks match.
            </p>
          ) : (
            <ul className={cn(scroll, "divide-y")}>
              {filtered.map((t) => {
                const stage = stageOf(t.stageId);
                const overdueNow = inFocus(t, "overdue");
                const prio = priorities.find((p) => p.key === t.priority)!;
                return (
                  <li key={t.id}>
                    {/* Opens the board on this task, highlighted. */}
                    <button
                      type="button"
                      onClick={() => openLink(`/tasks?task=${t.id}`)}
                      className="flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/60"
                    >
                      <span
                        aria-hidden
                        title={prio.label}
                        className={cn(
                          "mt-1.5 size-2.5 shrink-0 rounded-full",
                          prio.bg,
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          <span className="sr-only">
                            {prio.label} priority:{" "}
                          </span>
                          {t.title}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {stage?.name}
                          {isManager && `, ${memberOf(t.assignee).name}`}
                        </span>
                        <span
                          className={cn(
                            "block text-xs",
                            overdueNow
                              ? "font-medium text-destructive"
                              : "text-muted-foreground",
                          )}
                        >
                          {overdueNow
                            ? overdueLabel(t.due)
                            : dueLabel(t.due, t.dueTime)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title="Overdue and due this week"
          action={
            <span className="text-muted-foreground">{deadlines.length}</span>
          }
          className={panel}
        >
          {deadlines.length === 0 ? (
            <p className="px-4 py-8 text-center text-muted-foreground">
              Nothing is due this week.
            </p>
          ) : (
            <ul className={cn(scroll, "divide-y")}>
              {deadlines.map((t) => {
                const assignee = memberOf(t.assignee);
                return (
                  <li
                    key={t.id}
                    className="flex items-center gap-2 px-4 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => openLink(`/tasks?task=${t.id}`)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <MemberAvatar member={assignee} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {t.title}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {assignee.name}
                        </span>
                        <span
                          className={cn(
                            "block text-xs",
                            t.due < 0
                              ? "font-medium text-destructive"
                              : "text-muted-foreground",
                          )}
                        >
                          {t.due < 0
                            ? overdueLabel(t.due)
                            : dueLabel(t.due, t.dueTime)}
                        </span>
                      </span>
                    </button>
                    {/* A manager can nudge the member; there is nobody to remind about your own task. */}
                    {isManager && t.assignee !== me.id && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0 max-md:h-10"
                        disabled={reminded.includes(t.id)}
                        title={`Send ${assignee.name} a reminder about this task`}
                        onClick={() => {
                          setReminded([...reminded, t.id]);
                          remindTask(t.id, assignee.name);
                        }}
                      >
                        <BellRing />
                        {reminded.includes(t.id) ? "Sent" : "Remind"}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Tasks by stage" className={panel}>
          <ul className={cn(scroll, "grid content-start gap-3 p-4")}>
            {stages.map((s) => {
              const count = tasks.filter((t) => t.stageId === s.id).length;
              return (
                <li key={s.id}>
                  <div className="flex justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          stageDot(s),
                        )}
                      />
                      <span className="truncate">{s.name}</span>
                    </span>
                    <span className="font-semibold">{count}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full", stageDot(s))}
                      style={{
                        width: `${tasks.length ? (count / tasks.length) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Recent activity" className={panel}>
          {activity.length === 0 ? (
            <p className="px-4 py-8 text-center text-muted-foreground">
              Nothing has happened yet.
            </p>
          ) : (
            <ol className={cn(scroll, "divide-y")}>
              {activity.map((a) => (
                <li key={a.id} className="px-4 py-2.5">
                  <p className="[overflow-wrap:anywhere]">
                    <span className="font-medium">{a.who}</span> {a.text}
                  </p>
                  <p className="text-xs text-muted-foreground">{a.when}</p>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}
