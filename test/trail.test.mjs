import { test } from "node:test";
import assert from "node:assert/strict";
import batch from "../web/data/batch.json" with { type: "json" };
import { trail } from "../web/trail.mjs";
import { decide } from "../web/model.mjs";

test("every recorded trail accounts for all held cents, including overlapping flags", () => {
  for (const record of batch.records) {
    const t = trail(record);
    assert.equal(
      t.rows.reduce((s, r) => s + r.held, 0),
      t.held,
    );
    assert.equal(
      t.held + t.matched,
      record.invoice.lines.reduce((s, l) => s + l.cents, 0),
    );
    assert.doesNotMatch(JSON.stringify(t), /undefined|NaN/);
  }
  assert.equal(trail(batch.records[16]).total, "$30 + $215 + $30 = $275");
});
test("a local memory-off replay never changes the original evidence or amount", () => {
  const r = batch.records[3];
  assert.equal(decide(r.invoice, r.card, r.facts, { memory: false }).held, 0);
  const t = trail(r);
  assert.equal(t.total, "$240 + $240 = $480");
  assert.match(t.rows[0].why, /YP-701/);
  assert.match(t.rows[1].why, /N-14/);
  assert.deepEqual(
    t.rows.map((l) => l.day),
    ["Dec 6", "Dec 8"],
  );
});
test("the receipt leaves one dated exception and keeps the original wait visible", () => {
  const r = batch.records[11],
    t = trail(r, true);
  assert.match(t.before, /\$720/);
  assert.equal(t.total, "$240");
  assert.deepEqual(
    t.rows.map((l) => l.day),
    ["Dec 8"],
  );
  assert.equal(trail(r).held, 72000);
});
