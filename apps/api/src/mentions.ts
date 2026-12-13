/**
 * Who a chat message mentions: every member whose full name appears in it after an "@".
 * The name must end at a word boundary, so "@Sam" does not also mention "Samir".
 * Capital and small letters are treated the same.
 */
export function findMentions(text: string, members: { id: number; name: string }[]): number[] {
  const lower = text.toLowerCase();
  return members
    .filter((m) => {
      const needle = `@${m.name.trim().toLowerCase()}`;
      if (needle === '@') return false;
      for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, at + 1)) {
        const next = lower[at + needle.length];
        if (next === undefined || !/[\p{L}\p{N}]/u.test(next)) return true;
      }
      return false;
    })
    .map((m) => m.id);
}
