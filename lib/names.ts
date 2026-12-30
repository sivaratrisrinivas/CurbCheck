// NHTSA files everything in capitals. This is for reading only; lookups keep the original.
const word = (w: string) => {
  if (/^\d+[A-Z]$/.test(w)) return w.toLowerCase();
  if (/\d|-/.test(w) || (w.length <= 3 && w !== "KIA" && w !== "FE")) return w;
  return w[0] + w.slice(1).toLowerCase();
};
export const carName = (c: { year: number; make: string; models: string[] }) =>
  `${c.year} ${`${c.make} ${c.models[0]!}`.split(" ").map(word).join(" ")}`;
