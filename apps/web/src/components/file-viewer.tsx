"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { fileUrl, formatSize, type FileInfo } from "@/lib/data";

export type ViewerKind = "image" | "video" | "audio" | "pdf" | "word" | "sheet" | "csv" | "text";

const TEXT_TYPES = ["txt", "md", "log", "json", "xml", "yml", "yaml", "ini", "sql", "css", "js", "ts", "html"];

/**
 * How a file can be shown inside the app, or null when it can only be downloaded
 * (old .doc and .xls files, PowerPoint, archives and so on).
 */
export function viewerKind(file: Pick<FileInfo, "name" | "mime">): ViewerKind | null {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (/^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(file.mime)) return "image";
  if (file.mime.startsWith("video/")) return "video";
  if (file.mime.startsWith("audio/")) return "audio";
  if (file.mime === "application/pdf" || ext === "pdf") return "pdf";
  if (ext === "docx") return "word";
  if (ext === "xlsx") return "sheet";
  if (ext === "csv") return "csv";
  if (TEXT_TYPES.includes(ext) || file.mime === "text/plain") return "text";
  return null;
}

type Table = { name: string; rows: string[][] };
// Enough to read a document comfortably without freezing the page on a huge sheet.
const MAX_ROWS = 1000;
const MAX_TEXT = 500_000;

/** Splits CSV text into rows, honouring quoted cells with commas, quotes and line breaks in them. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const show = (value: unknown) =>
  value == null ? "" : value instanceof Date ? value.toLocaleDateString("en-GB") : String(value);

type Loaded =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "pdf"; url: string }
  | { state: "word" }
  | { state: "tables"; tables: Table[] }
  | { state: "text"; text: string; cut: boolean };

/** Opens a file inside the app: pictures, video, sound, PDF, Word, Excel, CSV and plain text. */
export function FileViewer({ file, onClose }: { file: FileInfo; onClose: () => void }) {
  const url = fileUrl(file.id);
  const kind = viewerKind(file);
  const native = kind === "image" || kind === "video" || kind === "audio";
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [sheet, setSheet] = useState(0);
  const page = useRef<HTMLDivElement>(null);

  // Documents are fetched here and drawn by the browser, so nothing has to be downloaded or
  // opened in another program. The sign-in cookie goes along, as it does for every file.
  useEffect(() => {
    if (!kind || native) return;
    let stale = false;
    let objectUrl: string | undefined;
    (async () => {
      const response = await fetch(url, { credentials: "include" });
      if (!response.ok) throw new Error(response.status === 404 ? "This file is no longer available." : "The file could not be loaded.");
      const blob = await response.blob();
      if (stale) return;
      if (kind === "pdf") {
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setLoaded({ state: "pdf", url: objectUrl });
      } else if (kind === "word") {
        const { renderAsync } = await import("docx-preview");
        if (stale || !page.current) return;
        page.current.replaceChildren();
        await renderAsync(blob, page.current, undefined, { inWrapper: true, ignoreLastRenderedPageBreak: true });
        if (!stale) setLoaded({ state: "word" });
      } else if (kind === "sheet") {
        const { default: readXlsxFile } = await import("read-excel-file/browser");
        const sheets = await readXlsxFile(blob);
        if (!stale) setLoaded({ state: "tables", tables: sheets.map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map(show)) })) });
      } else {
        const text = await blob.slice(0, MAX_TEXT).text();
        if (stale) return;
        if (kind === "csv") setLoaded({ state: "tables", tables: [{ name: file.name, rows: parseCsv(text) }] });
        else setLoaded({ state: "text", text, cut: blob.size > MAX_TEXT });
      }
    })().catch((e) => !stale && setLoaded({ state: "error", message: e instanceof Error ? e.message : "The file could not be shown." }));
    return () => {
      stale = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, kind, native, file.name]);

  const table = loaded.state === "tables" ? loaded.tables[Math.min(sheet, loaded.tables.length - 1)] : null;
  const columns = table ? Math.max(0, ...table.rows.slice(0, MAX_ROWS).map((r) => r.length)) : 0;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[90dvh] max-w-[min(96vw,76rem)] flex-col gap-3 sm:max-w-[min(96vw,76rem)]">
        <div className="flex items-center gap-3 pr-8">
          <DialogTitle className="min-w-0 flex-1 truncate">{file.name}</DialogTitle>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary"
          >
            <Download className="size-4" />
            Download, {formatSize(file.size)}
          </a>
        </div>

        {loaded.state === "tables" && loaded.tables.length > 1 && (
          <div role="tablist" aria-label="Sheets" className="flex gap-1 overflow-x-auto">
            {loaded.tables.map((t, i) => (
              <button
                key={t.name}
                type="button"
                role="tab"
                aria-selected={i === sheet}
                onClick={() => setSheet(i)}
                className={cn(
                  "h-8 shrink-0 rounded-md px-3 text-sm font-medium text-muted-foreground hover:text-foreground",
                  i === sheet && "bg-primary-soft text-primary hover:text-primary"
                )}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}

        <div className="relative min-h-0 flex-1 overflow-auto rounded-lg border bg-muted/40">
          {kind === "image" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={file.name} className="mx-auto max-h-full max-w-full object-contain" />
          )}
          {kind === "video" && <video src={url} controls autoPlay className="mx-auto max-h-full max-w-full bg-black" />}
          {kind === "audio" && (
            <div className="flex h-full items-center justify-center p-6">
              <audio src={url} controls autoPlay className="w-full max-w-xl" />
            </div>
          )}
          {!kind && (
            <p className="p-6 text-muted-foreground">
              This type of file cannot be shown here. Use Download to open it in its own program.
            </p>
          )}

          {!native && kind && loaded.state === "loading" && <p className="p-6 text-muted-foreground">Opening the file…</p>}
          {loaded.state === "error" && <p className="p-6 font-medium text-destructive">{loaded.message}</p>}
          {loaded.state === "pdf" && <iframe src={loaded.url} title={file.name} className="size-full bg-white" />}
          {/* docx-preview draws the pages into this box. They are white pages, as in Word. */}
          {kind === "word" && <div ref={page} className={cn("docx-pages", loaded.state !== "word" && "hidden")} />}
          {table && (
            <table className="border-collapse bg-card text-sm">
              <tbody>
                {table.rows.slice(0, MAX_ROWS).map((row, r) => (
                  <tr key={r} className={cn(r === 0 && "sticky top-0 bg-muted font-semibold")}>
                    <td className="border px-2 py-1 text-right text-xs text-muted-foreground select-none">{r + 1}</td>
                    {Array.from({ length: columns }, (_, c) => (
                      <td key={c} className="max-w-96 border px-2 py-1 align-top whitespace-pre-wrap">
                        {row[c] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {loaded.state === "text" && <pre className="p-4 text-sm break-words whitespace-pre-wrap">{loaded.text}</pre>}
        </div>

        {table && table.rows.length > MAX_ROWS && (
          <p className="text-sm text-muted-foreground">
            Showing the first {MAX_ROWS} of {table.rows.length} rows. Download the file to see the rest.
          </p>
        )}
        {loaded.state === "text" && loaded.cut && (
          <p className="text-sm text-muted-foreground">Showing the start of a long file. Download it to see the rest.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
