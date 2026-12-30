// A complaint counts only for the failure its owner's own words describe.
import { flat } from "./form.ts";

export type Match = { id: number; words: string };

/** One search, one failure. The planner is asked for one; if it still lists several, only the first is searched. */
export const oneFault = (query: string) => query.split(/\s*(?:[,;/]|\bor\b|\band\b)\s*/i).find((x) => x.trim()) ?? query;

/** Keep a match only if its words really are in that complaint, one per complaint. An id we didn't show can't come back. */
export function inTheirWords(matches: Match[], shown: { id: number; body: string }[]): Match[] {
  return shown.flatMap((c) => {
    const m = matches.find((x) => x.id === c.id), words = m ? flat(m.words) : "";
    return m && words.length >= 8 && words.length <= 240 && words.includes(" ") && flat(c.body).includes(words) ? [{ id: c.id, words: m.words.trim() }] : [];
  });
}
