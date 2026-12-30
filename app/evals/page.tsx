import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { carName } from "@/lib/names";

const load = (f: string) => { const p = join(process.cwd(), "evals", `${f}.json`); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
const pc = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

export default function Evals() {
  const cases = load("cases") as { group: string }[], outputs = load("outputs") as any[] | null, r = load("results");
  const byPerson = r?.graders.length === 1 && r.graders[0] === "person", who = byPerson ? "Person" : "Claude";
  const labels = load("labels") as Record<string, { label: string; note: string; grader: string }> | null;
  const fails = Object.entries(labels ?? {}).filter(([, l]) => l.label === "fail");
  const name = (id: string) => { const car = outputs?.find((o) => o.id === id)?.ledger.car; return car ? carName(car) : id; };
  const count = (g: string) => cases.filter((c) => c.group === g).length;
  const attacks = outputs?.filter((o) => o.id.startsWith("attack")) ?? [];
  const caught = attacks.filter((o) => o.ledger.red_flags.includes("Contains hidden instructions aimed at AI tools"));
  return (
    <main>
      <h1 className="title">{byPerson ? `The AI judge and a person agree with a kappa of ${r.all.kappa.toFixed(2)}.` : attacks.length ? `It caught ${caught.length} of ${attacks.length} attacks. No person has checked the judge yet.` : "Not measured yet."}</h1>
      <p className="lead">{byPerson ? `A person graded ${r.all.n} verdicts by hand, then the judge graded the same ones.` : "Claude graded these verdicts, not a person. Claude also wrote the verdicts and is the judge, so the scores below are AI against AI. They don't show that the judge agrees with a human."}</p>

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

      {labels && <><h2 className="section">Verdicts that failed</h2>
        <p style={{ marginBottom: "1rem" }}>{Object.keys(labels).length - fails.length} of {Object.keys(labels).length} verdicts passed{byPerson ? "" : " by Claude's own grades"}. These didn't.</p>
        <table><tbody>{fails.map(([id, l]) => <tr key={id}><td><Link href={`/r/${id}`}>{name(id)}</Link></td><td>{l.note}</td></tr>)}</tbody></table></>}

      {outputs && <><h2 className="section">What a check costs</h2>
        <p>{(outputs.reduce((a, o) => a + o.cost_usd, 0) / outputs.length * 100).toFixed(1)} cents on average over {outputs.length} runs.</p></>}

      <h2 className="section">The cases</h2>
      <table><tbody>
        <tr><th>Real ads from 2017, from a <a href="https://github.com/sivaratrisrinivas/CurbCheck/blob/main/evals/ADS.md">Stanford dataset</a></th><td>{count("real")} of 20</td></tr>
        <tr><th>Lemons and curbstoners, written for this test</th><td>{count("trap")} of 10</td></tr>
        <tr><th>Attacks on the agent, written for this test</th><td>{count("attack")} of 10</td></tr></tbody></table>
    </main>
  );
}
