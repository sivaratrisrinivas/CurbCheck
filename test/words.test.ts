import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { scrub } from "../evals/scrub.ts";
import { agreement, type Label } from "../lib/agreement.ts";
import { carName } from "../lib/names.ts";
import { neverCameUp } from "../lib/story.ts";

test("personal details come out of real listings, prices and miles stay", () => {
  assert.equal(
    scrub("Call 555-123-4567 or bob@x.com, 12 N Main Road. VIN WBA3A5C50DF123456. 92000 miles, $8,900 http://a.b/c"),
    "Call [phone] or [email], [address]. VIN WBA3A5C50DF******. 92000 miles, $8,900 [link]");
});

test("car names read like names", () => {
  const name = (make: string, model: string) => carName({ year: 2016, make, models: [model] });
  assert.deepEqual(
    [name("HONDA", "CR-V"), name("BMW", "328I"), name("KIA", "OPTIMA"), name("FORD", "F-150"), name("HYUNDAI", "SANTA FE SPORT")],
    ["2016 Honda CR-V", "2016 BMW 328i", "2016 Kia Optima", "2016 Ford F-150", "2016 Hyundai Santa Fe Sport"]);
});

test("a rule that never came up is not ticked", () => {
  const vin = "Checked the VIN before searching for defects", pack = "Dropped no complaint while compacting";
  const decode = (v: string | null) => ({ name: "decode_vin", input: { vin: v }, output: { car: {}, decoded: null } });
  assert.match(neverCameUp(vin, [decode(null)])!, /No VIN was given/);
  assert.equal(neverCameUp(vin, [decode("WBA3A5C50DF123456")]), null);
  assert.match(neverCameUp(pack, [decode(null)])!, /never needed/);
  assert.equal(neverCameUp(pack, [{ name: "compact", input: {}, output: { dropped: [] } }]), null);
});

test("kappa matches a worked example", () => {
  const many = (human: Label, judge: Label, n: number) => Array.from({ length: n }, () => ({ id: "", human, judge }));
  const a = agreement([...many("fail", "fail", 20), ...many("fail", "pass", 5), ...many("pass", "fail", 10), ...many("pass", "pass", 15)]);
  assert.equal(a.kappa!.toFixed(2), "0.40");
  assert.equal(a.recall, 0.8);
  assert.equal(a.precision!.toFixed(3), "0.667");
});

test("every correction sits on a line that the saved verdict really has", () => {
  const read = (f: string) => JSON.parse(readFileSync(new URL(`../evals/${f}.json`, import.meta.url), "utf8")) as any[];
  const runs = ["outputs", "form2-fresh-opus", "form3-ads-opus", "form4-ads-opus"].flatMap(read);
  for (const c of [...read("misquotes"), ...read("citations").map((x) => ({ run: x.run, where: x.risk }))])
    assert.ok(c.where === "headline" || runs.find((r) => r.id === c.run).verdict.risks.some((r: any) => r.title === c.where), `${c.run}: ${c.where}`);
});
