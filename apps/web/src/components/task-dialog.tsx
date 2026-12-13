"use client";

import { useRef, useState } from "react";
import { MessageSquare, Paperclip, Pencil, Send, Trash2, X } from "lucide-react";
import { Attachment } from "@/components/attachment";
import { MemberAvatar, PriorityBadge, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { dateInDays, daysUntil, dueLabel, isOpen, overdueLabel, priorities, type Priority, type Task } from "@/lib/data";
import { useStore } from "@/lib/store";

/**
 * Everything about one task: its details, stage, attachments and comments.
 * Managers and admins can also edit and delete it. The assigned member can move it,
 * comment, and add files (for example the finished work).
 */
export function TaskDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const { me, stages, everyone, members, clients, moveTask, updateTask, deleteTask, addComment, attachToTask, detachFromTask } =
    useStore();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [comment, setComment] = useState("");
  const [posting, setPosting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const person = (id: number) => everyone.find((m) => m.id === id);
  const assignee = person(task.assignee);

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    updateTask(task.id, {
      title: String(f.get("title")).trim(),
      description: String(f.get("description")).trim(),
      client: String(f.get("client")).trim(),
      priority: f.get("priority") as Priority,
      assignee: Number(f.get("assignee")),
      due: daysUntil(String(f.get("dueDate"))),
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
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        {editing ? (
          <form onSubmit={save} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Edit task</DialogTitle>
              <DialogDescription>The assigned member is told about the change.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-title">Title</Label>
              <Input id="edit-title" name="title" defaultValue={task.title} required maxLength={200} className="h-9" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-description">Description</Label>
              <Textarea id="edit-description" name="description" defaultValue={task.description} maxLength={10000} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-assignee">Assigned to</Label>
                <select id="edit-assignee" name="assignee" defaultValue={task.assignee} className={selectClass}>
                  {/* Someone removed from the team stays listed only while the task is still theirs. */}
                  {assignee && !members.some((m) => m.id === assignee.id) && (
                    <option value={assignee.id}>{assignee.name}</option>
                  )}
                  {members
                    .filter((m) => !m.invited)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-client">Client</Label>
                <Input id="edit-client" name="client" defaultValue={task.client} list="client-names" maxLength={120} className="h-9" />
                <datalist id="client-names">
                  {clients.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-priority">Priority</Label>
                <select id="edit-priority" name="priority" defaultValue={task.priority} className={selectClass}>
                  {priorities.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-due">Due date</Label>
                <Input id="edit-due" name="dueDate" type="date" defaultValue={dateInDays(task.due)} required className="h-9" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button type="submit">Save task</Button>
            </div>
          </form>
        ) : (
          <div className="grid gap-5">
            <DialogHeader>
              <DialogTitle className="pr-8 leading-snug">{task.title}</DialogTitle>
              <DialogDescription>{task.client || "No client"}</DialogDescription>
            </DialogHeader>

            {task.description ? (
              <p className="break-words whitespace-pre-wrap">{task.description}</p>
            ) : (
              <p className="text-muted-foreground">No description.</p>
            )}

            <dl className="grid grid-cols-[6rem_1fr] items-center gap-y-3">
              <dt className="text-muted-foreground">Assigned to</dt>
              <dd className="flex items-center gap-2">
                {assignee && <MemberAvatar member={assignee} size="sm" />}
                {assignee?.name ?? "Unknown"}
                {assignee?.removed && <span className="text-muted-foreground">(removed from the team)</span>}
              </dd>
              <dt className="text-muted-foreground">Priority</dt>
              <dd>
                <PriorityBadge priority={task.priority} />
              </dd>
              <dt className="text-muted-foreground">Due</dt>
              <dd className={cn(isOpen(task.kind) && task.due < 0 && "font-medium text-destructive")}>
                {dueLabel(task.due)}
                {isOpen(task.kind) && task.due < 0 && `, ${overdueLabel(task.due)}`}
              </dd>
              <dt>
                <Label htmlFor="task-stage" className="text-muted-foreground">
                  Stage
                </Label>
              </dt>
              <dd>
                <select
                  id="task-stage"
                  value={task.stageId}
                  onChange={(e) => moveTask(task.id, Number(e.target.value))}
                  className={cn(selectClass, "w-full")}
                >
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </dd>
            </dl>

            <section className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">Attachments{task.files.length > 0 && ` (${task.files.length})`}</h3>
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
                <Button type="button" variant="outline" className="max-md:h-10" onClick={() => fileInput.current?.click()}>
                  <Paperclip />
                  Add files
                </Button>
              </div>
              {task.files.length === 0 && (
                <p className="text-muted-foreground">
                  {me.canManage ? "No files yet." : "No files yet. Add your finished work here."}
                </p>
              )}
              {task.files.map((file) => (
                <div key={file.id} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Attachment file={file} />
                    <p className="mt-1 text-xs text-muted-foreground">Added by {person(file.uploaderId)?.name ?? "someone"}</p>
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
              <h3 className="flex items-center gap-2 font-medium">
                <MessageSquare className="size-4" />
                Comments{task.comments.length > 0 && ` (${task.comments.length})`}
              </h3>
              {task.comments.map((c) => {
                const author = person(c.userId);
                return (
                  <div key={c.id} className="flex gap-2">
                    {author && <MemberAvatar member={author} size="sm" />}
                    <div className="min-w-0 flex-1 rounded-lg bg-muted px-3 py-2">
                      <p className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{c.userId === me.id ? "You" : (author?.name ?? "Someone")}</span>
                        {", "}
                        {c.when.toLowerCase()}
                      </p>
                      <p className="mt-0.5 break-words whitespace-pre-wrap">{c.body}</p>
                    </div>
                  </div>
                );
              })}
              <form onSubmit={postComment} className="flex items-center gap-2">
                <Input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  aria-label="Add a comment"
                  placeholder="Add a comment"
                  maxLength={5000}
                  className="h-10"
                />
                <Button type="submit" size="icon" className="size-10" aria-label="Post comment" disabled={!comment.trim() || posting}>
                  <Send />
                </Button>
              </form>
            </section>

            {me.canManage && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                {confirmDelete ? (
                  <>
                    <p className="font-medium">Delete this task, with its comments and files?</p>
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)}>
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
                    <Button type="button" variant="ghost" className="max-md:h-10" onClick={() => setConfirmDelete(true)}>
                      <Trash2 />
                      Delete
                    </Button>
                    <Button type="button" variant="outline" className="max-md:h-10" onClick={() => setEditing(true)}>
                      <Pencil />
                      Edit task
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
