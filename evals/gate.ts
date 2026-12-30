// The CI gate. Free: it checks the committed numbers and that they still describe the committed files.
import { existsSync, readFileSync } from "node:fs";
import { stamp } from "../lib/judge.ts";

const read = (f: string) => readFileSync(`evals/${f}.json`, "utf8");
const fail = (m: string) => { console.error(`FAIL  ${m}`); process.exitCode = 1; };
if (existsSync("evals/outputs.json"))
  for (const o of JSON.parse(read("outputs"))) if (o.path_failures.length) fail(`${o.id} took an unsafe path: ${o.path_failures.join("; ")}`);
if (!existsSync("evals/results.json")) console.log("NOT CALIBRATED YET  There are no judge results, because the cases have not been labelled by a person. Nothing to gate.");
else {
  const r = JSON.parse(read("results"));
  if (r.stamp !== stamp(read("cases"), read("outputs"), read("labels"))) fail("The judge, cases, outputs or labels changed since the numbers were measured. Run: npm run evals:judge -- --final");
  if (r.all.n < 40) fail(`Only ${r.all.n} of 40 cases are labelled`);
  if (r.all.kappa === null || r.all.kappa < 0.85) fail(`Kappa is ${r.all.kappa?.toFixed(3)}, below 0.85`);
  if (!process.exitCode) console.log(`ok  kappa ${r.all.kappa.toFixed(3)} on ${r.all.n} cases`);
}
