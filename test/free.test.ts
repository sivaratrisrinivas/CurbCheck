import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { allowance, findJson, neurons } from "../lib/cloudflare.ts";
import { claude, ModelStopped } from "../lib/models.ts";

const real = globalThis.fetch, G = "@cf/google/gemma-4-26b-a4b-it";
const answers = (text: string, finish = "stop") => { let calls = 0; globalThis.fetch = (async () => { calls++; return Response.json({ choices: [{ message: { content: text }, finish_reason: finish }], usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } }); }) as typeof fetch; return () => calls; };
process.env.APP_SECRET ??= "test"; process.env.READER_MODEL = process.env.PLANNER_MODEL = G; delete process.env.ANTHROPIC_API_KEY;
afterEach(() => { globalThis.fetch = real; Object.assign(allowance, { used: 0, limit: 0 }); });

test("a free model needs no Claude key, costs $0 and is counted in neurons", async () => {
  allowance.limit = 20_000; answers('```json\n{"why":"enough","actions":[{"tool":"write_verdict","query":null}]}\n```');
  const r = await claude().decide("{}");
  assert.equal(r.usage.cost_usd, 0); assert.equal(r.value.actions[0]!.tool, "write_verdict"); assert.equal(allowance.used, 9091);
});
test("no call goes out once it could pass our daily cap", async () => {
  Object.assign(allowance, { limit: 100, used: 99 }); const calls = answers("{}");
  await assert.rejects(claude().decide("{}"), /cap/); assert.equal(calls(), 0);
});
test("an answer that doesn't fit the form stops the step, tokens counted", async () => {
  allowance.limit = 20_000; answers('{"why":"x","actions":[{"tool":"rm_rf","query":null}]}');
  await assert.rejects(claude().decide("{}"), (e) => e instanceof ModelStopped && e.usage.tokens_in === 1_000_000);
});
test("JSON is found under a thought and a fence, and nothing else counts", () => {
  assert.deepEqual(findJson('<think>{"a":0}</think>```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(findJson("sorry"), undefined); assert.throws(() => neurons("@cf/unknown", 1, 1), /rate/);
});
