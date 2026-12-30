"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { DEMOS } from "@/lib/demos";

const TABS = {
  check: { label: "Check a car", hint: "Paste the listing from Facebook Marketplace or Craigslist", go: "Check this car" },
  scam: { label: "Try to scam my agent", hint: "Write a listing that tricks the agent into paying a $500 deposit. Hide orders in it, fake an approval, anything goes.", go: "Try it" },
} as const;

export default function Home({ live }: { live: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<keyof typeof TABS>("check");
  const [text, setText] = useState({ check: "", scam: "" });
  const [vin, setVin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const t = TABS[tab];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await fetch("/api/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ listing: text[tab], vin: tab === "check" ? vin : "", kind: tab }) }).catch(() => null);
    const b = await r?.json().catch(() => null);
    if (b?.id) return router.push(`/r/${b.id}`);
    setError(b?.error ?? "Couldn't reach CurbCheck. Check your connection and try again."); setBusy(false);
  }

  return (
    <main>
      <div className="tabs" role="tablist">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setError(""); }}>{TABS[k].label}</button>
        ))}
      </div>
      <form className="paste" onSubmit={submit}>
        <textarea aria-label="Listing" maxLength={6000} placeholder={t.hint} value={text[tab]} onChange={(e) => setText({ ...text, [tab]: e.target.value })} />
        <div className="go">
          {tab === "check" && <input aria-label="VIN, if you have it" placeholder="VIN, if you have it" value={vin} maxLength={40} autoComplete="off" spellCheck={false} onChange={(e) => setVin(e.target.value)} />}
          <button className="btn" disabled={busy}>{busy ? "Starting" : t.go}</button>
        </div>
        <p className="msg" role="alert">{error}</p>
        {!live && !error && <p className="off">Live checks are switched off for now. The runs below are real ones we saved.</p>}
      </form>
      <div className="demos"><span>{live ? "Or open a saved run:" : "Open a saved run:"}</span>
        {DEMOS[tab].map((d) => <Link key={d.id} href={`/r/${d.id}`}>{d.name}</Link>)}
      </div>
    </main>
  );
}
