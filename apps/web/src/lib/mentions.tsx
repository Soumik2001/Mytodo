import type { ReactNode } from "react";

/** Characters that may be typed after "@" while choosing someone: letters, digits and one space. */
const TYPING = /(^|\s)@([\p{L}\p{N}.'-]*(?: [\p{L}\p{N}.'-]*)?)$/u;

/**
 * If the text just before the cursor is an "@" being typed, returns where the "@" is and what
 * has been typed after it. Otherwise null.
 */
export function mentionAt(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const found = TYPING.exec(text.slice(0, caret));
  return found
    ? { start: caret - found[2].length - 1, query: found[2].toLowerCase() }
    : null;
}

/** A message's text with each "@Name" of a mentioned person made to stand out. */
export function withMentions(
  text: string,
  names: string[],
  className: string,
): ReactNode {
  if (!names.length) return text;
  const escaped = names
    .sort((a, b) => b.length - a.length) // the longest first, so "Sam" does not cut "Samir" short
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = text.split(
    new RegExp(`(@(?:${escaped.join("|")})(?![\\p{L}\\p{N}]))`, "giu"),
  );
  // split() with a capturing group puts the matches at the odd positions.
  return parts.map((part, i) =>
    i % 2 ? (
      <span key={i} className={className}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}
