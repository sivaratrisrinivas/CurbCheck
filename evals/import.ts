// npm run evals:import -- labels person evals/new-ads-person.json < pasted.txt
// Turn what a person hands over into committed files. Reads standard input.
//   labels [grader]   lines like "trap-01 pass optional note"; the grader is "person" unless you say otherwise
//   listings   real listings, separated by a line of ---
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { scrub } from "./scrub.ts";

const what = process.argv[2];
const text = readFileSync(0, "utf8");
const cases = JSON.parse(readFileSync("evals/cases.json", "utf8")) as { id: string; group: string }[];
const file = process.argv[4] ?? "evals/labels.json";

if (what === "labels") {
  const labels = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const known = new Set([...cases, ...JSON.parse(readFileSync("evals/new-ads.json", "utf8")) as { id: string }[]].map((c) => c.id));
  for (const line of text.split("\n").map((l) => l.trim()).filter((l) => l && !/^curbcheck grades/i.test(l))) {
    const m = /^(\S+)\s+(pass|fail)\b\s*(.*)$/i.exec(line);
    if (!m || !known.has(m[1]!)) throw new Error(`Can't read this grade: ${line}`);
    labels[m[1]!] = { label: m[2]!.toLowerCase(), note: m[3], grader: process.argv[3] ?? "person" };
  }
  writeFileSync(file, JSON.stringify(labels, null, 1) + "\n");
  console.log(`${Object.keys(labels).length} graded in ${file}`);
} else if (what === "listings") {
  const real = text.split(/^-{3,}\s*$/m).map((x) => scrub(x.trim())).filter((x) => x.length > 20);
  const numbered = real.map((listing, i) => ({ id: `real-${String(i + 1).padStart(2, "0")}`, group: "real", made_up: false, listing, vin: null }));
  writeFileSync("evals/cases.json", JSON.stringify([...numbered, ...cases.filter((c) => c.group !== "real")], null, 1) + "\n");
  console.log(`${real.length} real listings. Read each one for names before committing.`);
} else {
  throw new Error("say labels or listings");
}
