"use client";

import { useRef, useState } from "react";
import {
  CalendarDays,
  CheckCheck,
  Flag,
  MessageSquare,
  Paperclip,
  Pencil,
  Send,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { Attachment } from "@/components/attachment";
import { FileDrop } from "@/components/file-drop";
import { Linkified, TaskLinks } from "@/components/task-links";
import { MemberAvatar, PriorityBadge, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  DEFAULT_CLIENT,
  stageDot,
  deleteLabel,
  dateInDays,
  daysUntil,
  dueLabel,
  isOpen,
  overdueLabel,
  priorities,
  type Priority,
  type Task,
} from "@/lib/data";
import { useStore } from "@/lib/store";

/**
 * Everything about one task: its details, stage, attachments and comments.
 * Managers and admins can also edit and delete it. The assigned member can move it,
 * comment, and add files (for example the finished work).
 */
// Shared looks for the task view: section headings and the fact tiles under the title.
const heading =
  "text-xs font-semibold tracking-wide text-muted-foreground uppercase";
const tile =
  "grid min-w-0 content-start gap-1.5 rounded-lg border bg-muted/40 p-3";
const tileLabel =
  "flex items-center gap-1.5 text-xs font-medium text-muted-foreground";

export function TaskDialog({
  task,
  onClose,
}: {
  task: Task;
  onClose: () => void;
}) {
  const {
    me,
    stages,
    everyone,
    members,
    clients,
    moveTask,
    updateTask,
    deleteTask,
    addComment,
    attachToTask,
    detachFromTask,
  } = useStore();
  const [editing, setEditing] = useState(false);
  const [links, setLinks] = useState(task.links); // the links while the task is being edited
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false); // "Finish project" on an archived task
  const [comment, setComment] = useState("");
  const [posting, setPosting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const person = (id: number) => everyone.find((m) => m.id === id);
  const assignee = person(task.assignee);
  const late = isOpen(task.kind) && task.due < 0;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    updateTask(task.id, {
      title: String(f.get("title")).trim(),
      description: String(f.get("description")).trim(),
      client: String(f.get("client")).trim(),
      priority: f.get("priority") as Priority,
      assignee: Number(f.get("assignee")),
      due: daysUntil(String(f.get("due")).slice(0, 10)),
      dueTime: String(f.get("due")).slice(11, 16),
      links,
    });
    setEditing(false);
  }

  async function postComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim() || posting) return;
    setPosting(true);
    await addComment(task.id, comment.trim());
    setComment("");
    setPosting(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {editing ? (
          <form onSubmit={save} className="grid min-w-0 gap-4">
            <DialogHeader>
              <DialogTitle>Edit task</DialogTitle>
              <DialogDescription>
                The assigned member is told about the change.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-title">Title</Label>
              <Input
                id="edit-title"
                name="title"
                defaultValue={task.title}
                required
                maxLength={200}
                className="h-9"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-description">Description</Label>
              <Textarea
                id="edit-description"
                name="description"
                defaultValue={task.description}
                maxLength={10000}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-assignee">Assigned to</Label>
                <select
                  id="edit-assignee"
                  name="assignee"
                  defaultValue={task.assignee}
                  className={selectClass}
                >
                  {/* Someone removed from the team stays listed only while the task is still theirs. */}
                  {assignee && !members.some((m) => m.id === assignee.id) && (
                    <option value={assignee.id}>{assignee.name}</option>
                  )}
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-client">Client</Label>
                <select
                  id="edit-client"
                  name="client"
                  defaultValue={task.client || DEFAULT_CLIENT}
                  className={selectClass}
                >
                  {/* A client taken off the list stays on the tasks that already have it. */}
                  {[
                    ...new Set([
                      ...(task.client ? [task.client] : []),
                      ...clients,
                    ]),
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-priority">Priority</Label>
                <select
                  id="edit-priority"
                  name="priority"
                  defaultValue={task.priority}
                  className={selectClass}
                >
                  {priorities.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-due">Due date and time</Label>
                <Input
                  id="edit-due"
                  name="due"
                  type="datetime-local"
                  defaultValue={`${dateInDays(task.due)}T${task.dueTime ?? "18:00"}`}
                  required
                  className="h-9"
                />
              </div>
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label>Links</Label>
              <TaskLinks links={links} onChange={setLinks} />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Save task</Button>
            </div>
          </form>
        ) : (
          <FileDrop
            onFiles={(files) => attachToTask(task.id, files)}
            label="Drop the files to add them to this task"
            className="min-w-0"
          >
            <div className="grid min-w-0 gap-6">
              <DialogHeader className="gap-2 pr-8">
                {/* Above the title: where the task stands and who it is for. */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <DialogDescription className="text-xs">
                    {task.client || DEFAULT_CLIENT}
                  </DialogDescription>
                  {task.deleteIn !== undefined && (
                    <span className="rounded-full bg-destructive/10 px-2.5 py-1 font-medium text-destructive">
                      {deleteLabel(task.deleteIn)}
                    </span>
                  )}
                </div>
                <DialogTitle className="text-xl leading-snug [overflow-wrap:anywhere]">
                  {task.title}
                </DialogTitle>
              </DialogHeader>

              {/* An archived task is on its way out. A manager can end it now instead of waiting. */}
              {task.deleteIn !== undefined && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  {confirmFinish ? (
                    <>
                      <p className="min-w-0 flex-1 font-medium">
                        Finish this project now? It is deleted with its comments
                        and files, and cannot be brought back.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setConfirmFinish(false)}
                        >
                          Keep it
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={() => {
                            deleteTask(
                              task.id,
                              `“${task.title}” finished and removed`,
                            );
                            onClose();
                          }}
                        >
                          Finish project
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="min-w-0 flex-1 text-muted-foreground">
                        <span className="font-medium text-foreground">
                          Archived.
                        </span>{" "}
                        {task.deleteIn <= 0
                          ? "It is deleted today"
                          : `It is deleted in ${task.deleteIn} ${task.deleteIn === 1 ? "day" : "days"}`}
                        , with its comments and files. Move it to another stage
                        to keep it.
                      </p>
                      {me.canManage && (
                        <Button
                          type="button"
                          variant="outline"
                          className="max-md:h-10"
                          onClick={() => setConfirmFinish(true)}
                        >
                          <CheckCheck />
                          Finish project
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* The four facts people look for first, side by side. */}
              <dl className="grid gap-2 sm:grid-cols-3">
                <div className={tile}>
                  <dt className={tileLabel}>
                    <UserRound className="size-3.5" />
                    Assigned to
                  </dt>
                  <dd className="flex min-w-0 items-center gap-2 font-medium">
                    {assignee && <MemberAvatar member={assignee} size="sm" />}
                    <span className="[overflow-wrap:anywhere]">
                      {assignee?.name ?? "Unknown"}
                    </span>
                  </dd>
                  {assignee?.removed && (
                    <dd className="text-xs text-muted-foreground">
                      Removed from the team
                    </dd>
                  )}
                </div>
                <div className={tile}>
                  <dt className={tileLabel}>
                    <CalendarDays className="size-3.5" />
                    Due
                  </dt>
                  <dd className={cn("font-medium", late && "text-destructive")}>
                    {dueLabel(task.due, task.dueTime)}
                  </dd>
                  {late && (
                    <dd className="text-xs font-medium text-destructive">
                      {overdueLabel(task.due)}
                    </dd>
                  )}
                </div>
                <div className={tile}>
                  <dt className={tileLabel}>
                    <Flag className="size-3.5" />
                    Priority
                  </dt>
                  <dd>
                    <PriorityBadge priority={task.priority} />
                  </dd>
                </div>
              </dl>

              <section className="grid gap-2">
                <h3 id="task-stage-label" className={heading}>
                  Stage
                </h3>
                {/* The board's columns in order. Clicking one moves the task there. */}
                <div
                  role="radiogroup"
                  aria-labelledby="task-stage-label"
                  className="flex flex-wrap gap-1.5"
                >
                  {stages.map((s) => {
                    const current = s.id === task.stageId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={current}
                        onClick={() => !current && moveTask(task.id, s.id)}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors max-md:h-9",
                          current
                            ? "border-primary bg-primary-soft text-primary"
                            : "bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                        )}
                      >
                        <span
                          aria-hidden
                          className={cn("size-2 rounded-full", stageDot(s))}
                        />
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="grid min-w-0 gap-2">
                <h3 className={heading}>Description</h3>
                {task.description ? (
                  <p className="leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                    <Linkified text={task.description} />
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    No description was added.
                  </p>
                )}
              </section>

              {task.links.length > 0 && (
                <section aria-label="Links" className="grid min-w-0 gap-2">
                  <h3 className={heading}>Links</h3>
                  <TaskLinks links={task.links} />
                </section>
              )}

              <section className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className={heading}>
                    Attachments
                    {task.files.length > 0 && ` · ${task.files.length}`}
                  </h3>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length) attachToTask(task.id, files);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="max-md:h-10"
                    onClick={() => fileInput.current?.click()}
                  >
                    <Paperclip />
                    Add files
                  </Button>
                </div>
                {task.files.length === 0 && (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className="rounded-lg border border-dashed px-4 py-5 text-center text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
                  >
                    {me.canManage
                      ? "No files yet. "
                      : "No files yet. Add your finished work here. "}
                    Drag files onto this window, or click to choose them.
                  </button>
                )}
                {task.files.map((file) => (
                  <div key={file.id} className="flex items-center gap-1">
                    <div className="min-w-0 flex-1">
                      <Attachment file={file} />
                      <p className="mt-1 text-xs text-muted-foreground">
                        Added by{" "}
                        {file.uploaderId === me.id
                          ? "you"
                          : (person(file.uploaderId)?.name ?? "someone")}
                      </p>
                    </div>
                    {/* A manager or admin can remove any file; a member only the ones they added. */}
                    {(me.canManage || file.uploaderId === me.id) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0 max-md:size-10"
                        aria-label={`Remove ${file.name}`}
                        onClick={() => detachFromTask(task.id, file.id)}
                      >
                        <X />
                      </Button>
                    )}
                  </div>
                ))}
              </section>

              <section className="grid gap-3">
                <h3 className={cn(heading, "flex items-center gap-1.5")}>
                  <MessageSquare className="size-3.5" />
                  Comments
                  {task.comments.length > 0 && ` · ${task.comments.length}`}
                </h3>
                {task.comments.map((c) => {
                  const author = person(c.userId);
                  return (
                    <div key={c.id} className="flex gap-2">
                      {author && <MemberAvatar member={author} size="sm" />}
                      <div className="min-w-0 flex-1 rounded-lg bg-muted px-3 py-2">
                        <p className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {c.userId === me.id
                              ? "You"
                              : (author?.name ?? "Someone")}
                          </span>
                          {", "}
                          {c.when.toLowerCase()}
                        </p>
                        <p className="mt-0.5 break-words whitespace-pre-wrap">
                          {c.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <form
                  onSubmit={postComment}
                  className="flex items-center gap-2"
                >
                  {person(me.id) && (
                    <MemberAvatar member={person(me.id)!} size="sm" />
                  )}
                  <Input
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    aria-label="Add a comment"
                    placeholder="Add a comment"
                    maxLength={5000}
                    className="h-10"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    className="size-10"
                    aria-label="Post comment"
                    disabled={!comment.trim() || posting}
                  >
                    <Send />
                  </Button>
                </form>
              </section>

              {me.canManage && (
                <div className="-mx-4 -mb-4 flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t bg-muted/40 px-4 py-3">
                  {confirmDelete ? (
                    <>
                      <p className="font-medium">
                        Delete this task, with its comments and files?
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setConfirmDelete(false)}
                        >
                          Keep it
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={() => {
                            deleteTask(task.id);
                            onClose();
                          }}
                        >
                          Delete task
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive max-md:h-10"
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 />
                        Delete
                      </Button>
                      <Button
                        type="button"
                        className="max-md:h-10"
                        onClick={() => {
                          setLinks(task.links);
                          setEditing(true);
                        }}
                      >
                        <Pencil />
                        Edit task
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          </FileDrop>
        )}
      </DialogContent>
    </Dialog>
  );
}
