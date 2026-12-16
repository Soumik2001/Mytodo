"use client";

import { useState } from "react";
import { Download, Eye, File as FileIcon, FileText } from "lucide-react";
import { FileViewer, viewerKind } from "@/components/file-viewer";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { fileUrl, formatSize, type FileInfo } from "@/lib/data";

// Must match the types the API serves inline (apps/api/src/files.controller.ts);
// anything else arrives as a download and could not be shown in the page.
function kindOf(mime: string) {
  if (/^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(mime)) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf") return "pdf";
  return "file";
}

const extension = (name: string) => (name.includes(".") ? name.split(".").pop()!.toUpperCase().slice(0, 5) : "FILE");

/** Shows an uploaded file the way a chat app does: pictures and video play in place, documents get a card. */
export function Attachment({ file, className }: { file: FileInfo; className?: string }) {
  const [open, setOpen] = useState(false);
  const url = fileUrl(file.id);
  const kind = kindOf(file.mime);

  if (kind === "image") {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn("block overflow-hidden rounded-lg", className)}
          aria-label={`Open image ${file.name}`}
        >
          {/* Uploaded files have no known dimensions, so next/image does not fit here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={file.name} loading="lazy" className="max-h-72 max-w-full object-cover" />
        </button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-[min(92vw,64rem)] sm:max-w-[min(92vw,64rem)]">
            <DialogTitle className="truncate pr-8">{file.name}</DialogTitle>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={file.name} className="mx-auto max-h-[75vh] max-w-full rounded-md" />
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-medium text-primary">
              <Download className="size-4" />
              Download, {formatSize(file.size)}
            </a>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (kind === "video") {
    return (
      <video
        src={url}
        controls
        preload="metadata"
        aria-label={file.name}
        className={cn("max-h-80 max-w-full rounded-lg bg-black", className)}
      />
    );
  }

  if (kind === "audio") {
    return <audio src={url} controls preload="metadata" aria-label={file.name} className={cn("max-w-full", className)} />;
  }

  // A document the app can show opens in the viewer; anything else downloads, because the API
  // sends it as an attachment.
  const pdf = kind === "pdf";
  const viewable = viewerKind(file) !== null;
  const card = (
    <>
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-md",
          pdf ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-muted text-muted-foreground"
        )}
      >
        {pdf ? <FileText className="size-5" /> : <FileIcon className="size-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{file.name}</span>
        <span className="block text-xs text-muted-foreground">
          {extension(file.name)}, {formatSize(file.size)}
        </span>
      </span>
      {viewable ? <Eye className="size-4 shrink-0 text-muted-foreground" /> : <Download className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  const cardClass = cn(
    "flex min-w-52 items-center gap-3 rounded-lg border bg-card p-2.5 text-left text-card-foreground transition-colors hover:bg-muted",
    className
  );
  if (!viewable) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className={cardClass}>
        {card}
      </a>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Open ${file.name}`} className={cn(cardClass, "w-full")}>
        {card}
      </button>
      {open && <FileViewer file={file} onClose={() => setOpen(false)} />}
    </>
  );
}
