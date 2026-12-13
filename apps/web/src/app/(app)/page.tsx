"use client";

import Link from "next/link";
import { Check, Undo2 } from "lucide-react";
import { MemberAvatar, PageHeader, Panel, PriorityBadge } from "@/components/bits";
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

export default function DashboardPage() {
  const { tasks, stages, members, everyone, me, activity, moveTask, approveStage, sendBackStage, setTaskFocus } =
    useStore();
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
        counts: priorities.map((p) => mine.filter((t) => t.priority === p.key).length),
        nearest: Math.min(...mine.filter((t) => t.kind !== "hold").map((t) => t.due)),
      };
    })
    .sort((a, b) => b.total - a.total);
  const maxOpen = Math.max(1, ...workload.map((w) => w.total));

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
            <p className="mt-1 text-3xl font-semibold tracking-tight">{s.value}</p>
          </Link>
        ))}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel
            title={isManager ? "Needs your review" : "Waiting for review"}
            action={<span className="text-muted-foreground">{review.length} tasks</span>}
          >
            {review.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="font-medium">
                  {isManager ? "Nothing is waiting for your review." : "None of your tasks are waiting for review."}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {isManager
                    ? "Tasks your team submits appear here, oldest first."
                    : "Tasks you submit appear here until your manager approves them or sends them back."}
                </p>
                <Link
                  href="/tasks"
                  className="mt-3 inline-block font-medium text-primary underline-offset-4 hover:underline"
                >
                  Open the task board
                </Link>
              </div>
            ) : (
              <ul className="divide-y">
                {review.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                    <MemberAvatar member={memberOf(t.assignee)} />
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate font-medium">{t.title}</p>
                      <p className="truncate text-muted-foreground">
                        {memberOf(t.assignee).name}, {t.client}, waiting {waitingLabel(t.waiting)}
                      </p>
                    </div>
                    <PriorityBadge priority={t.priority} />
                    {/* Only a manager can approve or send back; the API enforces the same rule. */}
                    <div className={cn("flex gap-2 max-sm:w-full", !isManager && "hidden")}>
                      <Button
                        className="h-9 max-sm:h-10 max-sm:flex-1"
                        disabled={!approveStage}
                        title={approveStage && `Moves it to ${approveStage.name}`}
                        onClick={() => approveStage && moveTask(t.id, approveStage.id)}
                      >
                        <Check />
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        className="h-9 max-sm:h-10 max-sm:flex-1"
                        disabled={!sendBackStage}
                        title={sendBackStage && `Moves it to ${sendBackStage.name}`}
                        onClick={() => sendBackStage && moveTask(t.id, sendBackStage.id)}
                      >
                        <Undo2 />
                        Send back
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title={isManager ? "Team workload" : "My workload"}
            action={
              <span className="flex flex-wrap justify-end gap-x-3 text-xs text-muted-foreground">
                {priorities.map((p) => (
                  <span key={p.key} className="inline-flex items-center gap-1.5">
                    <span aria-hidden className={cn("size-2 rounded-full", p.bg)} />
                    {p.label}
                  </span>
                ))}
              </span>
            }
          >
            <ul className="divide-y">
              {workload.map(({ member, total, counts, nearest }) => (
                <li
                  key={member.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_4.5rem_8.5rem]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <MemberAvatar member={member} showStatus />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{member.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {member.role}, {member.seen.toLowerCase()}
                      </p>
                    </div>
                  </div>
                  <div
                    role="img"
                    aria-label={counts
                      .map((c, i) => `${c} ${priorities[i].label.toLowerCase()}`)
                      .join(", ")}
                    className="h-2 overflow-hidden rounded-full bg-muted max-md:order-last max-md:col-span-2"
                  >
                    <div className="flex h-full gap-px" style={{ width: `${(total / maxOpen) * 100}%` }}>
                      {counts.map((c, i) =>
                        c > 0 ? (
                          <span key={i} className={priorities[i].bg} style={{ flexGrow: c }} />
                        ) : null
                      )}
                    </div>
                  </div>
                  <p className="text-right max-md:col-start-2 max-md:row-start-1">
                    <span className="font-semibold">{total}</span>{" "}
                    <span className="text-muted-foreground">open</span>
                  </p>
                  <p
                    className={cn(
                      "text-muted-foreground max-md:col-span-2 md:text-right",
                      nearest < 0 && "font-medium text-destructive"
                    )}
                  >
                    {total === 0
                      ? "Nothing due"
                      : nearest < 0
                        ? overdueLabel(nearest)
                        : `Due ${dueLabel(nearest).toLowerCase()}`}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Overdue and due this week">
            {deadlines.length === 0 ? (
              <p className="px-4 py-6 text-muted-foreground">Nothing is due this week.</p>
            ) : (
              <ul className="divide-y">
                {deadlines.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                    <MemberAvatar member={memberOf(t.assignee)} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{t.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {memberOf(t.assignee).name}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 text-xs",
                        t.due < 0 ? "font-medium text-destructive" : "text-muted-foreground"
                      )}
                    >
                      {t.due < 0 ? overdueLabel(t.due) : dueLabel(t.due)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Tasks by stage">
            <ul className="grid gap-3 p-4">
              {stages.map((s) => {
                const count = tasks.filter((t) => t.stageId === s.id).length;
                return (
                  <li key={s.id}>
                    <div className="flex justify-between">
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden className={cn("size-2 rounded-full", stageDot(s))} />
                        {s.name}
                      </span>
                      <span className="font-semibold">{count}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn("h-full rounded-full", stageDot(s))}
                        style={{ width: `${tasks.length ? (count / tasks.length) * 100 : 0}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel title="Recent activity">
            <ol className="divide-y">
              {activity.slice(0, 7).map((a) => (
                <li key={a.id} className="px-4 py-2.5">
                  <p>
                    <span className="font-medium">{a.who}</span> {a.text}
                  </p>
                  <p className="text-xs text-muted-foreground">{a.when}</p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </>
  );
}
