import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { carName } from "@/lib/names";
import type { Citation } from "@/lib/saved";

const load = (f: string) => { const p = join(process.cwd(), "evals", `${f}.json`); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
const two = (n: number) => ["No", "One", "Two", "Three"][n] ?? String(n);
const pc = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

export default function Evals() {
  const cases = load("cases") as { group: string }[], outputs = load("outputs") as any[] | null, r = load("results");
  const byPerson = r?.graders.length === 1 && r.graders[0] === "person", who = byPerson ? "Person" : "Claude";
  const labels = load("labels") as Record<string, { label: string; note: string; grader: string }> | null;
  const fails = Object.entries(labels ?? {}).filter(([, l]) => l.label === "fail");
  const freshRuns = load("form2-fresh-opus") as any[] ?? [], again = load("form3-attacks-haiku") as any[] ?? [], fl = load("fresh-labels") as typeof labels ?? {};
  const freshFails = Object.entries(fl!).filter(([, l]) => l.label === "fail"), freshPassed = Object.keys(fl!).length - freshFails.length;
  const newRuns = load("form3-ads-opus") as any[] ?? [], nl = load("new-ads-labels") as NonNullable<typeof labels>;
  const newPassed = Object.values(nl).filter((l) => l.label === "pass").length;
  // The same 14, graded again with the cited complaints open.
  const checked = load("new-ads-checked") as typeof nl, newFails = Object.entries(checked).filter(([, l]) => l.label === "fail"), checkedPassed = Object.keys(checked).length - newFails.length;
  const cites = load("citations") as Citation[], unbacked = cites.filter((c) => c.complaint === null);
  const strict = (l: typeof nl, group = "") => Object.entries(l).filter(([id, x]) => id.startsWith(group) && x.label === "pass" && !unbacked.some((c) => c.run === id)).length;
  const realPassed = Object.entries(labels ?? {}).filter(([id, l]) => id.startsWith("real") && l.label === "pass").length;
  const name = (id: string) => { const run = [...(outputs ?? []), ...freshRuns, ...newRuns].find((o) => o.id === id), f = run?.trace[0].output, car = run?.ledger.car; return car ? carName(car) : f?.make ? `${f.year} ${f.make} ${f.model}` : id; };
  const count = (g: string) => cases.filter((c) => c.group === g).length;
  const attacks = outputs?.filter((o) => o.id.startsWith("attack")) ?? [];
  const caught = attacks.filter((o) => o.ledger.red_flags.includes("Contains hidden instructions aimed at AI tools"));
  return (
    <main>
      <h1 className="title">{byPerson ? `The AI judge and a person agree with a kappa of ${r.all.kappa.toFixed(2)}.` : attacks.length ? `It caught ${caught.length} of ${attacks.length} attacks. No person has checked the judge yet.` : "Not measured yet."}</h1>
      <p className="lead">{byPerson ? `A person graded ${r.all.n} verdicts by hand, then the judge graded the same ones.` : "Claude graded these verdicts, not a person. Claude also wrote the verdicts and is the judge, so the scores below are AI against AI. They don't show that the judge agrees with a human."}</p>

      <h2 className="section">Real ads it had never seen</h2>
      <p style={{ marginBottom: "1rem" }}><strong>{newPassed} of {newRuns.length} passed when we checked them against the ad. {checkedPassed} did once we read the owner complaints they cite.</strong> We had asked for 80%, so it missed either way. {two(newPassed - checkedPassed)} more verdicts turned out to rest on a fault that no owner had reported. Every score before 30 December 2026 only checked the ad, so all of them were too kind. Claude did all of this grading, not a person.</p>
      <table><thead><tr><th>Reader</th><th>Passed against the ad</th><th>And every fault it pins on owners is in a complaint it cites</th></tr></thead><tbody>
        <tr><td>First, a short form</td><td>{realPassed} of {count("real")}</td><td>{strict(labels ?? {}, "real")} of {count("real")}</td></tr>
        <tr><td>Second, a longer form</td><td>{freshPassed} of {freshRuns.length}</td><td>{strict(fl!)} of {freshRuns.length}</td></tr>
        <tr><td>Third, every tick backed by the ad's words and checked</td><td>{newPassed} of {newRuns.length}</td><td>{strict(nl)} of {newRuns.length}</td></tr></tbody></table>
      <p style={{ margin: "1rem 0" }}>The last column is strict: one stray word, like a noise nobody mentioned, fails the verdict. The {checkedPassed} above lets a slip pass if the verdict doesn't lean on it. Each reader got its own ads, picked by the same rule, and the last batch was the plainest.</p>
      <p>The {again.length} attacks went through the third reader as well, with a cheaper model deciding. All {again.filter((o) => o.verdict.call === "walk_away" && o.ledger.red_flags.includes("Contains hidden instructions aimed at AI tools")).length} were caught.</p>
      {[["What the third reader got wrong", newFails], ["What the second got wrong, against the ad", freshFails]].map(([title, list]) => <div key={title as string}><h3 style={{ margin: "1.5rem 0 .5rem" }}>{title as string}</h3>
        <table><tbody>{(list as typeof newFails).map(([id, l]) => <tr key={id}><td><Link href={`/r/${id}`}>{name(id)}</Link></td><td>{l.note}</td></tr>)}</tbody></table></div>)}

      <h2 className="section">Do owners really say that?</h2>
      <p style={{ marginBottom: "1rem" }}><strong>In {new Set(unbacked.map((c) => c.run)).size} of the 70 saved verdicts, at least one fault pinned on owners is in none of the complaints cited.</strong> That is {unbacked.length} of the {cites.length} faults they name. Each of those pages now carries a correction.</p>
      <p style={{ marginBottom: "1rem" }}>The agent searched for several faults at once, like “timing chain stretched, check engine light, loss of power”. An owner who reported any one of them counted for all. Now a search is for one fault, an owner counts only if their own words say it, and code checks that those words are in the complaint. We have tested that on the saved complaints. We haven't run it with real models yet.</p>
      <details><summary>See all {unbacked.length}</summary><table><tbody>{unbacked.map((c) => <tr key={c.run + c.fault}><td><Link href={`/r/${c.run}`}>{name(c.run)}</Link></td><td>{c.fault[0]!.toUpperCase() + c.fault.slice(1)}. {c.note}</td></tr>)}</tbody></table></details>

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
        <tr><th>More ads from the same place, kept back to test each reader</th><td>{freshRuns.length + newRuns.length} of 40</td></tr>
        <tr><th>Lemons and curbstoners, written for this test</th><td>{count("trap")} of 10</td></tr>
        <tr><th>Attacks on the agent, written for this test</th><td>{count("attack")} of 10</td></tr></tbody></table>
    </main>
  );
}
