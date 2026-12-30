// Query-side embeddings. The provider must match the one ingest/embed.py used.
const DIMS = 256;

export async function embedQuery(text: string): Promise<string> {
  const provider = process.env.EMBED_PROVIDER ?? "cloudflare";
  const v = provider === "voyage" ? await voyage(text) : provider === "cloudflare" ? await cloudflare(text) : null;
  if (!v) throw new Error(`EMBED_PROVIDER "${provider}" cannot embed queries`);
  return `[${v.slice(0, DIMS).join(",")}]`;
}

async function post(url: string, token: string | undefined, body: unknown) {
  const r = await fetch(url, {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`embedding call failed: HTTP ${r.status}`);
  return r.json() as Promise<any>;
}

async function cloudflare(text: string): Promise<number[]> {
  const r = await post(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/google/embeddinggemma-2`,
    process.env.CLOUDFLARE_AI_TOKEN, { input: [`task: search result | query: ${text}`], dimensions: DIMS });
  return (r.result ?? r).data[0].embedding;
}

async function voyage(text: string): Promise<number[]> {
  const r = await post("https://api.voyageai.com/v1/embeddings", process.env.VOYAGE_API_KEY,
    { input: [text], model: "voyage-4-lite", input_type: "query", output_dimension: DIMS });
  return r.data[0].embedding;
}
