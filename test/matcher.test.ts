// The real matcher code against a stand-in for the API on this machine: free, and it shows exactly what each call is sent.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { oneFault } from "../lib/evidence.ts";
import { claude } from "../lib/models.ts";

const answers: unknown[] = [], sent: any[] = [];
const api = createServer(async (req, res) => {
  let body = ""; for await (const x of req) body += x;
  sent.push(JSON.parse(body));
  res.setHeader("content-type", "application/json").end(JSON.stringify({ id: "x", type: "message", role: "assistant", model: "x", stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 100 }, content: [{ type: "text", text: JSON.stringify(answers.shift()) }] }));
});
await new Promise<void>((r) => api.listen(0, "127.0.0.1", r));
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(api.address() as any).port}`;
process.env.ANTHROPIC_API_KEY = "stand-in";
process.env.READER_MODEL = "claude-haiku-5-5";
after(() => api.close());

const pilot = JSON.parse(readFileSync(new URL("./fixtures/unbacked.json", import.meta.url), "utf8"))["new-10"].complaints as { id: number; body: string }[];

test("real words about the wrong part are thrown out by a second reader with no tools", async () => {
  answers.push({ matches: [
    { id: 11574041, words: "The rear suspension got detached" }, // real, but the rear
    { id: 11527807, words: "the front suspension collapsed" },   // not in the complaint
    { id: 999, words: "The rear suspension got detached" },      // no such complaint
  ] }, { lines: [] });
  const r = await claude().match("front suspension broke", pilot);
  assert.deepEqual(r.value.matches, []);
  assert.equal(sent.length, 2);
  const check = sent[1].messages[0].content as string;
  assert.ok(check.includes('1. "The rear suspension got detached"') && !check.includes("2. "), "it sees only words that are really there");
  assert.ok(!check.includes("Part # 50300"), "and none of the rest of the complaint");
  assert.ok(sent.every((s) => !s.tools));
  assert.equal(r.usage.cost_usd, 2 * (1000 * 0.1 + 100 * 0.5) / 1e6, "both calls are on the bill");
});

test("words that say it are kept, and nothing to check means no second call", async () => {
  sent.length = 0;
  answers.push({ matches: [{ id: 11574041, words: "The rear suspension got detached" }] }, { lines: [1] }, { matches: [] });
  assert.deepEqual((await claude().match("rear suspension broke", pilot)).value.matches, [{ id: 11574041, words: "The rear suspension got detached" }]);
  assert.deepEqual((await claude().match("front suspension broke", pilot)).value.matches, []);
  assert.equal(sent.length, 3);
});

test("a search for several failures becomes a search for the first", () => {
  assert.equal(oneFault("engine timing chain stretched, check engine light, loss of power or stalling"), "engine timing chain stretched");
  assert.equal(oneFault("power steering leak, pump whine or steering suddenly hard to turn"), "power steering leak");
  assert.equal(oneFault("transmission slipping"), "transmission slipping");
});
