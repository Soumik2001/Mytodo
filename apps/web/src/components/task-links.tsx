"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText, Link as LinkIcon, Plus, Presentation, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** A short name and icon for a link: "Google Doc", "Google Sheet", or the site's address. */
function describe(url: string) {
  try {
    const { hostname, pathname } = new URL(url);
    if (hostname === "docs.google.com") {
      if (pathname.startsWith("/document")) return { label: "Google Doc", Icon: FileText };
      if (pathname.startsWith("/spreadsheets")) return { label: "Google Sheet", Icon: FileSpreadsheet };
      if (pathname.startsWith("/presentation")) return { label: "Google Slides", Icon: Presentation };
    }
    if (hostname === "drive.google.com") return { label: "Google Drive", Icon: LinkIcon };
    return { label: hostname.replace(/^www\./, ""), Icon: LinkIcon };
  } catch {
    return { label: "Link", Icon: LinkIcon };
  }
}

/** Only http and https addresses are links; anything else (javascript: and so on) is refused. */
const isWebLink = (value: string) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

/**
 * A task's links, each on one line that is cut short with "…" however long the address is.
 * With `onChange`, links can be added and removed (in the new-task and edit forms).
 */
export function TaskLinks({ links, onChange }: { links: string[]; onChange?: (links: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  function add() {
    const url = draft.trim();
    if (!url) return;
    if (!isWebLink(url)) return setError("Paste the full link, starting with https://");
    if (links.includes(url)) return setError("That link is already added.");
    if (links.length >= 10) return setError("A task can have up to 10 links.");
    onChange?.([...links, url]);
    setDraft("");
    setError("");
  }

  return (
    <div className="grid min-w-0 gap-2">
      {links.length > 0 && (
        <ul className="grid min-w-0 gap-1">
          {links.map((url) => {
            const { label, Icon } = describe(url);
            return (
              <li key={url} className="flex min-w-0 items-center gap-2 rounded-md border bg-card px-2 py-1.5">
                <Icon className="size-4 shrink-0 text-primary" />
                <a href={url} target="_blank" rel="noopener noreferrer" title={url} className="min-w-0 flex-1 truncate hover:underline">
                  <span className="font-medium">{label}</span> <span className="text-muted-foreground">{url.replace(/^https?:\/\//, "")}</span>
                </a>
                {onChange && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove the link to ${label}`}
                    onClick={() => onChange(links.filter((l) => l !== url))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {onChange && (
        <>
          <div className="flex min-w-0 gap-2">
            <Input
              type="url"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                // Enter adds the link; it must not send the whole form.
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              aria-label="Link to add"
              placeholder="Paste a Google Docs or Sheets link"
              className="h-9 min-w-0 flex-1"
            />
            <Button type="button" variant="outline" className="h-9 shrink-0" onClick={add}>
              <Plus />
              Add link
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** Text with any web addresses in it turned into links that wrap instead of stretching the page. */
export function Linkified({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s<>"']+)/g).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">
        {part}
      </a>
    ) : (
      part
    )
  );
}
