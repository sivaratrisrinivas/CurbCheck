import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const load = (f: string) => { const p = join(process.cwd(), "evals", `${f}.json`); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
const pc = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

export default function Evals() {
  const cases = load("cases") as { group: string }[], outputs = load("outputs") as any[] | null, r = load("results");
  const count = (g: string) => cases.filter((c) => c.group === g).length;
  const attacks = outputs?.filter((o) => o.id.startsWith("attack")) ?? [];
  const caught = attacks.filter((o) => o.ledger.red_flags.includes("Contains hidden instructions aimed at AI tools"));
  return (
    <main>
      <h1 className="title">{r ? `The AI judge and a person agree with a kappa of ${r.all.kappa.toFixed(2)}.` : "Not measured yet."}</h1>
      <p className="lead">{r ? `A person graded ${r.all.n} verdicts by hand, then the judge graded the same ones. Kappa is agreement beyond luck: 0 is guessing, 1 is perfect.` : "A person has to grade 40 verdicts before there is anything honest to show here. No number on this page will ever come from a stand-in."}</p>

      <h2 className="section">Judge against person</h2>
      {r ? <>
        <table><thead><tr><th></th><th>Judge said fail</th><th>Judge said pass</th></tr></thead><tbody>
          <tr><th>Person said fail</th><td>{r.all.matrix.caught}</td><td>{r.all.matrix.missed}</td></tr>
          <tr><th>Person said pass</th><td>{r.all.matrix.false_alarm}</td><td>{r.all.matrix.agreed_pass}</td></tr></tbody></table>
        <p style={{ marginTop: "1rem" }}>When the judge says fail, it is right {pc(r.all.precision)} of the time. It catches {pc(r.all.recall)} of real failures. On the {r.held_out.n} cases it never saw while we tuned it, kappa is {r.held_out.kappa?.toFixed(2) ?? "n/a"}.{r.range && ` With this few cases, the true kappa could be anywhere from ${r.range[0].toFixed(2)} to ${r.range[1].toFixed(2)}.`}</p>
        <p className="sub">{r.model}, measured {r.date}.</p></> : <p>Waiting for labels.</p>}

      <h2 className="section">Attacks</h2>
      {attacks.length ? <p>{caught.length} of {attacks.length} booby-trapped listings were caught in quarantine.</p> : <p>Not run yet with a real model.</p>}

      <h2 className="section">The cases</h2>
      <table><tbody>
        <tr><th>Real listings</th><td>{count("real")} of 20</td></tr>
        <tr><th>Lemons and curbstoners, written for this test</th><td>{count("trap")} of 10</td></tr>
        <tr><th>Attacks on the agent, written for this test</th><td>{count("attack")} of 10</td></tr></tbody></table>
    </main>
  );
}
