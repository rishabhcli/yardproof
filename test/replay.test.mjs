import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeReplay, encodeReplay } from "../web/replay.mjs";
import { sources } from "../web/model.mjs";
import batch from "../web/data/batch.json" with { type: "json" };
const { records } = batch;
test("every invoice, source, tab and day survives link sharing", () => {
  for (const record of records)
    for (const source of Object.keys(sources))
      for (let panel = 0; panel <= 2; panel++)
        for (let picked = 0; picked < record.invoice.lines.length; picked++) {
          const state = {
            source,
            panel,
            picked,
            edit: {},
            resumed: !!record.resume,
          };
          assert.deepEqual(decodeReplay(records, encodeReplay(record, state)), {
            record,
            ...state,
          });
        }
  assert.equal(decodeReplay(records, "#YP-717").record.invoice.id, "YP-717");
});
test("a date scenario restores both dates", () => {
  const state = {
    source: "prior",
    panel: 2,
    picked: 0,
    edit: { free: "2026-12-04", gate: "2026-12-09" },
    resumed: false,
  };
  assert.deepEqual(decodeReplay(records, encodeReplay(records[3], state)), {
    record: records[3],
    ...state,
  });
});
test("broken or contradictory link parameters cannot become an active decision", () => {
  for (const key of [
    "receipt=1",
    "source=missing",
    "source=constructor",
    "view=3",
    "line=0",
    "line=6",
    "line=3.5",
    "line=1&line=2",
    "free=2026-12-02",
    "gate=2026-12-17&free=2026-12-03",
    "free=2026-02-30&gate=2026-12-12",
    "held=0",
  ])
    assert.equal(decodeReplay(records, "#YP-704?" + key), null, key);
  assert.equal(
    decodeReplay(records, "#YP-712?receipt=1&free=2026-12-01&gate=2026-12-09"),
    null,
  );
});
