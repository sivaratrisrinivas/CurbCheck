// The first thing a buyer sees: what the seller said, and what an owner of the same car said about it.
// Both are strangers' words. They go to the page and nowhere else: no planner, no ledger.
export type Opening =
  | { kind: "attack" }
  | { kind: "reply"; seller: string; owner: { id: number; text: string } }
  | { kind: "few" | "no_owner"; seller: string }
  | { kind: "no_claim" };
export type Pair = { seller: string; id: number; owner: string };

/** Below this many complaints on file, silence says nothing. */
export const FEW = 15;

const tidy = (s: string) => s.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const PRIVATE = /XXX|https?:|www\.|@|\d{3}[-. )]{1,2}\d{3}[-. ]\d{4}|\b[A-HJ-NPR-Z0-9]{17}\b/;

/** Find the quote in its source, then widen it to whole sentences, so a cut can't turn its meaning round. Null if it isn't there word for word. */
export function wholeSentence(source: string, quote: string, max: number): string | null {
  const s = tidy(source), q = tidy(quote), at = q ? s.indexOf(q) : -1;
  if (at < 0) return null;
  const before = [...s.slice(0, at).matchAll(/[.!?]["”)]*\s+|\n/g)].at(-1);
  const from = before ? before.index + before[0].length : 0;
  const end = /[.!?]["”)]*(?=\s|$)|\n|$/.exec(s.slice(at + q.length - 1))!;
  const out = s.slice(from, at + q.length - 1 + end.index + end[0].length).trim();
  return words(out) >= 2 && words(out) <= max && !PRIVATE.test(out) ? out : null;
}

/** "condition: excellent, fuel: gas" is a form somebody filled in, not a claim. */
export const isClaim = (s: string) => (s.match(/\w: /g) ?? []).length < 2;

export function chooseOpening(listing: string, attacked: boolean, total: number, records: { id: number; body: string }[], pairs: Pair[], claim: string | null): Opening {
  if (attacked) return { kind: "attack" }; // an ad that gives orders doesn't get to speak first
  for (const p of pairs) {
    const seller = wholeSentence(listing, p.seller, 25), record = records.find((r) => r.id === p.id);
    const text = record && wholeSentence(record.body, p.owner, 45);
    if (seller && isClaim(seller) && text) return { kind: "reply", seller, owner: { id: p.id, text } };
  }
  const seller = [claim, ...pairs.map((p) => p.seller)].flatMap((c) => (c ? wholeSentence(listing, c, 25) ?? [] : [])).filter(isClaim)[0];
  return seller ? { kind: total < FEW ? "few" : "no_owner", seller } : { kind: "no_claim" };
}
