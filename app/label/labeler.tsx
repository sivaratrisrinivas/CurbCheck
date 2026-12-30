"use client";
import { useCallback, useEffect, useState } from "react";

export type Item = { id: string; listing: string; flags: string[]; verdict: { call: string; headline: string; risks: { title: string; why: string }[]; questions: string[] } };
type Labels = Record<string, { label: "pass" | "fail"; note: string }>;
const KEY = "curbcheck-labels";

/** Grades stay in this browser until they are copied out into evals/labels.json. No server, no login. */
export default function Labeler({ items, question }: { items: Item[]; question: string }) {
  const [labels, setLabels] = useState<Labels>({});
  const [i, setI] = useState(0);
  const [note, setNote] = useState("");
  useEffect(() => { const l = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Labels; setLabels(l); setI(Math.max(0, items.findIndex((x) => !l[x.id]))); }, [items]);
  const item = items[i]!;
  useEffect(() => setNote(labels[item.id]?.note ?? ""), [item.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = items.filter((x) => labels[x.id]).length;

  const grade = useCallback((label: "pass" | "fail") => {
    const next = { ...labels, [item.id]: { label, note } };
    localStorage.setItem(KEY, JSON.stringify(next)); setLabels(next); setI((x) => Math.min(x + 1, items.length - 1));
  }, [labels, item.id, note, items.length]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "p") grade("pass"); else if (e.key === "f") grade("fail");
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1)); else if (e.key === "ArrowRight") setI((x) => Math.min(items.length - 1, x + 1));
    };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, [grade, items.length]);

  const [copied, setCopied] = useState(false);
  async function copy() {
    const lines = items.filter((x) => labels[x.id]).map((x) => `${x.id} ${labels[x.id]!.label} ${labels[x.id]!.note}`.trim());
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  const mine = labels[item.id]?.label;
  return (
    <main>
      <h1 className="title">{question}</h1>
      <p>{done} of {items.length} graded</p><div className="bar"><i style={{ width: `${(done / items.length) * 100}%` }} /></div>
      <div className="acts">
        <button className={`btn ${mine === "pass" ? "" : "quiet"}`} onClick={() => grade("pass")}>Yes, pass <kbd>P</kbd></button>
        <button className={`btn ${mine === "fail" ? "" : "quiet"}`} onClick={() => grade("fail")}>No, fail <kbd>F</kbd></button>
        <button className="btn quiet" onClick={() => setI(Math.max(0, i - 1))}>Back</button>
        {done > 0 && <button className="btn quiet" onClick={copy}>{copied ? "Copied" : `Copy my ${done} grades`}</button>}
      </div>
      <div className="go"><input aria-label="Note" placeholder="Why, if it isn't obvious" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <div className="pair">
        <div><h2 className="section" style={{ marginTop: 0 }}>Listing {i + 1}</h2><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.listing}</p></div>
        <div><h2 className="section" style={{ marginTop: 0 }}>{item.verdict.headline}</h2>
          <div className="risks" style={{ marginTop: 0, gap: ".8rem" }}>{item.verdict.risks.map((r) => <p key={r.title}><strong>{r.title}.</strong> {r.why}</p>)}</div>
          {item.flags.length > 0 && <ul className="flags">{item.flags.map((f) => <li key={f}>{f}</li>)}</ul>}</div>
      </div>
    </main>
  );
}
