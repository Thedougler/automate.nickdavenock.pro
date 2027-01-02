// The coins of the sorter: what the layers' slots take, by the true diameters in millimetres, and then the coin of a job that
// no layer fits, which is bigger than all of them. `pile` is how many coins lie in the slot already.
import { examples } from "./site";

export const coins = [
  { kind: "dime", mm: 18.03, pile: 5, metal: "var(--nickel)" },
  { kind: "nickel", mm: 21.2, pile: 3, metal: "var(--nickel)" },
  { kind: "quarter", mm: 23.88, pile: 6, metal: "var(--nickel)" },
  { kind: "loonie", mm: 26.5, pile: 4, metal: "var(--gold)" },
  { kind: "toonie", mm: 28, pile: 1, metal: "var(--nickel)" },
  { kind: "misfit", mm: 34.5, pile: 0, metal: "var(--ink)" },
] as const;
export type Kind = (typeof coins)[number]["kind"];

export const jobs = examples.map(({ job, lines }, id) => ({ id, job, lines, layer: lines.length - 1 }));
