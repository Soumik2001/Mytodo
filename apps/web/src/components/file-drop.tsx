"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Wraps part of a page so files can be dragged onto it, or pasted while it has the cursor.
 * While a file is over it, a dashed "drop here" panel covers the area.
 */
export function FileDrop({
  onFiles,
  label = "Drop the files to attach them",
  className,
  children,
}: {
  onFiles: (files: File[]) => void;
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  // Dragging text or a link around the page must not light the drop area up.
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  return (
    <div
      className={cn("relative", className)}
      onDragEnter={(e) => hasFiles(e) && setOver(true)}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault(); // without this the browser opens the file instead of dropping it here
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
      onPaste={(e) => {
        // A copied screenshot or file is attached; pasted text goes into the box as usual.
        const files = Array.from(e.clipboardData.files);
        if (!files.length) return;
        e.preventDefault();
        onFiles(files);
      }}
    >
      {children}
      {over && (
        <div className="pointer-events-none absolute -inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-primary-soft/95 text-primary">
          <Upload className="size-8" />
          <p className="font-semibold">{label}</p>
        </div>
      )}
    </div>
  );
}
