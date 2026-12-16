"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Download, File as FileIcon, FileSpreadsheet, FileText, FolderOpen, Image as ImageIcon, Music, Video } from "lucide-react";
import { PageHeader, Panel } from "@/components/bits";
import { FileViewer, viewerKind } from "@/components/file-viewer";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { fileUrl, formatSize, type FileInfo } from "@/lib/data";
import { useStore } from "@/lib/store";

type Item = FileInfo & {
  createdAt: string;
  uploaderId: number;
  taskId: number;
  taskTitle: string;
  client: string;
};

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function dayLabel(day: number) {
  const ago = Math.round((startOfDay(new Date()) - day) / DAY);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return new Date(day).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function iconFor(file: FileInfo) {
  const kind = viewerKind(file);
  if (kind === "image") return ImageIcon;
  if (kind === "video") return Video;
  if (kind === "audio") return Music;
  if (kind === "sheet" || kind === "csv") return FileSpreadsheet;
  if (kind) return FileText;
  return FileIcon;
}

export default function AttachmentsPage() {
  const { tasks, everyone, me, query } = useStore();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  const [grouping, setGrouping] = useState<"day" | "project">("day");
  const [open, setOpen] = useState<Item | null>(null);

  // The list is read again whenever the tasks change, so a file someone has just added shows up.
  useEffect(() => {
    let stale = false;
    api<Item[]>("/files")
      .then((list) => !stale && (setItems(list), setError("")))
      .catch((e) => !stale && setError(e instanceof Error ? e.message : "The attachments could not be loaded"));
    return () => {
      stale = true;
    };
  }, [tasks]);

  const q = query.trim().toLowerCase();
  const shown = (items ?? []).filter((f) => !q || `${f.name} ${f.taskTitle} ${f.client}`.toLowerCase().includes(q));
  const nameOf = (id: number) => (id === me.id ? "You" : (everyone.find((m) => m.id === id)?.name ?? "Someone"));

  // Groups of files under a heading, and inside "by project" a second level per task.
  const groups = new Map<string, { title: string; note?: string; files: Item[] }>();
  for (const f of shown) {
    const day = startOfDay(new Date(f.createdAt));
    const key = grouping === "day" ? String(day) : `${f.client}\n${f.taskId}`;
    if (!groups.has(key)) {
      groups.set(
        key,
        grouping === "day" ? { title: dayLabel(day), files: [] } : { title: f.taskTitle, note: f.client || "Internal", files: [] }
      );
    }
    groups.get(key)!.files.push(f);
  }
  const ordered =
    grouping === "day"
      ? [...groups.values()] // the API sends the newest first, so the days are already in order
      : [...groups.values()].sort((a, b) => (a.note ?? "").localeCompare(b.note ?? "") || a.title.localeCompare(b.title));

  return (
    <>
      <PageHeader
        title="Attachments"
        description={
          me.canManage
            ? "Every file attached to a task in this team. Open one to read it here, without downloading."
            : "The files attached to your tasks. Open one to read it here, without downloading."
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">
          {shown.length} {shown.length === 1 ? "file" : "files"}
          {q && `, matching “${query.trim()}”`}
        </span>
        <div role="group" aria-label="How to group the files" className="ml-auto inline-flex rounded-lg border bg-card p-0.5">
          {(
            [
              ["day", "By day", CalendarDays],
              ["project", "By project", FolderOpen],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={grouping === key}
              onClick={() => setGrouping(key)}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-md px-3 font-medium text-muted-foreground transition-colors hover:text-foreground max-md:h-9",
                grouping === key && "bg-primary-soft text-primary hover:text-primary"
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="font-medium text-destructive">{error}</p>}
      {!items && !error && <p className="text-muted-foreground">Loading attachments…</p>}
      {items && shown.length === 0 && (
        <Panel>
          <p className="p-8 text-center text-muted-foreground">
            {q ? "No attachment matches that search." : "No files yet. Files added to a task appear here."}
          </p>
        </Panel>
      )}

      <div className="grid gap-4">
        {ordered.map((group, i) => {
          // In "by project", the client's name is shown once above its first task.
          const newClient = grouping === "project" && group.note !== ordered[i - 1]?.note;
          return (
            <div key={`${group.note}-${group.title}`}>
              {newClient && <h2 className={cn("mb-2 text-base font-semibold", i > 0 && "mt-4")}>{group.note}</h2>}
              <Panel>
                <h3 className="flex items-baseline gap-2 border-b px-4 py-2.5 font-semibold">
                  {group.title}
                  <span className="font-normal text-muted-foreground">
                    {group.files.length} {group.files.length === 1 ? "file" : "files"}
                  </span>
                </h3>
                <ul className="divide-y">
                  {group.files.map((f) => {
                    const Icon = iconFor(f);
                    const isImage = viewerKind(f) === "image";
                    const canView = viewerKind(f) !== null;
                    const when = new Date(f.createdAt);
                    return (
                      <li key={`${f.taskId}-${f.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                        <button
                          type="button"
                          onClick={() => setOpen(f)}
                          aria-label={`Open ${f.name}`}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          {isImage ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={fileUrl(f.id)} alt="" loading="lazy" className="size-10 shrink-0 rounded-md object-cover" />
                          ) : (
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                              <Icon className="size-5" />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{f.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {grouping === "day"
                                ? `${f.taskTitle}${f.client ? `, ${f.client}` : ""}`
                                : when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                              {" · "}
                              {nameOf(f.uploaderId)}
                              {" · "}
                              {when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                              {" · "}
                              {formatSize(f.size)}
                              {!canView && " · download only"}
                            </span>
                          </span>
                        </button>
                        <a
                          href={fileUrl(f.id)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Download ${f.name}`}
                          title="Download"
                          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground max-md:size-10"
                        >
                          <Download className="size-4" />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            </div>
          );
        })}
      </div>

      {open && <FileViewer file={open} onClose={() => setOpen(null)} />}
    </>
  );
}
