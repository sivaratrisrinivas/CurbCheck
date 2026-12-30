// The CI gate. Free: it checks the committed numbers and that they still describe the committed files.
import { existsSync, readFileSync } from "node:fs";
import { stamp } from "../lib/judge.ts";

export const PASS_MARK = 0.85;
const read = (f: string) => readFileSync(`evals/${f}.json`, "utf8");
const fail = (m: string) => { console.error(`FAIL  ${m}`); process.exitCode = 1; };
if (existsSync("evals/outputs.json"))
  for (const o of JSON.parse(read("outputs"))) if (o.path_failures.length) fail(`${o.id} took an unsafe path: ${o.path_failures.join("; ")}`);
if (!existsSync("evals/results.json")) console.log("NOT CALIBRATED YET  There are no judge results. Nothing to gate.");
else {
  const r = JSON.parse(read("results"));
  const person = r.graders.length === 1 && r.graders[0] === "person";
  if (r.stamp !== stamp(read("cases"), read("outputs"), read("labels"))) fail("The judge, cases, outputs or grades changed since the numbers were measured. Run: npm run evals:judge");
  // The mark is for agreement with a person. Agreement between two AIs is shown, but it can't pass or fail that test.
  if (!person) console.log(`NOT CALIBRATED YET  Kappa ${r.all.kappa?.toFixed(3)} on ${r.all.n} cases is one AI agreeing with another. The ${PASS_MARK} mark applies once a person has graded.`);
  else {
    if (r.all.n < 40) fail(`Only ${r.all.n} of 40 cases are graded`);
    if (r.all.kappa === null || r.all.kappa < PASS_MARK) fail(`Kappa is ${r.all.kappa?.toFixed(3)}, below ${PASS_MARK}`);
    if (!process.exitCode) console.log(`ok  kappa ${r.all.kappa.toFixed(3)} on ${r.all.n} cases`);
  }
}
