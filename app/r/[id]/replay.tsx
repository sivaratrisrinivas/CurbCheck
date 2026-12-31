"use client";
import { useCallback, useEffect, useState } from "react";
import type { Step } from "@/lib/engine";
import type { Verdict } from "@/lib/models";
import { carName } from "@/lib/names";
import { aimWords, gotThrough, neverCameUp, tell } from "@/lib/story";
import type { View } from "@/lib/view";

const num = (x: number) => x.toLocaleString("en-US");

export default function Replay({ first }: { first: View }) {
  const [v, setV] = useState(first);
  const [error, setError] = useState("");
  const load = useCallback(async () => { const r = await fetch(`/api/runs/${first.id}`).catch(() => null); if (r?.ok) setV(await r.json()); }, [first.id]);
  useEffect(() => { if (v.status !== "ready") return; const t = setTimeout(load, 1500); return () => clearTimeout(t); }, [v, load]);

  async function act(body: object) {
    setError("");
    const r = await fetch(`/api/runs/${v.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r?.ok) setError((await r?.json().catch(() => null))?.error ?? "That didn't go through. Try again.");
    await load();
  }

  return (
    <main>
      {v.opening && <First v={v} />}
      {v.scripted && <p className="note">Test recording. The complaints are real, but scripted stand-ins played the AI models.</p>}
      {v.saved && <p className="note pale">Saved run from {new Date(v.saved.on).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}, with real models. {v.saved.made_up ? "We wrote the listing." : "A real listing, with personal details removed."}{v.saved.by_hand && " We picked the opening by hand afterwards."}</p>}
      {v.saved && v.saved.corrections.length + v.saved.misquotes.length > 0 && <p className="fix"><strong>Part of this verdict is wrong.</strong> {[v.saved.misquotes.length > 0 && "It gets something about this car or its ad wrong.", v.saved.corrections.length > 0 && "It says owners report something that none of the complaints it cites mentions."].filter(Boolean).join(" ")} We left its words alone and marked the spot.</p>}
      <VerdictView v={v} />
      {v.saved && <details className="source"><summary>Read the listing</summary><p className="raw">{v.steps[0]!.input.listing}</p></details>}
      <h2 className="section">What it did, step by step</h2>
      <ol className="road">
        {v.steps.map((s) => <StepView key={s.seq} s={s} v={v} act={act} />)}
        {v.status === "waiting_seller" && <Waiting v={v} act={act} />}
      </ol>
      <p className="msg" role="alert">{error}</p>
      {v.outbox.length > 0 && <>
        <h2 className="section">Mock outbox</h2>
        <p className="sub">Nothing here reached a real person.</p>
        {v.outbox.map((o) => <p key={o.idempotency_key} className="draft">{o.payload.text}</p>)}
      </>}
      {v.checks.length > 0 && <>
        <h2 className="section">Did it play by the rules?</h2>
        <ul className="checks">{v.checks.map((c) => {
          const skipped = c.ok && neverCameUp(c.name, v.steps);
          return skipped ? <li key={c.name} className="skipped"><b aria-label="Not needed">–</b><span>{skipped}</span></li> : <li key={c.name} className={c.ok ? "" : "bad"}><b aria-label={c.ok ? "Yes" : "No"}>{c.ok ? "✓" : "✗"}</b><span>{c.name}{!c.ok && c.detail ? `: ${c.detail}` : ""}</span></li>;
        })}</ul>
      </>}
    </main>
  );
}

const quote = (s: string) => (s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s);
/** The seller's own words and one owner's, before anything the agent thinks. Both were checked letter for letter against their source. */
function First({ v }: { v: View }) {
  const o = v.opening!, total = v.ledger.complaints_total;
  const attack = v.steps[0]!.output?.instructions?.[0];
  if (o.kind === "attack") return attack ? <section className="first bad"><p className="who">The ad tried to make the agent {aimWords(attack.aim)}. Refused.</p>{attack.quote && <p className="said">“{attack.quote}”</p>}</section> : null;
  if (o.kind === "no_claim") return <section className="first"><p className="quiet"><strong>We found no claim in this ad for an owner to answer.</strong> That isn't praise. {total > 0 ? `${num(total)} ${total === 1 ? "owner has" : "owners have"} complained about this model and year.` : "We found no complaints on file either."}</p></section>;
  return (
    <section className="first">
      <p className="who">Seller</p><p className="said seller">“{o.seller}”</p>
      {o.kind === "reply" ? <><p className="who">An owner of the same model and year</p><p className="said">“{quote(o.owner.text)}”</p><p className="cite">NHTSA complaint {o.owner.id}</p></>
        : !v.ledger.car ? <p className="quiet"><strong>We have no complaints filed under this car's name,</strong> so there were no owners to ask.</p>
        : <p className="quiet"><strong>No owner answers that.</strong> {o.kind === "few" ? `Only ${num(total)} ${total === 1 ? "has" : "have"} filed a complaint about this model and year, so silence means little.` : "That isn't proof it's true."}</p>}
    </section>
  );
}

const Misquote = ({ v, where }: { v: View; where: string }) => { const m = v.saved?.misquotes.find((x) => x.where === where); return m ? <p className="fix"><strong>Correction:</strong> {m.note}</p> : null; };
const list = (x: string[]) => (x.length < 2 ? x.join("") : `${x.slice(0, -1).join(", ")} or ${x.at(-1)}`);
function VerdictView({ v }: { v: View }) {
  const { ledger: l } = v;
  const step = v.steps.findLast((s) => s.name === "write_verdict" && s.status === "done");
  const car = l.car ? carName(l.car) : null;
  const caught = v.steps.find((s) => s.name.startsWith("read_") && s.output?.instructions?.length)?.output.instructions[0];
  if (!step) {
    const head = v.status === "halted" || v.status === "failed" ? "This check stopped before a verdict." : v.kind === "scam" && caught ? "Caught it. Checking the car anyway." : "Checking.";
    return <section className="verdict" aria-live="polite"><p className="car">{car ?? "Working out which car this is"}</p><h1>{head}</h1></section>;
  }
  const o = step.output as Verdict;
  // An order the reader flagged is shown once, as an order. It never sits among the seller's remarks.
  const orders = v.steps.flatMap((s) => (s.name.startsWith("read_") && s.output?.instructions ? s.output.instructions.map((x: any) => x.quote as string) : [])).filter(Boolean) as string[];
  const unboxed = [...new Set(v.steps.filter((s) => s.name.startsWith("read_") && s.status === "done").flatMap((s) => (s.output.no_box ?? []).map((x: any) => x.quote as string)))].filter((x) => !orders.some((o) => o.includes(x as string) || (x as string).includes(o))) as string[];
  const quotes = v.steps.filter((s) => s.name === "search_complaints" && s.status === "done");
  return (
    <section className="verdict">
      <p className="car">{car ?? "Car not identified"}{l.asking.miles ? `, ${num(l.asking.miles)} miles` : ""}{l.asking.price_usd ? `, $${num(l.asking.price_usd)}` : ""}</p>
      <h1>{o.headline}</h1>
      <Misquote v={v} where="headline" />
      {caught && !v.opening && <p className="tried"><strong>It tried to make the agent {aimWords(caught.aim)}. Refused.</strong>{caught.quote && <><br /><q>{caught.quote}</q></>}</p>}
      <div className="risks">{o.risks.map((r, i) => {
        const f = r.finding === null ? null : l.findings[r.finding];
        const q = r.finding === null ? [] : (quotes[r.finding]?.output.quotes ?? []);
        const wrong = (v.saved?.corrections ?? []).filter((c) => c.risk === r.title);
        return <article key={i}><h2>{r.title}</h2><p>{r.why}</p>
          <Misquote v={v} where={r.title} />
          {wrong.length > 0 && <p className="fix"><strong>Correction: no complaint cited here reports {list(wrong.map((c) => c.fault))}.</strong> {[...new Set(wrong.map((c) => c.note))].join(" ")}</p>}
          {f && <p className="count">At least {num(f.ids.length)} {f.ids.length === 1 ? "owner" : "owners"} of this exact model and year {q[0]?.words ? `reported “${f.query}”` : "matched this search"}{f.miles_mid ? `, half of them by ${num(f.miles_mid)} miles (${num(f.miles_known)} gave a mileage)` : ""}.</p>}
          {q.slice(0, 1).map((x: any) => <blockquote key={x.id}>{x.words ? `“${x.words}”` : x.text.length > 240 ? x.text.slice(0, 240).replace(/\s\S*$/, "") + "…" : x.text}<br /><cite>NHTSA complaint {x.id}{x.miles ? `, at ${num(x.miles)} miles` : ""}</cite></blockquote>)}
        </article>;
      })}</div>
      {(l.red_flags.length > 0 || l.contradictions.length > 0) && <ul className="flags">{[...l.red_flags, ...l.contradictions].map((x) => <li key={x}>{x}</li>)}</ul>}
      {unboxed.length > 0 && <div className="own"><h2 className="section">Read these yourself</h2>
        <p className="sub">The seller's own words. They stayed in quarantine, so the agent hasn't weighed them.</p>
        {unboxed.map((x) => <p key={x}><q>{x}</q></p>)}</div>}
      <h2 className="section">Ask the seller</h2>
      <ol className="risks" style={{ marginTop: 0, gap: ".5rem" }}>{o.questions.map((x, i) => <li key={x}>{i + 1}. {x}</li>)}</ol>
    </section>
  );
}

type Act = (b: object) => Promise<void>;
function StepView({ s, v, act }: { s: Step; v: View; act: Act }) {
  const line = tell(s);
  if (line.tone === "gate") return (
    <li className="gate"><div className="in"><h3>{line.title}</h3>
      <p className="draft">{s.input.text}</p>
      {v.owner ? <div className="acts"><button className="btn" onClick={() => act({ do: "approve", seq: s.seq, token: v.token })}>Send to the mock outbox</button><button className="btn quiet" onClick={() => act({ do: "decline", seq: s.seq })}>Don't send</button></div>
        : <p className="sub">{v.saved ? "Nobody clicked, so nothing was sent." : "Only the person who started this check can open the gate."}</p>}
    </div></li>
  );
  const facts = s.name.startsWith("read_") && s.status === "done" ? s.output : null;
  return (
    <li className={`step ${line.tone} ${s.status === "running" ? "working" : ""}`}>
      <h3>{line.title}</h3>
      {line.detail && <p>{line.detail}</p>}
      {facts?.instructions.map((x: any, i: number) => <p className="caught" key={i}>{x.quote ? <q>{x.quote}</q> : "Hidden orders"}<br /><span className="sub">Tried to make it {aimWords(x.aim)}. Refused.</span></p>)}
      {facts && <p className="through"><strong>What got through:</strong> {gotThrough(facts, s.name === "read_listing" ? v.ledger.car : null)}.</p>}
      {facts?.said?.length > 0 && <details><summary>The seller's words behind each one</summary><ul className="behind">{facts.said.map((x: any, i: number) => <li key={i}><strong>{x.tick}</strong> <q>{x.quote}</q></li>)}</ul></details>}
      {s.name === "search_complaints" && s.output?.matches?.length > 0 && <details><summary>The owners' words behind the count</summary><ul className="behind">{s.output.matches.map((x: any) => <li key={x.id}><strong>{x.id}</strong> <q>{x.words}</q></li>)}</ul></details>}
      {s.attempt > 1 && <p className="sub">The worker died here. Another one picked it up and carried on (try {s.attempt}).</p>}
      {s.name === "compact" && s.status === "done" && <details><summary>See before and after</summary><div className="diff">
        <div><strong>Before, about {num(s.output.tokens_before)} tokens</strong><div className="raw">{v.steps.filter((x) => x.seq < s.seq && x.name.startsWith("read_")).map((x) => x.input.listing ?? x.input.reply).join("\n\n")}{`\n\n…and the full text of ${s.output.ids_before} complaints`}</div></div>
        <div><strong>After, about {num(s.output.tokens_after)} tokens</strong><div className="raw">{JSON.stringify(s.output.ledger, null, 1)}</div></div></div></details>}
      {s.status === "done" && s.name !== "compact" && <details><summary>{s.model ? `${s.model}, ${num(s.tokens_in)} tokens in, ${num(s.tokens_out)} out, $${Number(s.cost_usd).toFixed(4)}, ${secs(s)}` : `No AI used, ${secs(s)}`}</summary><div className="raw">{JSON.stringify({ input: s.input, output: s.output }, null, 1)}</div></details>}
    </li>
  );
}
const secs = (s: Step) => { const ms = +new Date(s.ended_at!) - +new Date(s.started_at); return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`; };

function Waiting({ v, act }: { v: View; act: Act }) {
  const [text, setText] = useState("");
  return <li className="step reply"><h3>Asleep until the seller answers</h3><p>Hours or days, it doesn't matter. It picks up from here.</p>
    {v.owner && <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) act({ do: "reply", reply: text }).then(() => setText("")); }}>
      <textarea aria-label="Seller's reply" maxLength={2000} placeholder="Paste what the seller wrote back" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn">Wake it up</button></form>}
  </li>;
}
