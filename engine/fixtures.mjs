import { offset } from "../web/model.mjs";
const sites = {
  Alder: ["Oakland", "AL-42", 24000],
  Cypress: ["Long Beach", "CY-17", 18500],
  Birch: ["Tacoma", "BI-09", 31000],
};
export const contracts = Object.entries(sites).map(
  ([yard, [port, id, rate]]) =>
    `${id} | ${yard} | USD cents ${rate} per day. Example contract for import demurrage in ${port}. Last free day is inclusive. Gate-out day is chargeable. Review dates with verified service interruptions. Never add a second full charge for a previously matched day.`,
);
const iso = (n) => offset("2026-12-01", n - 1);
export const notices = [
  ["N-14", "Alder", 8, "verified"],
  ["N-15", "Cypress", 10, "verified"],
  ["N-16", "Birch", 12, "verified"],
  ["N-17", "Alder", 11, "unconfirmed"],
  ["N-18", "Cypress", 8, "unconfirmed"],
  ["N-19", "Birch", 8, "verified"],
].map(([id, terminal, n, status]) => ({
  id,
  terminal,
  date: iso(n),
  type: "closure",
  status,
}));
// id, terminal, first day, line count, last free day, gate-out, expected review dollars, options
const cases = [
  [701, "Alder", 4, 3, 3, 6, 0],
  [702, "Cypress", 6, 3, 5, 8, 0],
  [703, "Birch", 4, 2, 3, 5, 0],
  [704, "Alder", 6, 5, 5, 10, 480, { same: 701 }],
  [705, "Cypress", 9, 4, 8, 12, 185],
  [706, "Alder", 10, 3, 9, 12, 0],
  [707, "Birch", 11, 4, 10, 14, 620, { extra: 1 }],
  [708, "Cypress", 13, 3, 13, 15, 185],
  [709, "Alder", 13, 3, 12, 14, 240],
  [710, "Cypress", 15, 3, 14, 17, 75, { delta: 25 }],
  [711, "Birch", 1, 2, 0, 2, 620, { lag: 31, month: -30 }],
  [712, "Alder", 7, 3, 6, null, 720, { resume: 9 }],
  [713, "Cypress", 7, 2, 6, 8, 370, { same: 702 }],
  [714, "Birch", 7, 3, 6, 9, 310],
  [715, "Alder", 1, 2, 0, 2, 0, { lag: 30, month: -30 }],
  [716, "Alder", 6, 3, 6, 8, 480, { same: 701 }],
  [717, "Cypress", 9, 3, 8, 11, 275, { delta: 30 }],
  [718, "Birch", 16, 4, 15, 19, 0],
];
export const fixtures = cases.map(
  ([id, terminal, n, len, lastFree, gate, expected, o = {}]) => {
    const [port, contract, rate] = sites[terminal],
      fmt = (k) => iso(k + (o.month || 0)),
      lines = Array.from({ length: len }, (_, j) => ({
        date: fmt(n + j),
        cents: rate + (o.delta || 0) * 100,
      }));
    if (o.extra) lines.push({ ...lines.at(-1) });
    return {
      invoice: {
        id: `YP-${id}`,
        container: `YPRU ${6200000 + (o.same || id)}`,
        terminal,
        port,
        contract,
        lines,
        free: fmt(lastFree),
        gate: gate && fmt(gate),
        issued: fmt(n + len - 1 + (o.lag || 2)),
      },
      expected: 100 * expected,
      receipt: o.resume ? fmt(o.resume) : null,
    };
  },
);
