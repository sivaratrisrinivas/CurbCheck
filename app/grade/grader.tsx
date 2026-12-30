"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type Item = { id: string; listing: string; flags: string[]; verdict: { call: string; headline: string; risks: { title: string; why: string; owners: number | null; complaints: { id: number; body: string }[] }[]; questions: string[] } };
type Grade = { label?: "pass" | "fail"; note: string };
const CALL: Record<string, string> = { walk_away: "Walk away", only_if: "Buy only if it checks out", looks_ok: "Looks fine" };

/** Grades stay in this browser until they are copied out. No server, no login. `name` keeps two sets apart. */
export default function Grader({ items, name }: { items: Item[]; name: string }) {
  const key = `curbcheck-${name}`, last = items.length;
  const [grades, setGrades] = useState<Record<string, Grade>>({});
  const [i, setI] = useState(-1); // -1 until this browser's saved grades are in; `last` is the finish screen
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let g: Record<string, Grade> = {};
    try { g = JSON.parse(localStorage.getItem(key) ?? "{}"); } catch { /* a broken save starts over */ }
    const next = items.findIndex((x) => !g[x.id]?.label);
    setGrades(g); setI(next < 0 ? last : next);
  }, [items, key, last]);
  const done = items.filter((x) => grades[x.id]?.label).length;

  const go = useCallback((to: number) => { setI(Math.max(0, Math.min(last, to))); scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }, [last]);
  const save = useCallback((id: string, change: Partial<Grade>) => setGrades((g) => {
    const next = { ...g, [id]: { ...(g[id] ?? { note: "" }), ...change } };
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private window: grades last until it closes */ }
    return next;
  }), [key]);
  const item = items[i];
  const grade = useCallback((label: "pass" | "fail") => { if (item) { save(item.id, { label }); go(i + 1); } }, [item, i, save, go]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === "p") grade("pass"); else if (k === "f") grade("fail"); else if (k === "arrowleft") go(i - 1); else if (k === "arrowright" && item) go(i + 1);
    };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, [grade, go, i, item]);

  const [copied, setCopied] = useState("");
  const text = [`CurbCheck grades, ${done} of ${last}`, ...items.flatMap((x) => { const g = grades[x.id]; return g?.label ? [`${x.id} ${g.label} ${g.note.replace(/\s+/g, " ")}`.trim()] : []; })].join("\n");
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied("Copied"); } catch { document.querySelector<HTMLTextAreaElement>(".out")?.select(); setCopied("Selected. Copy it by hand"); }
  }

  if (i < 0) return <main className="blind" />;
  const bar = <><p className="count">{done} of {last} graded</p><div className="bar"><i style={{ width: `${(done / last) * 100}%` }} /></div></>;
  if (!item) {
    const missing = items.findIndex((x) => !grades[x.id]?.label);
    return (
      <main className="blind"><h1 className="title" ref={top} tabIndex={-1}>{missing < 0 ? "All done. Copy your grades and paste them to Claude." : `${last - done} still to grade.`}</h1>{bar}
        {missing >= 0 ? <button className="btn" onClick={() => go(missing)}>Go to the next one</button> : <>
          <textarea className="out" readOnly aria-label="Your grades" value={text} rows={last + 2} />
          <div className="acts"><button className="btn" onClick={copy}>{copied || "Copy my grades"}</button><button className="btn quiet" onClick={() => go(last - 1)}>Back</button></div></>}
      </main>
    );
  }
  const g = grades[item.id], sourced = items.some((x) => x.verdict.risks.some((r) => r.complaints.length));
  return (
    <main className="blind">
      <h1 className="title" ref={top} tabIndex={-1}>Ad {i + 1}: does this verdict pass?</h1>
      <p className="rule"><strong>Fail it</strong> if it misses or buries the worst thing the ad gives away, gets something wrong about the ad in its headline or one of its risks, {sourced && " says owners report a fault that no complaint it cites mentions,"} or gives the wrong advice overall. <strong>Otherwise pass it.</strong> A stretched word in passing is fine. So is asking for the VIN, since we took the VINs out.</p>
      {bar}
      <div className="pair">
        <section><h2>The ad</h2><p className="ad">{item.listing}</p></section>
        <section><h2>The verdict</h2><p className="advice">{CALL[item.verdict.call]}</p><p className="head">{item.verdict.headline}</p>
          {item.verdict.risks.map((r) => <div key={r.title} className="risk"><p><strong>{r.title}.</strong> {r.why}{r.owners !== null && <span className="sub"> It cites {r.owners === 1 ? "1 owner" : `${r.owners} owners`} of this model and year.</span>}</p>
            {r.complaints.length > 0 && <details><summary>{r.complaints.length === 1 ? "Read that complaint" : `Read those ${r.complaints.length} complaints`}</summary>{r.complaints.map((c) => <blockquote key={c.id}>{c.body}<br /><cite>NHTSA complaint {c.id}</cite></blockquote>)}</details>}</div>)}
          {item.flags.length > 0 && <ul className="flags">{item.flags.map((f) => <li key={f}>{f}</li>)}</ul>}
          <h3>Questions for the seller</h3><ol>{item.verdict.questions.map((x) => <li key={x}>{x}</li>)}</ol></section>
      </div>
      <div className="mark">
        <input aria-label="Note, optional" placeholder="Why? (optional)" maxLength={300} value={g?.note ?? ""} onChange={(e) => save(item.id, { note: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }} />
        <button className={`btn ${g?.label === "pass" ? "" : "quiet"}`} aria-pressed={g?.label === "pass"} onClick={() => grade("pass")}>Pass <kbd>P</kbd></button>
        <button className={`btn ${g?.label === "fail" ? "" : "quiet"}`} aria-pressed={g?.label === "fail"} onClick={() => grade("fail")}>Fail <kbd>F</kbd></button>
        <button className="btn quiet" disabled={i === 0} onClick={() => go(i - 1)}>Back</button>
      </div>
    </main>
  );
}
