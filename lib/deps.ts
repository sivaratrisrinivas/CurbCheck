import { drain, realDeps } from "./engine.ts";
import { claude } from "./models.ts";

/** Work the queue. A no-op without a model key, so the site still loads and old replays still open. */
export async function work(only?: string, ms?: number) {
  if (!process.env.ANTHROPIC_API_KEY) return 0;
  return drain(realDeps(claude()), { only, ms });
}
export const ready = () => !!process.env.ANTHROPIC_API_KEY && !!process.env.DATABASE_URL;
