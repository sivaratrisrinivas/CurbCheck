// The free option: open models on Cloudflare Workers AI. 10,000 neurons a day cost nothing, and we stop ourselves well before that.
import { z } from "zod";

/** Neurons per million tokens, in and out. Only models that Cloudflare serves on its free plan. */
export const NEURONS: Record<string, [number, number]> = {
  "@cf/google/gemma-4-26b-a4b-it": [9091, 27273], "@cf/openai/gpt-oss-120b": [31818, 68182], "@cf/openai/gpt-oss-20b": [18182, 27273],
 "@cf/zai-org/glm-4.7-flash": [5500, 36400], "@cf/mistralai/mistral-small-3.1-24b-instruct": [31876, 50488],
};
export const isFree = (model: string) => model.startsWith("@cf/");
export const neurons = (model: string, i: number, o: number) => {
  const p = NEURONS[model];
  if (!p) throw new Error(`no neuron rate known for ${model}; add it to NEURONS so the daily limit works`);
  return (i * p[0] + o * p[1]) / 1e6;
};
/** This process may use up to `limit`. A call's worst case has to fit before it is made. */
export const allowance = { used: 0, limit: Number(process.env.MAX_NEURONS ?? 0) };

/** Open models wrap their JSON in fences or a thought. Take the outermost object. */
export const findJson = (text: string): unknown => {
  const t = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  try { return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return undefined; }
};

export type Said = { text: string; finish: string; tokens_in: number; tokens_out: number };
export async function askFree(model: string, system: string, user: string, schema: z.ZodType, effort: "low" | "medium", maxOut: number): Promise<Said> {
  const shape = JSON.stringify(z.toJSONSchema(schema)), sys = `${system}\n\nAnswer with one JSON object that fits this JSON Schema, and nothing else:\n${shape}`;
  const worst = neurons(model, (sys.length + user.length) / 3, maxOut);
  if (allowance.used + worst > allowance.limit) throw new Error("the free daily allowance would run over our cap");
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`, {
    method: "POST", signal: AbortSignal.timeout(110_000), headers: { authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      model, max_tokens: maxOut, temperature: 0, messages: [{ role: "system", content: sys }, { role: "user", content: user }],
      response_format: { type: "json_schema", json_schema: { name: "answer", schema: z.toJSONSchema(schema), strict: true } }, // Gemma and GLM think until the room runs out if you let them, and never answer.
      ...(model.includes("gpt-oss") ? { reasoning_effort: effort } : { chat_template_kwargs: { enable_thinking: false } }),
    }),
  });
  const body = await r.json().catch(() => ({})) as any;
  if (!r.ok) throw new Error(`Cloudflare answered HTTP ${r.status}: ${JSON.stringify(body.errors ?? body.error ?? body).slice(0, 200)}`);
  const u = body.usage ?? {}, c = body.choices?.[0] ?? {};
  // No token count means we can't tell what it used, so count the worst.
  allowance.used += u.prompt_tokens ? neurons(model, u.prompt_tokens, u.completion_tokens ?? 0) : worst;
  return { text: c.message?.content ?? "", finish: c.finish_reason ?? "", tokens_in: u.prompt_tokens ?? 0, tokens_out: u.completion_tokens ?? 0 };
}
