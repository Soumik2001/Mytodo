"use client";

import { useRef, useState } from "react";
import { Paperclip, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectClass } from "@/components/bits";
import { formatSize, priorities, type Priority } from "@/lib/data";
import { useStore } from "@/lib/store";

const dueOptions = [
  [0, "Today"],
  [1, "Tomorrow"],
  [3, "In 3 days"],
  [7, "In a week"],
  [14, "In two weeks"],
] as const;

export function NewTaskDialog() {
  const { members, clients, addTask } = useStore();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    addTask(
      {
        title: String(f.get("title")).trim(),
        description: String(f.get("description")).trim(),
        client: String(f.get("client")),
        assignee: Number(f.get("assignee")),
        priority: f.get("priority") as Priority,
        due: Number(f.get("due")),
      },
      files
    );
    setFiles([]);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="h-9 max-md:h-10" />}>
        <Plus />
        New task
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New task</DialogTitle>
            <DialogDescription>
              The task starts in the first stage of the board and the member is notified.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="task-title">Title</Label>
            <Input id="task-title" name="title" required autoFocus maxLength={200} className="h-9" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="task-description">Description</Label>
            <Textarea
              id="task-description"
              name="description"
              placeholder="What needs doing, and anything the member should know"
              maxLength={10000}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="task-assignee">Assign to</Label>
              <select id="task-assignee" name="assignee" className={selectClass}>
                {members.filter((m) => !m.invited).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-client">Client</Label>
              <select id="task-client" name="client" className={selectClass}>
                {clients.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-priority">Priority</Label>
              <select id="task-priority" name="priority" defaultValue="medium" className={selectClass}>
                {priorities.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-due">Due</Label>
              <select id="task-due" name="due" defaultValue={3} className={selectClass}>
                {dueOptions.map(([days, label]) => (
                  <option key={days} value={days}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                // Up to 10 attachments, which is also the API's limit.
                setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10));
                e.target.value = "";
              }}
            />
            <div>
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
                <Paperclip />
                Attach files
              </Button>
            </div>
            {files.length > 0 && (
              <ul className="grid gap-1">
                {files.map((file, i) => (
                  <li key={`${file.name}-${i}`} className="flex items-center gap-2 rounded-md bg-muted px-2 py-1">
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatSize(file.size)}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setFiles(files.filter((_, n) => n !== i))}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create task</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
