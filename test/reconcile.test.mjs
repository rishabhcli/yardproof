import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixtures, contracts, notices } from "../engine/fixtures.mjs";
import {
  decide,
  rateCard,
  report,
  csv,
  offset,
  day,
  explain,
  relevant,
  usd,
} from "../web/model.mjs";
const batch = JSON.parse(
  fs.readFileSync(new URL("../web/data/batch.json", import.meta.url)),
);
const { records } = batch;
const [r] = records;
const run = (x, opts) => decide(x.invoice, x.card, x.facts, opts);
const index = (n) => records.find((r) => r.invoice.id === "YP-" + n);
for (const { invoice, expected } of fixtures)
  test(
    invoice.id +
      " matches the independently labelled cents and accepted records",
    () => {
      const x = records.find((r) => r.invoice.id === invoice.id);
      assert.deepEqual(x.invoice, invoice);
      const a = run(x);
      assert.equal(a.held, expected);
      assert.equal(a.matched + a.held, a.billed);
      assert.deepEqual(
        x.card,
        rateCard(
          contracts.find((c) => c.startsWith(invoice.contract)),
          invoice,
        ),
      );
      assert.ok(x.facts.every((f) => relevant(f, invoice)));
      assert.match(x.trace.at(-1).output, new RegExp(a.status));
      for (const row of a.rows) {
        assert.ok(row.held >= 0 && row.matched >= 0);
        assert.equal(row.held + row.matched, row.cents);
        assert.doesNotMatch(explain(row, invoice, x.card), /undefined|NaN/);
      }
    },
  );
test("day 30 included, day 31 reviewed", () => {
  assert.equal(run(index(715)).lag, 30);
  assert.equal(run(index(711)).lag, 31);
  assert.deepEqual(run(index(711)).issues, ["late"]);
});
test("prior charge and closure cover two different dates", () => {
  assert.deepEqual(
    run(index(704)).rows.map((l) => l.held),
    [24000, 0, 24000, 0, 0],
  );
  assert.equal(run(index(704), { memory: false }).held, 0);
});
test("unconfirmed or wrong-terminal notice cannot trigger a review", () => {
  const a = index(702);
  assert.equal(decide(a.invoice, a.card, notices).held, 0);
  assert.equal(decide(index(706).invoice, index(706).card, notices).held, 0);
});
test("a prior invoice must match the container and cannot refer to itself", () => {
  const item = index(704),
    prior = item.facts.find((f) => f.type === "prior");
  for (const patch of [
    { invoice: "YP-704" },
    { container: "X" },
    { date: "2026-11-06" },
    { status: "withdrawn" },
  ])
    assert.equal(relevant({ ...prior, ...patch }, item.invoice), false);
});
test("overlapping rate and closure flags never count a dollar twice", () => {
  const a = run(index(717));
  assert.deepEqual(
    a.rows.map((l) => l.held),
    [3000, 21500, 3000],
  );
  assert.equal(a.held, 27500);
});
test("free day and duplicate prior charge overlap without inflating totals", () => {
  const a = run(index(716));
  assert.deepEqual(a.rows[0].why, ["free", "prior"]);
  assert.equal(a.held, 48000);
});
test("resuming a receipt from its Meko checkpoint preserves the original decision", () => {
  const x = index(712);
  assert.equal(run(x).status, "Pending");
  assert.deepEqual(run(x, { gate: x.resume.receipt }), x.resume.result);
  assert.equal(x.resume.result.held, 24000);
  assert.equal(x.resume.trace[0].details.saved, x.trace.at(-1).details.saved);
  assert.equal(run(x).held, 72000);
});
test("trace continuity and artifacts are stored across distinct agents", () => {
  const ids = new Set();
  for (const x of records) {
    assert.deepEqual(
      x.trace.map((t) => t.role),
      ["Tariff", "Evidence", "Reconcile"],
    );
    for (const t of x.trace) {
      assert.ok(!ids.has(t.message));
      ids.add(t.message);
      assert.ok(t.ops.some((o) => o.tool === "REST thread readback"));
      assert.ok(t.ops.every((o) => o.ms >= 0));
      assert.ok(t.ops.some((o) => o.tool === "conversation_add_message"));
    }
    assert.equal(x.trace[1].details.candidates >= x.facts.length, true);
    assert.ok(
      x.facts.every((f) => f.source === "Intake" || f.source === "Reconcile"),
    );
  }
  assert.equal(ids.size, 54);
});
test("export reconciles to all 18 invoices", () => {
  const s = report(records);
  assert.equal(s.billed, 1373500);
  assert.equal(s.held, 456000);
  assert.equal(s.extra, 208000);
  assert.equal(s.changed, 7);
  assert.equal(
    csv(records),
    fs.readFileSync(new URL("../web/data/audit.csv", import.meta.url), "utf8"),
  );
  assert.equal(csv(records).trim().split("\n").length, 19);
  assert.equal(usd(175), "$1.75");
});
test("reject invalid or partial calendar dates and negative amounts", () => {
  for (const s of ["2026-02-29", "2026-2-01", "", null, "2026-01-00"])
    assert.throws(() => day(s));
  assert.equal(offset("2028-02-28", 1), "2028-02-29");
  assert.equal(offset("2026-12-31", 1), "2027-01-01");
  for (const cents of [0, 1.2, -1, NaN, Infinity, 1e10])
    assert.throws(() =>
      decide(
        { ...r.invoice, lines: [{ date: r.invoice.free, cents }] },
        r.card,
        [],
      ),
    );
  assert.throws(() => decide({ ...r.invoice, lines: [] }, r.card, []));
});
test("fail closed on a missing or mismatched tariff", () => {
  assert.throws(() => rateCard(contracts[1], r.invoice));
  assert.throws(() => decide(r.invoice, null, []));
  assert.throws(() => decide(r.invoice, { ...r.card, cents: 0 }, []));
});
test("1,458 scenario pairs conserve every cent with and without memory", () => {
  for (const item of records)
    for (let a = -4; a <= 4; a++)
      for (let b = -4; b <= 4; b++) {
        const opts = {
          free: offset(item.invoice.free, a),
          gate: offset(item.invoice.gate || item.resume.receipt, b),
        };
        const x = run(item, opts),
          y = run(item, { ...opts, memory: false });
        assert.equal(x.billed, y.billed);
        assert.equal(x.held + x.matched, x.billed);
        assert.equal(y.held + y.matched, y.billed);
        assert.ok(x.held >= y.held);
        assert.ok(x.held <= x.billed);
      }
});
