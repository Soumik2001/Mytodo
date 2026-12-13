"use client";

import { useEffect, useRef, useState } from "react";
import { Car, Clock, Coffee, Flag, Hash, Lightbulb, PawPrint, Search, Smile, Trophy } from "lucide-react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { loadEmoji, recentEmoji, rememberEmoji, type EmojiGroup } from "@/lib/emoji";

const groupIcons: Record<string, typeof Smile> = {
  Recent: Clock,
  "Smileys & People": Smile,
  "Animals & Nature": PawPrint,
  "Food & Drink": Coffee,
  Activities: Trophy,
  "Travel & Places": Car,
  Objects: Lightbulb,
  Symbols: Hash,
  Flags: Flag,
};

function EmojiGrid({ emojis, onPick }: { emojis: { emoji: string; name?: string }[]; onPick: (emoji: string) => void }) {
  return (
    <div className="grid grid-cols-8 gap-0.5">
      {emojis.map((e) => (
        <button
          key={e.emoji}
          type="button"
          title={e.name}
          aria-label={e.name ?? e.emoji}
          onClick={() => onPick(e.emoji)}
          className="flex aspect-square items-center justify-center rounded-md text-2xl leading-none hover:bg-muted"
        >
          {e.emoji}
        </button>
      ))}
    </div>
  );
}

/** Every emoji in groups, with a row of group icons, a search box and the ones used recently. */
function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const [groups, setGroups] = useState<EmojiGroup[] | null>(null);
  const [recent, setRecent] = useState(recentEmoji);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stale = false;
    loadEmoji().then((g) => !stale && setGroups(g));
    return () => {
      stale = true;
    };
  }, []);

  const pick = (emoji: string) => {
    setRecent(rememberEmoji(emoji));
    onPick(emoji);
  };

  const sections = [
    ...(recent.length ? [{ name: "Recent", emojis: recent.map((emoji) => ({ emoji })) }] : []),
    ...(groups ?? []),
  ];
  const current = active || sections[0]?.name;
  const q = query.trim().toLowerCase();
  const found = q && groups ? groups.flatMap((g) => g.emojis).filter((e) => e.name.includes(q)).slice(0, 120) : null;

  // Clicking a group icon scrolls to that group. The scroll happens in an effect, after the
  // sections are back on screen in case a search was showing.
  const [jump, setJump] = useState<{ name: string } | null>(null);
  useEffect(() => {
    if (!jump) return;
    const section = [...(scroller.current?.querySelectorAll<HTMLElement>("[data-group]") ?? [])].find(
      (el) => el.dataset.group === jump.name
    );
    section?.scrollIntoView({ block: "start" });
  }, [jump]);
  const jumpTo = (name: string) => {
    setQuery("");
    setActive(name);
    setJump({ name });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label="Emoji groups" className="flex border-b px-1">
        {sections.map((s) => {
          const Icon = groupIcons[s.name] ?? Smile;
          return (
            <button
              key={s.name}
              type="button"
              role="tab"
              aria-selected={!found && current === s.name}
              aria-label={s.name}
              title={s.name}
              onClick={() => jumpTo(s.name)}
              className={cn(
                "flex h-10 flex-1 items-center justify-center border-b-2 border-transparent text-muted-foreground hover:text-foreground",
                !found && current === s.name && "border-primary text-primary"
              )}
            >
              <Icon className="size-5" />
            </button>
          );
        })}
      </div>

      <div className="relative m-2">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search emoji"
          placeholder="Search emoji"
          className="h-9 rounded-full pl-9 max-md:h-10"
        />
      </div>

      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-2"
        onScroll={(e) => {
          // The group icon that is lit follows what is scrolled into view.
          const top = e.currentTarget.scrollTop + 12;
          const headings = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-group]")];
          const reached = headings.filter((h) => h.offsetTop - e.currentTarget.offsetTop <= top).at(-1);
          if (reached && reached.dataset.group !== current) setActive(reached.dataset.group!);
        }}
      >
        {!groups && <p className="p-2 text-muted-foreground">Loading emoji…</p>}
        {found &&
          (found.length ? (
            <EmojiGrid emojis={found} onPick={pick} />
          ) : (
            <p className="p-2 text-muted-foreground">No emoji found for “{query.trim()}”.</p>
          ))}
        {!found &&
          sections.map((s) => (
            <section key={s.name} data-group={s.name}>
              <h3 className="px-1 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{s.name}</h3>
              <EmojiGrid emojis={s.emojis} onPick={pick} />
            </section>
          ))}
      </div>
    </div>
  );
}

type Gif = { id: string; title: string; preview: string; width: number; height: number };

/** GIF search through the API (which asks GIPHY). Clicking a result hands it to `onPick`. */
function GifPanel({ onPick }: { onPick: (gif: Gif) => void }) {
  const [query, setQuery] = useState("");
  // null while loading; a string when the API explains why there are no results (for example, no key yet).
  const [result, setResult] = useState<Gif[] | string | null>(null);

  // Search a moment after typing stops. An empty box shows what is trending.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(
      () =>
        api<Gif[]>(`/gifs?q=${encodeURIComponent(query.trim())}`)
          .then((gifs) => !stale && setResult(gifs))
          .catch((e) => !stale && setResult(e instanceof Error ? e.message : "GIF search did not work")),
      query ? 350 : 0
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative m-2">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setResult(null);
          }}
          aria-label="Search GIFs"
          placeholder="Search GIFs"
          autoFocus
          className="h-9 rounded-full pl-9 max-md:h-10"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        {result === null && <p className="p-2 text-muted-foreground">Searching…</p>}
        {typeof result === "string" && (
          <div className="grid gap-1 p-2 text-muted-foreground">
            <p>{result}</p>
            <p>You can still send a GIF you already have: attach it, drag it in or paste it.</p>
          </div>
        )}
        {Array.isArray(result) && result.length === 0 && <p className="p-2 text-muted-foreground">No GIFs found for that.</p>}
        {Array.isArray(result) && (
          <div className="columns-3 gap-1">
            {result.map((gif) => (
              <button
                key={gif.id}
                type="button"
                onClick={() => onPick(gif)}
                title={gif.title}
                className="mb-1 block w-full overflow-hidden rounded-md bg-muted hover:opacity-80"
              >
                {/* Previews come straight from GIPHY; the GIF that is sent is stored on this server. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={gif.preview}
                  alt={gif.title || "GIF"}
                  loading="lazy"
                  width={gif.width || undefined}
                  height={gif.height || undefined}
                  className="h-auto w-full"
                />
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="px-3 pt-1 text-right text-xs text-muted-foreground">Powered by GIPHY</p>
    </div>
  );
}

export type PickerMode = "emoji" | "gif";

/**
 * The popup above the message box: emoji or GIFs, switched with the control at the bottom.
 * It closes on Escape or a click outside it; the button that opens it is marked
 * data-picker-toggle so that clicking it again closes rather than reopens.
 */
export function ChatPicker({
  mode,
  onMode,
  onEmoji,
  onGif,
  onClose,
}: {
  mode: PickerMode;
  onMode: (mode: PickerMode) => void;
  onEmoji: (emoji: string) => void;
  onGif: (gif: Gif) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      const target = e.target as Element;
      if (!box.current?.contains(target) && !target.closest("[data-picker-toggle]")) onClose();
    };
    const escape = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [onClose]);

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={mode === "emoji" ? "Emoji" : "GIFs"}
      className="absolute bottom-full left-2 z-20 mb-2 flex h-[26rem] max-h-[60dvh] w-[23rem] max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg"
    >
      {mode === "emoji" ? <EmojiPanel onPick={onEmoji} /> : <GifPanel onPick={onGif} />}
      <div className="flex justify-center border-t p-2">
        <div role="tablist" aria-label="Emoji or GIFs" className="inline-flex overflow-hidden rounded-full border">
          {(["emoji", "gif"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => onMode(m)}
              className={cn(
                "flex h-8 w-14 items-center justify-center text-xs font-bold tracking-wide text-muted-foreground hover:text-foreground",
                m === "gif" && "border-l",
                mode === m && "bg-muted text-foreground"
              )}
            >
              {m === "emoji" ? <Smile className="size-4" aria-label="Emoji" /> : "GIF"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
