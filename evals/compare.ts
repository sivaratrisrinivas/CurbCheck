// A person's grades against Claude's, on the ads the third reader was tested on. Free.
//   npm run evals:compare [person file] [claude file]
import { readFileSync } from "node:fs";
import { agreement, kappaRange, type Label } from "../lib/agreement.ts";

type Labels = Record<string, { label: Label; note: string; grader: string }>;
const [mine = "evals/new-ads-person.json", theirs = "evals/new-ads-labels.json"] = process.argv.slice(2);
const person = JSON.parse(readFileSync(mine, "utf8")) as Labels, claude = JSON.parse(readFileSync(theirs, "utf8")) as Labels;
const pairs = Object.keys(claude).filter((id) => person[id]).map((id) => ({ id, human: person[id]!.label, judge: claude[id]!.label }));
const a = agreement(pairs), range = kappaRange(pairs), passed = (k: "human" | "judge") => pairs.filter((p) => p[k] === "pass").length;
console.log(`${pairs.length} of ${Object.keys(claude).length} graded by a person`);
console.log(`Passed: person ${passed("human")}, Claude ${passed("judge")}`);
console.log(`Same grade: ${a.matrix.caught + a.matrix.agreed_pass} of ${pairs.length}`);
console.log(`Kappa ${a.kappa?.toFixed(2) ?? "can't be worked out"}${range ? `, 95% range ${range[0].toFixed(2)} to ${range[1].toFixed(2)}` : ", too few fails for a range"}`);
for (const p of pairs) if (p.human !== p.judge) console.log(`${p.id}: person ${p.human} (${person[p.id]!.note || "no note"}), Claude ${p.judge} (${claude[p.id]!.note})`);
