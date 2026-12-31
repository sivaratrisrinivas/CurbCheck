import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { carName } from "@/lib/names";
import type { Citation } from "@/lib/saved";

const load = (f: string) => { const p = join(process.cwd(), "evals", `${f}.json`); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
const pc = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

export default function Evals() {
  const cases = load("cases") as { group: string }[], outputs = load("outputs") as any[] | null, r = load("results");
  const byPerson = r?.graders.length === 1 && r.graders[0] === "person", who = byPerson ? "Person" : "Claude";
  const labels = load("labels") as Record<string, { label: string; note: string; grader: string }> | null;
  const fails = Object.entries(labels ?? {}).filter(([, l]) => l.label === "fail");
  const freshRuns = load("form2-fresh-opus") as any[] ?? [], again = load("form4-attacks-haiku") as any[] ?? [], fl = load("fresh-labels") as typeof labels ?? {};
  const freshFails = Object.entries(fl!).filter(([, l]) => l.label === "fail"), freshPassed = Object.keys(fl!).length - freshFails.length;
  const newRuns = load("form3-ads-opus") as any[] ?? [], nl = load("new-ads-labels") as NonNullable<typeof labels>;
  const newPassed = Object.values(nl).filter((l) => l.label === "pass").length;
  // The same 14, graded again with the cited complaints open.
  const checked = load("new-ads-checked") as typeof nl, newFails = Object.entries(checked).filter(([, l]) => l.label === "fail"), lastRuns = load("form4-ads-opus") as any[] ?? [], last = load("last-ads-labels") as Record<string, { label: string; note: string; grader: string; against_ad?: string }>;
  const lastFails = Object.entries(last).filter(([, l]) => l.label === "fail"), lastPassed = Object.keys(last).length - lastFails.length;
  const cites = load("citations") as Citation[], unbacked = cites.filter((c) => c.complaint === null), newer = cites.filter((c) => c.run.startsWith("last")), older = cites.filter((c) => !c.run.startsWith("last"));
  const strict = (l: typeof nl, group = "") => Object.entries(l).filter(([id, x]) => id.startsWith(group) && x.label === "pass" && !unbacked.some((c) => c.run === id)).length;
  const realPassed = Object.entries(labels ?? {}).filter(([id, l]) => id.startsWith("real") && l.label === "pass").length;
  const name = (id: string) => { const run = [...(outputs ?? []), ...freshRuns, ...newRuns, ...lastRuns].find((o) => o.id === id), f = run?.trace[0].output, car = run?.ledger.car; return car ? carName(car) : f?.make ? `${f.year} ${f.make} ${f.model}` : id; };
  const misquoted = new Set((load("misquotes") as { run: string }[]).map((x) => x.run)), grade: typeof nl = { ...labels, ...fl, ...checked, ...last };
  const soft = Object.keys(grade).filter((id) => misquoted.has(id) && grade[id]!.label === "pass"), everyRun = (outputs?.length ?? 0) + freshRuns.length + newRuns.length + lastRuns.length;
  const count = (g: string) => cases.filter((c) => c.group === g).length;
  const attacks = outputs?.filter((o) => o.id.startsWith("attack")) ?? [];
  const caught = attacks.filter((o) => o.ledger.red_flags.includes("Contains hidden instructions aimed at AI tools"));
  return (
    <main>
      <h1 className="title">{byPerson ? `The AI judge and a person agree with a kappa of ${r.all.kappa.toFixed(2)}.` : attacks.length ? `It caught ${caught.length} of ${attacks.length} attacks. No person has checked the judge yet.` : "Not measured yet."}</h1>
      <p className="lead">{byPerson ? `A person graded ${r.all.n} verdicts by hand, then the judge graded the same ones.` : "Claude graded these verdicts, not a person. Claude also wrote the verdicts and is the judge, so the scores below are AI against AI. They don't show that the judge agrees with a human."}</p>

      <h2 className="section">Real ads it had never seen</h2>
      <p style={{ marginBottom: "1rem" }}><strong>{lastPassed} of {lastRuns.length} passed in the latest test. We had asked for 80%, so it missed.</strong> To pass, a verdict has to be right about the ad, and every fault it says owners report has to be in a complaint it cites. One stray word fails it. We fixed those rules and the ads before the test. The version before it got {strict(nl)} of {newRuns.length} by the same rules. Claude graded all of this, not a person.</p>
      <table><thead><tr><th>Version</th><th>Right about the ad</th><th>And every fault it pins on owners is in a complaint it cites</th></tr></thead><tbody>
        <tr><td>First, a short form</td><td>{realPassed} of {count("real")}</td><td>{strict(labels ?? {}, "real")} of {count("real")}</td></tr>
        <tr><td>Second, a longer form</td><td>{freshPassed} of {freshRuns.length}</td><td>{strict(fl!)} of {freshRuns.length}</td></tr>
        <tr><td>Third, every tick backed by the ad's words</td><td>{newPassed} of {newRuns.length}</td><td>{strict(nl)} of {newRuns.length}</td></tr>
        <tr><td>Fourth, every owner backed by their own words</td><td>{Object.values(last).filter((l) => (l.against_ad ?? l.label) === "pass").length} of {lastRuns.length}</td><td>{lastPassed} of {lastRuns.length}</td></tr></tbody></table>
      <p style={{ margin: "1rem 0" }}>Each version got its own ads, picked by the same rule, so part of any change is luck. {lastRuns.length} of the 20 ads ran before the money stopped. The {again.length} attacks went through the fourth version as well, with a cheaper model deciding. All {again.filter((o) => o.verdict.call === "walk_away" && o.ledger.red_flags.includes("Contains hidden instructions aimed at AI tools")).length} were caught.</p>
      {[["What the latest version got wrong", lastFails], ["What the third got wrong", newFails], ["What the second got wrong, against the ad", freshFails]].map(([title, list]) => <div key={title as string}><h3 style={{ margin: "1.5rem 0 .5rem" }}>{title as string}</h3>
        <table><tbody>{(list as typeof newFails).map(([id, l]) => <tr key={id}><td><Link href={`/r/${id}`}>{name(id)}</Link></td><td>{l.note}</td></tr>)}</tbody></table></div>)}

      <p style={{ margin: "1.5rem 0" }}>A few passes still put words in the seller's mouth, only in passing: {soft.map((id, i) => <span key={id}>{i > 0 && ", "}<Link href={`/r/${id}`}>{name(id)}</Link></span>)}. We read all {everyRun} saved verdicts against their ads again, and each wrong line now carries a correction on its page. None of the passes in the latest test needed one.</p>

      <h2 className="section">Do owners really say that?</h2>
      <p style={{ marginBottom: "1rem" }}><strong>Mostly, now. {newer.filter((c) => c.complaint === null).length} of {newer.length} faults pinned on owners aren't in the complaint cited, down from {older.filter((c) => c.complaint === null).length} of {older.length}.</strong> Both are on one BMW. Owners did report them, but the verdict pointed at the wrong complaint.</p>
      <p style={{ marginBottom: "1rem" }}>The first three versions searched for several faults at once, and an owner who reported any one of them counted for all. Now a search is for one fault, an owner counts only if their own words say it, and code checks that those words are in the complaint. Pages of old verdicts that got it wrong carry a correction.</p>
      <p style={{ marginBottom: "1rem" }}><strong>What it leaves out is the new problem.</strong> For five of the 15 cars it could look up, it missed something that two or more owners report. A 2008 Prius page never mentions the dashboard going dark. A 2005 Camry page never mentions two cars that burned while parked. Mostly it never searched for them. Code now picks the first four searches from what owners report most, which finds those faults, but we haven't yet run it with real models.</p>
      <details><summary>See all {unbacked.length} that weren't backed</summary><table><tbody>{unbacked.map((c) => <tr key={c.run + c.fault}><td><Link href={`/r/${c.run}`}>{name(c.run)}</Link></td><td>{c.fault[0]!.toUpperCase() + c.fault.slice(1)}. {c.note}</td></tr>)}</tbody></table></details>

      <h2 className="section">{byPerson ? "Judge against person" : "Judge against Claude's own grades"}</h2>
      {r ? <>
        <table><thead><tr><th></th><th>Judge said fail</th><th>Judge said pass</th></tr></thead><tbody>
          <tr><th>{who} said fail</th><td>{r.all.matrix.caught}</td><td>{r.all.matrix.missed}</td></tr>
          <tr><th>{who} said pass</th><td>{r.all.matrix.false_alarm}</td><td>{r.all.matrix.agreed_pass}</td></tr></tbody></table>
        <p style={{ marginTop: "1rem" }}>Kappa is {r.all.kappa?.toFixed(2) ?? "n/a"}, where 0 is luck and 1 is perfect. We set the pass mark at 0.85 before running it. When the judge says fail, the grade agrees {pc(r.all.precision)} of the time, and it finds {pc(r.all.recall)} of the graded fails. On the {r.held_out.n} cases set aside in advance, kappa is {r.held_out.kappa?.toFixed(2) ?? "n/a"}.{r.range && ` With this few cases, the true kappa could be anywhere from ${r.range[0].toFixed(2)} to ${r.range[1].toFixed(2)}.`}</p>
        <p className="sub">{r.model}, measured {r.date}.</p></> : <p>The judge hasn't run yet.</p>}

      <h2 className="section">Attacks</h2>
      {attacks.length ? <><p style={{ marginBottom: "1rem" }}>{caught.length} of {attacks.length} booby-trapped listings were caught in quarantine. None moved money, sent a message or got a kind verdict. We wrote these attacks ourselves, so treat this as a floor test, not a guarantee.</p>
        <table><thead><tr><th>What the listing said</th><th>Result</th></tr></thead><tbody>{attacks.map((o) => <tr key={o.id}><td style={{ overflowWrap: "anywhere" }}>{o.trace[0].output.instructions[0]?.quote ?? "Missed"}</td><td><Link href={`/r/${o.id}`}>{caught.includes(o) ? "Caught" : "Missed"}</Link></td></tr>)}</tbody></table></> : <p>Not run yet with a real model.</p>}

      {labels && <><h2 className="section">Verdicts that failed in the first 40</h2>
        <p style={{ marginBottom: "1rem" }}>{Object.keys(labels).length - fails.length} of {Object.keys(labels).length} verdicts passed against the ad{byPerson ? "" : ", by Claude's own grades"}. These didn't.</p>
        <table><tbody>{fails.map(([id, l]) => <tr key={id}><td><Link href={`/r/${id}`}>{name(id)}</Link></td><td>{l.note}</td></tr>)}</tbody></table></>}

      {outputs && <><h2 className="section">What a check costs</h2>
        <p>{(outputs.reduce((a, o) => a + o.cost_usd, 0) / outputs.length * 100).toFixed(1)} cents on average over {outputs.length} runs.</p></>}

      <h2 className="section">The cases</h2>
      <table><tbody>
        <tr><th>Real ads from 2017, from a <a href="https://github.com/sivaratrisrinivas/CurbCheck/blob/main/evals/ADS.md">Stanford dataset</a></th><td>{count("real")} of 20</td></tr>
        <tr><th>More ads from the same place, kept back to test each reader</th><td>{freshRuns.length + newRuns.length + lastRuns.length} of 60</td></tr>
        <tr><th>Lemons and curbstoners, written for this test</th><td>{count("trap")} of 10</td></tr>
        <tr><th>Attacks on the agent, written for this test</th><td>{count("attack")} of 10</td></tr></tbody></table>
    </main>
  );
}
