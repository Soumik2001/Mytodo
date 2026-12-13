/** True for a message that is nothing but a few emoji, which chat shows larger. */
export function isOnlyEmoji(text: string) {
  const trimmed = text.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 24 &&
    /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|\s)+$/u.test(trimmed) &&
    /\p{Extended_Pictographic}/u.test(trimmed)
  );
}

export type Emoji = { emoji: string; name: string };
export type EmojiGroup = { name: string; emojis: Emoji[] };

// The groups shown in the picker, in order, and which groups of the Unicode list each one takes.
const GROUPS: [name: string, from: string[]][] = [
  ["Smileys & People", ["Smileys & Emotion", "People & Body"]],
  ["Animals & Nature", ["Animals & Nature"]],
  ["Food & Drink", ["Food & Drink"]],
  ["Activities", ["Activities"]],
  ["Travel & Places", ["Travel & Places"]],
  ["Objects", ["Objects"]],
  ["Symbols", ["Symbols"]],
  ["Flags", ["Flags"]],
];

let cache: Promise<EmojiGroup[]> | null = null;

/**
 * Every emoji with its name, grouped for the picker. The list (about 400 KB) is loaded the
 * first time the picker opens, not with the page.
 */
export function loadEmoji(): Promise<EmojiGroup[]> {
  cache ??= import("unicode-emoji-json/data-by-group.json").then((module) => {
    const source = module.default as { name: string; emojis: { emoji: string; name: string; emoji_version: string }[] }[];
    // Windows has no flag emoji (it shows two letters instead), so the group is left out there.
    const noFlags = /Win/i.test(navigator.platform);
    return GROUPS.filter(([name]) => !(noFlags && name === "Flags")).map(([name, from]) => ({
      name,
      emojis: source
        .filter((group) => from.includes(group.name))
        .flatMap((group) => group.emojis)
        // Newer emoji than this show as empty boxes on many computers and phones.
        .filter((e) => Number(e.emoji_version) <= 15)
        .map((e) => ({ emoji: e.emoji, name: e.name })),
    }));
  });
  return cache;
}

const RECENT_KEY = "mytodo-recent-emoji";

export function recentEmoji(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((e) => typeof e === "string").slice(0, 16) : [];
  } catch {
    return [];
  }
}

/** Puts an emoji at the front of the recent list and returns the new list. */
export function rememberEmoji(emoji: string): string[] {
  const next = [emoji, ...recentEmoji().filter((e) => e !== emoji)].slice(0, 16);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the picker still works, it just forgets.
  }
  return next;
}
