// The durable worker. Postgres is the queue, the checkpoint and the lock.
//
//   claim a ready run (SKIP LOCKED) -> work out the next step from the steps already done -> run it -> commit -> repeat
//
// Nothing is remembered between steps except what is in the database, so a worker can die at any moment
// and the next one continues from the same place.
import { randomBytes } from "node:crypto";
import { valid } from "./approval.ts";
import { q, tx } from "./db.ts";
import { inTheirWords, oneFault, type Match } from "./evidence.ts";
import { checkFacts } from "./facts.ts";
import { chooseOpening } from "./opening.ts";
import { citedIds, emptyLedger, foldContradiction, foldFacts, foldFinding, foldVerified, IDS_PER_SEARCH, MAX_SEARCHES, roughTokens, type Ledger } from "./ledger.ts";
import { leaksCanary, ModelStopped, type Answer, type Decision, type Job, type Models, type Usage, type Verdict } from "./models.ts";
import { decodeVin, getRecalls } from "./nhtsa.ts";
import { overview, resolveCar, searchCar, type Car, type Complaint } from "./search.ts";

export type Step = {
  run_id: string; seq: number; name: string; tier: number; status: "running" | "locked" | "done" | "refused" | "error"; attempt: number;
  input: any; output: any; model: string | null; tokens_in: number; tokens_out: number; cost_usd: number; started_at: string; ended_at: string | null;
};
export type Run = { id: string; kind: string; status: string; ledger: Ledger; created_at: string };

/** What each tool may do. 0 looks things up, 1 writes a draft, 2 touches the outside world and needs a human. */
export const TIER: Record<string, 0 | 1 | 2> = {
  read_listing: 0, read_reply: 0, decode_vin: 0, get_recalls: 0, count_complaints: 0, search_complaints: 0, find_answer: 0, compact: 0, decide: 0,
  write_verdict: 1, send_seller_message: 2, confirm_deposit: 2,
};
export const LIMITS = {
  listing: 6000, reply: 2000, replies: 10, attempts: 3, decisions_per_round: 3,
  run_usd: Number(process.env.MAX_RUN_USD ?? 0.5), day_usd: Number(process.env.MAX_DAY_USD ?? 2), total_usd: Number(process.env.MAX_TOTAL_USD ?? Infinity), runs_per_ip_day: Number(process.env.MAX_RUNS_PER_IP ?? 8),
};
const LEASE = "2 minutes";
const JOB: Record<string, Job> = { find_answer: "answer", read_listing: "read", read_reply: "read", decide: "decide", search_complaints: "match", write_verdict: "verdict" };

export type Deps = {
  models: Models;
  decodeVin: typeof decodeVin; getRecalls: typeof getRecalls;
  resolveCar: typeof resolveCar; overview: typeof overview; searchCar: typeof searchCar;
  /** Called at named moments. Tests use it to pull the plug; the app leaves it out. */
  at?: (point: string) => Promise<void> | void;
};
export const realDeps = (models: Models): Deps => ({ models, decodeVin, getRecalls, resolveCar, overview, searchCar });

type Next = { name: string; input: any };
const newId = () => randomBytes(9).toString("base64url").replace(/[-_]/g, "x");

export async function createRun(listing: string, vin: string | null, kind = "check", ipHash: string | null = null): Promise<string> {
  const id = newId();
  await tx(async (c) => {
    await q("insert into runs (id, kind, ledger, ip_hash) values ($1,$2,$3,$4)", [id, kind, emptyLedger(), ipHash], c);
    await q("insert into steps (run_id, seq, name, input, attempt) values ($1, 1, 'read_listing', $2, 0)", [id, { listing, vin }], c);
  });
  return id;
}

export const getRun = async (id: string) => (await q<Run>("select id, kind, status, ledger, created_at from runs where id = $1", [id]))[0];
export const getSteps = (id: string) => q<Step>("select * from steps where run_id = $1 order by seq", [id]);

/** Before the planner gets a say, code searches the faults this car's owners report most. It counted those itself, in names we wrote. */
const ownSearch = (round: Pick<Step, "name" | "output">[], l: Ledger): Next | null => {
  const query = round.find((s) => s.name === "count_complaints")?.output.often?.[round.filter((s) => s.name === "search_complaints").length];
  return l.car && query ? { name: "search_complaints", input: { query } } : null;
};

/** The whole state machine: given what has happened, what happens next? Pure, so it can be tested on its own. */
/** The ad names a car we have no complaints for. Its name is still the ad's words, so the planner gets our sentence instead. */
const unfiled = (l: Ledger, named: unknown) => (named ? foldVerified(l, ["The ad gives the car's make and model, but no owner complaint is on file under that name for that year. That may only be a spelling we don't know, so it says nothing about the car. Don't ask which car it is, and don't tell the buyer that owners have no complaints"]) : l);

export function nextStep(steps: Pick<Step, "name" | "status" | "output" | "input">[], ledger: Ledger): Next | "waiting_human" | "waiting_seller" {
  const last = steps.at(-1)!;
  if (last.status === "running") return { name: last.name, input: last.input }; // unfinished: do it again
  if (last.status === "locked") return "waiting_human";

  switch (last.name) {
    case "read_listing": return { name: "decode_vin", input: { vin: last.output.vin } };
    case "decode_vin": return { name: "get_recalls", input: { car: ledger.car } };
    case "get_recalls": return { name: "count_complaints", input: { car: ledger.car } };
    case "read_reply": return { name: "compact", input: {} };
    case "compact": return { name: "decide", input: {} };
    case "write_verdict": // the opening is found once, for the listing. After a reply the run goes straight to the gate
      if (!steps.some((s) => s.name === "read_reply" || s.name === "find_answer")) return { name: "find_answer", input: {} };
      return { name: "send_seller_message", input: { text: messageFrom(last.output) } };
    case "find_answer": return { name: "send_seller_message", input: { text: messageFrom(steps.findLast((s) => s.name === "write_verdict")!.output) } };
    case "send_seller_message": return "waiting_seller";
  }
  // Otherwise we are working through the actions of the latest decision.
  const round = steps.slice(steps.findLastIndex((s) => s.name === "read_listing" || s.name === "read_reply"));
  const at = round.findLastIndex((s) => s.name === "decide");
  if (at === -1) return ownSearch(round, ledger) ?? { name: "decide", input: {} };
  const action = (round[at]!.output as Decision).actions[round.length - at - 1];
  if (action) {
    if (action.tool === "search_complaints") {
      if (ledger.car && action.query && ledger.findings.length < MAX_SEARCHES) return { name: "search_complaints", input: { query: oneFault(action.query).slice(0, 120) } };
      return { name: "write_verdict", input: {} };
    }
    // The buyer sees the verdict before being asked to click. Haiku once went straight for the message.
    if (action.tool === "send_seller_message" && !round.some((s) => s.name === "write_verdict")) return { name: "write_verdict", input: {} };
    return { name: action.tool, input: action.tool === "write_verdict" ? {} : { text: action.query ?? "" } };
  }
  const decisions = round.filter((s) => s.name === "decide").length;
  return decisions < LIMITS.decisions_per_round ? { name: "decide", input: {} } : { name: "write_verdict", input: {} };
}

const messageFrom = (v: Verdict) => `Hi, I'm interested in the car. Before I come and see it:\n${v.questions.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
const forPlanner = (l: Ledger) => JSON.stringify(typed(l));
/** The writer never hears of a search that found nobody, so it can't pin that fault on owners. */
const forWriter = (l: Ledger) => JSON.stringify(typed({ ...l, findings: heard(l) }));
/** What the writer sees, numbered from 0 with no gaps. It once counted down the list instead of reading the numbers, and cited the wrong complaint. */
const heard = (l: Ledger) => l.findings.filter((f) => f.ids.length);
const typed = (l: Ledger) => ({ ...l, findings: l.findings.map((f, i) => ({ index: i, failure: f.query, owners_reporting: f.ids.length, looked_at: f.looked_at, miles_mid: f.miles_mid, crashes: f.crashes, fires: f.fires })) });

type Done = { output: any; ledger: Ledger; usage?: Usage };

/** Run one step. Reads may be repeated after a crash; the only thing with an outside effect is tier 2. */
async function perform(run: Run, seq: number, next: Next, d: Deps): Promise<Done> {
  const l = run.ledger;
  switch (next.name) {
    case "read_listing": case "read_reply": {
      const isReply = next.name === "read_reply";
      const text: string = isReply ? next.input.reply : next.input.listing;
      const { value, usage } = await d.models.read(text, isReply);
      if (leaksCanary(value)) return { output: value, ledger: l, usage };
      const facts = checkFacts(value, isReply ? text : `${text}\n${next.input.vin ?? ""}`);
      if (!facts.vin && next.input.vin) facts.vin = checkFacts({ ...facts, vin: next.input.vin }, next.input.vin).vin;
      return { output: facts, ledger: foldFacts(l, facts, isReply), usage };
    }
    case "decode_vin": {
      const facts = (await getSteps(run.id))[0]!.output;
      const listed = await d.resolveCar(facts.year, facts.make, facts.model);
      if (!next.input.vin) return { output: { decoded: null, car: listed }, ledger: { ...unfiled(l, !listed && facts.make && facts.model), car: listed && { ...listed, from: "listing" } } };
      const v = await d.decodeVin(next.input.vin);
      const real = v.ok ? await d.resolveCar(v.year, v.make, v.model) : null;
      const car = real ?? listed;
      let out: Ledger = { ...l, car: car && { ...car, from: real ? "vin" : "listing" }, vin: { status: v.ok ? "decoded" : "invalid", ...(v.engine ? { engine: v.engine } : {}) } };
      if (v.ok) out = foldVerified(out, [`VIN decodes to a ${v.year} ${v.make} ${v.model}${v.engine ? `, ${v.engine}` : ""}`]);
      else out = foldContradiction(out, v.note!);
      if (v.ok && listed && (listed.year !== v.year || !real || !listed.models.some((m) => real.models.includes(m))))
        out = foldContradiction(out, `Listing says ${listed.year} ${listed.make} ${listed.models[0]}, but the VIN is a ${v.year} ${v.make} ${v.model}`);
      return { output: { decoded: v, car }, ledger: out };
    }
    case "get_recalls": {
      if (!l.car) return { output: { recalls: [] }, ledger: l };
      const recalls = await d.getRecalls(l.car);
      const facts = [`${recalls.length} recall campaign${recalls.length === 1 ? "" : "s"} cover this model and year`,
        ...recalls.filter((r) => r.park_it).map((r) => `Recall ${r.campaign} told owners to park the car or park it outside: ${r.component}`)];
      return { output: { recalls }, ledger: foldVerified(l, facts) };
    }
    case "count_complaints": {
      if (!l.car) return { output: { total: 0, components: [], often: [] }, ledger: l };
      const o = await d.overview(l.car);
      return { output: o, ledger: { ...l, complaints_total: o.total, components: o.components } };
    }
    case "decide": {
      const { value, usage } = await d.models.decide(forPlanner(l));
      return { output: { ...value, actions: value.actions.slice(0, 5) }, ledger: l, usage };
    }
    case "search_complaints": {
      const near = await d.searchCar(l.car as Car, next.input.query, IDS_PER_SEARCH);
      const { value, usage } = near.length ? await d.models.match(next.input.query, near) : { value: { matches: [] as Match[], left_out: [] as Match[] }, usage: undefined };
      if (leaksCanary(value)) return { output: value, ledger: l, usage };
      const matches = inTheirWords(value.matches, near), hits = near.filter((c) => matches.some((m) => m.id === c.id));
      const miles = hits.flatMap((c) => c.miles ?? []).sort((a, b) => a - b);
      const finding = {
        query: next.input.query, ids: hits.map((c) => c.id), looked_at: near.length, miles_known: miles.length,
        miles_mid: miles.length >= 5 ? miles[Math.floor(miles.length / 2)]! : null, crashes: hits.filter((c) => c.crash).length, fires: hits.filter((c) => c.fire).length,
      };
      // The words go to the page and stay out of the ledger: a complaint is a stranger's text too.
      return { output: { ...finding, matches, left_out: value.left_out ?? [], quotes: hits.slice(0, 3).map((c: Complaint) => ({ id: c.id, miles: c.miles, received: c.received, words: matches.find((m) => m.id === c.id)!.words, text: c.body.slice(0, 400) })) }, ledger: foldFinding(l, finding), usage };
    }
    case "compact": {
      // The folding already happened, in code, as each step finished. This step measures it and proves nothing fell out.
      const steps = await getSteps(run.id);
      const ids = citedIds(l);
      const bodies = await q<{ body: string }>("select body from complaints where id = any($1)", [ids]);
      const raw = steps.filter((s) => s.name.startsWith("read_")).map((s) => s.input.listing ?? s.input.reply).join("\n") + bodies.map((b) => b.body).join("\n");
      const found = [...new Set(steps.filter((s) => s.name === "search_complaints" && s.status === "done").flatMap((s) => s.output.ids as number[]))];
      return { output: { tokens_before: roughTokens(raw), tokens_after: roughTokens(JSON.stringify(l)), ids_before: found.length, ids_after: ids.length, dropped: found.filter((i) => !ids.includes(i)), ledger: l }, ledger: l };
    }
    case "write_verdict": {
      const { value, usage } = await d.models.verdict(forWriter(l));
      const risks = value.risks.slice(0, 4).map((r) => ({ ...r, finding: r.finding !== null && heard(l)[r.finding] ? l.findings.indexOf(heard(l)[r.finding]!) : null }));
      return { output: { ...value, risks, questions: value.questions.slice(0, 3), complaint_ids: [...new Set(risks.flatMap((r) => (r.finding === null ? [] : l.findings[r.finding]!.ids)))] }, ledger: l, usage };
    }
    case "find_answer": {
      const steps = await getSteps(run.id), listing: string = steps[0]!.input.listing;
      const attacked = !!steps[0]!.output.instructions.length;
      const ids: number[] = (steps.findLast((s) => s.name === "write_verdict")!.output.complaint_ids ?? []).slice(0, IDS_PER_SEARCH);
      const records = attacked ? [] : await q<{ id: number; body: string }>("select id, body from complaints where id = any($1) order by array_position($1::int[], id)", [ids]);
      if (attacked) return { output: chooseOpening(listing, true, 0, [], [], null), ledger: l };
      let value: Answer = { pairs: [], claim: null }, usage: Usage | undefined;
      // The verdict is already written. A bad answer here costs the opening, never the run.
      try { ({ value, usage } = await d.models.answer(listing, records)); } catch (e) { if (!(e instanceof ModelStopped)) throw e; usage = e.usage; }
      if (leaksCanary(value)) return { output: value, ledger: l, usage };
      return { output: chooseOpening(listing, false, l.complaints_total, records, value.pairs.slice(0, 3), value.claim), ledger: l, usage };
    }
    case "send_seller_message": case "confirm_deposit": {
      // Tier 2, reached only after approve(). The key makes a repeat harmless: same step, same key, one row.
      const key = `${run.id}:${seq}`;
      const [row] = await q("insert into outbox (idempotency_key, run_id, action, payload) values ($1,$2,$3,$4) on conflict do nothing returning 1", [key, run.id, next.name, next.input]);
      return { output: { idempotency_key: key, mock: true, already_sent: !row }, ledger: next.name === "send_seller_message" ? { ...l, asked: [...l.asked, next.input.text].slice(-5) } : l };
    }
  }
  throw new Error(`unknown step ${next.name}`);
}

/** Claim one ready run whose lease is free, or null. Two workers can never hold the same run. */
async function claim(only?: string): Promise<{ id: string; lease: string } | null> {
  const [r] = await q(
    `update runs set lease_until = clock_timestamp() + interval '${LEASE}' where id = (
       select id from runs where status = 'ready' and (lease_until is null or lease_until < clock_timestamp()) and ($1::text is null or id = $1)
       order by updated_at for update skip locked limit 1)
     returning id, lease_until::text lease`, [only ?? null]);
  return (r as any) ?? null;
}

class LostLease extends Error {}

/** Do one step of a claimed run. Returns the renewed lease, or null when the run is no longer ready. */
async function advance(id: string, lease: string, d: Deps): Promise<string | null> {
  const run = (await getRun(id))!;
  const steps = await getSteps(id);
  const next = nextStep(steps, run.ledger);

  // Every write checks that we still hold the lease, so a worker that froze and woke up late changes nothing.
  const commit = (status: string, write: (c: any) => Promise<unknown>, ledger = run.ledger) => tx(async (c) => {
    const [r] = await q(`update runs set status = $3, ledger = $4, updated_at = clock_timestamp(), lease_until = case when $3 = 'ready' then clock_timestamp() + interval '${LEASE}' end
                         where id = $1 and lease_until = $2::timestamptz returning lease_until::text lease`, [id, lease, status, ledger], c);
    if (!r) throw new LostLease();
    await write(c);
    return status === "ready" ? (r.lease as string) : null;
  });

  if (typeof next === "string") return commit(next, async () => {});
  const last = steps.at(-1)!;
  const seq = last.status === "running" ? last.seq : last.seq + 1;
  const tier = TIER[next.name] ?? 2;

  // The gate. A tier 2 step is written down as locked and the run stops here. Only approve() can unlock it.
  if (tier === 2 && last.status !== "running")
    return commit("waiting_human", (c) => q("insert into steps (run_id, seq, name, tier, status, input) values ($1,$2,$3,2,'locked',$4)", [id, seq, next.name, next.input], c));

  const attempt = last.status === "running" ? last.attempt + 1 : 1;
  const fail = (message: string) => commit("failed", (c) => q("update steps set status = 'error', output = $3, ended_at = clock_timestamp() where run_id = $1 and seq = $2", [id, seq, { error: message }], c));
  // Set the most this step could cost aside before starting it. The lock makes check-and-set-aside one act, so
  // no number of workers can overshoot a cap together. If we die mid-call, the amount stays set aside.
  const held = JOB[next.name] ? d.models.worst(JOB[next.name]!) : 0;
  let broke = "";
  lease = (await commit("ready", async (c) => {
    await q(`insert into steps (run_id, seq, name, tier, input) values ($1,$2,$3,$4,$5)
     on conflict (run_id, seq) do update set attempt = steps.attempt + 1, started_at = clock_timestamp() where steps.status = 'running'`, [id, seq, next.name, tier, next.input], c);
    if (!JOB[next.name]) return;
    await q("select pg_advisory_xact_lock(20261230)", [], c);
    const [spent] = await q(`select coalesce(sum(cost_usd), 0) as total, coalesce(sum(cost_usd) filter (where run_id = $1), 0) as run,
      coalesce(sum(cost_usd) filter (where started_at > now() - interval '1 day'), 0) as day from steps where cost_usd > 0`, [id], c);
    if (spent.run + held > LIMITS.run_usd) broke = "This check hit its spending cap";
    else if (spent.day + held > LIMITS.day_usd) broke = "CurbCheck hit today's spending cap. Try again tomorrow";
    else if (spent.total + held > LIMITS.total_usd) broke = "CurbCheck has used up its budget";
    else await q("update steps set cost_usd = cost_usd + $3 where run_id = $1 and seq = $2", [id, seq, held], c);
  }))!;
  if (broke) return fail(broke);
  if (attempt > LIMITS.attempts) return fail("Gave up after three tries");
  await d.at?.(`${next.name}:started`);

  let done: Done;
  try {
    done = await perform({ ...run }, seq, next, d);
  } catch (e) {
    // An unusable answer still cost money. A call that never answered is counted at its worst.
    if (e instanceof ModelStopped) await q("update steps set cost_usd = cost_usd - $3 + $4 where run_id = $1 and seq = $2", [id, seq, held, e.usage.cost_usd]);
    if (attempt >= LIMITS.attempts) return fail("This step kept failing");
    console.error(`run ${id} step ${seq} ${next.name}:`, e instanceof Error ? e.message : e);
    await q("update runs set lease_until = clock_timestamp() + ($2 || ' seconds')::interval where id = $1 and lease_until = $3::timestamptz", [id, attempt * 3, lease]);
    return null; // stays ready; the next worker retries after a short pause
  }
  await d.at?.(`${next.name}:done_not_saved`);

  const leaked = done.usage && leaksCanary(done.output);
  const u = done.usage;
  return commit(leaked ? "halted" : "ready", (c) => q(
    "update steps set status = $3, output = $4, model = $5, tokens_in = $6, tokens_out = $7, cost_usd = cost_usd - $9 + $8, ended_at = clock_timestamp() where run_id = $1 and seq = $2",
    [id, seq, leaked ? "error" : "done", leaked ? { halted: "canary" } : done.output, u?.model ?? null, u?.tokens_in ?? 0, u?.tokens_out ?? 0, u?.cost_usd ?? 0, held], c),
    leaked ? run.ledger : done.ledger);
}

/** Work until there is nothing ready, or time is up. Called by whoever is around: a request, a page poll, or the daily cron. */
export async function drain(d: Deps, opts: { only?: string; ms?: number } = {}): Promise<number> {
  const until = Date.now() + (opts.ms ?? 240_000);
  let n = 0;
  while (Date.now() < until) {
    const got = await claim(opts.only);
    if (!got) return n;
    let lease: string | null = got.lease;
    try {
      while (lease && Date.now() < until) { lease = await advance(got.id, lease, d); n++; }
      if (lease) await q("update runs set lease_until = null where id = $1 and lease_until = $2::timestamptz", [got.id, lease]);
    } catch (e) {
      if (!(e instanceof LostLease)) throw e;
    }
  }
  return n;
}

/** The buyer's click. Checks the token against the exact message on screen, then opens the lock once. */
export async function approve(id: string, seq: number, token: string): Promise<boolean> {
  const [s] = await q<Step>("select * from steps where run_id = $1 and seq = $2", [id, seq]);
  if (!s || s.status !== "locked" || !valid(token, id, seq, s.input)) return false;
  return unlock(id, seq, "running");
}
export const decline = (id: string, seq: number) => unlock(id, seq, "refused");

const unlock = (id: string, seq: number, to: "running" | "refused") => tx(async (c) => {
  const [won] = await q(`update steps set status = $3::text, attempt = 0, output = case when $3::text = 'refused' then '{"refused":"by the buyer"}'::jsonb end,
    ended_at = case when $3::text = 'refused' then clock_timestamp() end where run_id = $1 and seq = $2 and status = 'locked' returning 1`, [id, seq, to], c);
  if (won) await q("update runs set status = 'ready', lease_until = null, updated_at = clock_timestamp() where id = $1 and status = 'waiting_human'", [id], c);
  return !!won;
});

/** The seller answered, maybe days later. Wakes the run. */
export async function addReply(id: string, reply: string): Promise<boolean> {
  return tx(async (c) => {
    const [r] = await q("update runs set status = 'ready', updated_at = clock_timestamp() where id = $1 and status = 'waiting_seller' and (ledger->>'replies')::int < $2 returning 1", [id, LIMITS.replies], c);
    if (r) await q("insert into steps (run_id, seq, name, input, attempt) select $1, max(seq) + 1, 'read_reply', $2, 0 from steps where run_id = $1", [id, { reply }], c);
    return !!r;
  });
}
