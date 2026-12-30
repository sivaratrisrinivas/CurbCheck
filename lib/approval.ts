// The human key for tier 2. A token is good for one exact message, on one step, for ten minutes, once.
// "Once" is enforced by the engine: using it flips the step out of `locked`, and only one caller can win that.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** One server secret for everything signed. The database URL is already secret, so there is no extra key to set up. */
export const secret = () => {
  const s = process.env.APP_SECRET ?? process.env.DATABASE_URL;
  if (!s) throw new Error("DATABASE_URL is not set");
  return s;
};
const hmac = (s: string) => createHmac("sha256", secret()).update(s).digest("base64url");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const stable = (v: unknown): string => v && typeof v === "object" && !Array.isArray(v)
  ? `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => JSON.stringify(k) + stable(x)).join()}}`
  : Array.isArray(v) ? `[${v.map(stable).join()}]` : JSON.stringify(v);
const hash = (payload: unknown) => createHash("sha256").update(stable(payload)).digest("base64url");

export function mint(run: string, seq: number, payload: unknown, now = Date.now()): string {
  const expires = now + 10 * 60_000;
  return `${expires}.${hmac(`approve|${run}|${seq}|${hash(payload)}|${expires}`)}`;
}

export function valid(token: string, run: string, seq: number, payload: unknown, now = Date.now()): boolean {
  const [expires, sig] = token.split(".");
  return !!sig && Number(expires) > now && same(sig, hmac(`approve|${run}|${seq}|${hash(payload)}|${expires}`));
}

/** Replays are public, so holding the URL must not be enough to approve. The creator's browser keeps this. */
export const ownerKey = (run: string) => hmac(`owner|${run}`);
export const isOwner = (run: string, key: string | undefined) => !!key && same(key, ownerKey(run));
export const hashIp = (ip: string) => hmac(`ip|${ip}`).slice(0, 22);
