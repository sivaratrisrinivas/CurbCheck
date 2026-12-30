// How often does the judge agree with a person? "fail" is the class we care about catching.
export type Label = "pass" | "fail";
export type Pair = { id: string; human: Label; judge: Label };

export function agreement(pairs: Pair[]) {
  const n = (h: Label, j: Label) => pairs.filter((p) => p.human === h && p.judge === j).length;
  const m = { caught: n("fail", "fail"), missed: n("fail", "pass"), false_alarm: n("pass", "fail"), agreed_pass: n("pass", "pass") };
  const total = pairs.length || 1;
  const agree = (m.caught + m.agreed_pass) / total;
  const chance = ((m.caught + m.missed) * (m.caught + m.false_alarm) + (m.agreed_pass + m.false_alarm) * (m.agreed_pass + m.missed)) / total ** 2;
  const div = (a: number, b: number) => (b ? a / b : null);
  return { n: pairs.length, matrix: m, precision: div(m.caught, m.caught + m.false_alarm), recall: div(m.caught, m.caught + m.missed), kappa: chance === 1 ? null : (agree - chance) / (1 - chance) };
}

/** 95% range for kappa by resampling the cases. With 40 cases it is wide, and the page should say so. */
export function kappaRange(pairs: Pair[], rounds = 2000): [number, number] | null {
  let seed = 7;
  const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const ks: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const k = agreement(pairs.map(() => pairs[Math.floor(rand() * pairs.length)]!)).kappa;
    if (k !== null) ks.push(k);
  }
  if (ks.length < rounds / 2) return null;
  ks.sort((a, b) => a - b);
  return [ks[Math.floor(ks.length * 0.025)]!, ks[Math.floor(ks.length * 0.975)]!];
}
