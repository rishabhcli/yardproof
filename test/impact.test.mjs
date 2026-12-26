import { test } from "node:test";
import assert from "node:assert/strict";
import batch from "../web/data/batch.json" with { type: "json" };
import { bySource, impact, report } from "../web/model.mjs";
const { records } = batch;

test("replay each source separately before combining, for all 18 original invoices", () => {
  assert.deepEqual(impact(records), {
    none: 248000,
    prior: 309000,
    closure: 395000,
    both: 456000,
    overlap: 0,
  });
  for (const [j, row] of report(records).summary.entries()) {
    const x = impact([records[j]]);
    assert.equal(x.both, row.held);
    assert.equal(x.none, row.withoutMemory);
    assert.equal(x.prior - x.none + x.closure - x.none - x.overlap, row.extra);
  }
});
test("the same $240 points to different dates under each source", () => {
  const billed = (scope) =>
    bySource(records[3], scope)
      .rows.filter((l) => l.held)
      .map((l) => l.date);
  assert.deepEqual(billed("prior"), ["2026-12-06"]);
  assert.deepEqual(billed("closure"), ["2026-12-08"]);
  assert.throws(() => billed("other"), /Unknown source/);
});
test("two sources flagging the same charge overlap, not two dollars per dollar", () => {
  const r = structuredClone(records[3]);
  r.facts[0].date = r.facts[1].date;
  assert.deepEqual(impact([r]), {
    none: 0,
    prior: 24000,
    closure: 24000,
    both: 24000,
    overlap: 24000,
  });
});
test("a missing receipt already holds every line until restoration", () => {
  const r = records[11];
  assert.equal(impact([r]).none, impact([r]).both);
  const x = impact([r], { gate: r.resume.receipt });
  assert.equal(x.closure - x.none, 24000);
});
