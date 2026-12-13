"use client";

import { useState } from "react";
import { Paperclip } from "lucide-react";
import { Attachment } from "@/components/attachment";
import { MemberAvatar, PageHeader, PriorityBadge, selectClass } from "@/components/bits";
import { NewTaskDialog } from "@/components/new-task-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  dueLabel,
  isOpen,
  overdueLabel,
  priorities,
  statuses,
  type Status,
} from "@/lib/data";
import { useStore } from "@/lib/store";

export default function TasksPage() {
  const { tasks, members, everyone, me, query, moveTask } = useStore();
  const [member, setMember] = useState("all");
  const [priority, setPriority] = useState("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<Status | null>(null);

  const q = query.trim().toLowerCase();
  const visible = tasks.filter(
    (t) =>
      (member === "all" || t.assignee === Number(member)) &&
      (priority === "all" || t.priority === priority) &&
      (!q || `${t.title} ${t.client}`.toLowerCase().includes(q))
  );
  const memberOf = (id: number) => everyone.find((m) => m.id === id)!;
  const selected = tasks.find((t) => t.id === openId);

  return (
    <>
      <PageHeader
        title="Tasks"
        description={
          me.canManage
            ? "Drag a card to another column, or open it to change its status."
            : "These are the tasks assigned to you. Start one, then submit it for review when it is done."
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
      </div>

      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
        {statuses.map((s) => {
          const column = visible.filter((t) => t.status === s.key);
          return (
            <section
              key={s.key}
              aria-label={s.label}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(s.key);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => {
                moveTask(Number(e.dataTransfer.getData("text/plain")), s.key);
                setDragOver(null);
              }}
              className={cn(
                "flex w-72 shrink-0 snap-start flex-col rounded-xl border bg-muted/50 transition-colors",
                dragOver === s.key && "border-primary bg-primary-soft"
              )}
            >
              <h2 className="flex items-center gap-2 px-3 py-2.5 font-semibold">
                <span aria-hidden className={cn("size-2 rounded-full", s.dot)} />
                {s.label}
                <span className="font-normal text-muted-foreground">{column.length}</span>
              </h2>
              <ul className="flex min-h-24 flex-col gap-2 px-2 pb-2">
                {column.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", String(t.id))}
                      onClick={() => setOpenId(t.id)}
                      className="w-full rounded-lg border bg-card p-3 text-left shadow-xs transition-shadow hover:shadow-md"
                    >
                      <span className="block font-medium">{t.title}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{t.client}</span>
                      <span className="mt-3 flex items-center gap-2">
                        <PriorityBadge priority={t.priority} />
                        <span
                          className={cn(
                            "text-xs text-muted-foreground",
                            isOpen(t.status) && t.due < 0 && "font-medium text-destructive"
                          )}
                        >
                          {isOpen(t.status) && t.due < 0 ? overdueLabel(t.due) : dueLabel(t.due)}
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

      <Dialog open={!!selected} onOpenChange={(o) => !o && setOpenId(null)}>
        {selected && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="pr-8 leading-snug">{selected.title}</DialogTitle>
              <DialogDescription>{selected.client}</DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[6rem_1fr] items-center gap-y-3">
              <dt className="text-muted-foreground">Assignee</dt>
              <dd className="flex items-center gap-2">
                <MemberAvatar member={memberOf(selected.assignee)} size="sm" />
                {memberOf(selected.assignee).name}
              </dd>
              <dt className="text-muted-foreground">Priority</dt>
              <dd>
                <PriorityBadge priority={selected.priority} />
              </dd>
              <dt className="text-muted-foreground">Due</dt>
              <dd>
                {dueLabel(selected.due)}
                {isOpen(selected.status) && selected.due < 0 && `, ${overdueLabel(selected.due)}`}
              </dd>
              <dt>
                <Label htmlFor="task-status" className="text-muted-foreground">
                  Status
                </Label>
              </dt>
              <dd>
                <select
                  id="task-status"
                  value={selected.status}
                  onChange={(e) => moveTask(selected.id, e.target.value as Status)}
                  className={cn(selectClass, "w-full")}
                >
                  {statuses.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </dd>
            </dl>
            {selected.files.length > 0 && (
              <div className="grid gap-2">
                <p className="font-medium">Attachments</p>
                {selected.files.map((file) => (
                  <Attachment key={file.id} file={file} />
                ))}
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
