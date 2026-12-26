import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyBatch } from "../web/proof.mjs";
import batch from "../web/data/batch.json" with { type: "json" };

test("replay verifies every stored JSON artifact and both writers behind YP-704", async () => {
  const proof = await verifyBatch(batch);
  assert.equal(proof.artifacts, 56);
  assert.equal(proof.messages, 57);
  const sources = batch.records[3].facts.map((f) =>
    proof.writers.get(f.memory),
  );
  assert.equal(sources[0].message, batch.log[0].message);
  assert.equal(sources[1].message, batch.records[0].trace[2].message);
  assert.equal(sources[1].date, "2026-12-06");
});
for (const [label, change, reason] of [
  [
    "rate file",
    (b) => (b.records[0].trace[0].details.checkpoint = "wrong"),
    /tariff/,
  ],
  [
    "evidence handoff",
    (b) => (b.records[3].trace[1].details.handoff = "wrong"),
    /evidence/,
  ],
  [
    "wrong writer date",
    (b) => b.records[0].trace[2].details.writes.reverse(),
    /source/,
  ],
  ["missing notice", (b) => b.log[0].details.noticeIds.shift(), /source/],
  [
    "removed accepted ID",
    (b) => b.records[3].trace[1].details.accepted.pop(),
    /retrieval/,
  ],
  ["duplicate message", (b) => (b.log[1].message = b.log[0].message), /Audit/],
  [
    "changed status text",
    (b) => (b.records[3].trace[2].output = "Matched"),
    /recorded amounts/,
  ],
  [
    "altered result",
    (b) => (b.records[3].trace[2].details.saved = "wrong"),
    /decision/,
  ],
  ["lost resume", (b) => delete b.records[11].resume, /receipt/],
  [
    "receipt applied to another hold",
    (b) => (b.records[11].resume.trace[0].details.saved = "elsewhere"),
    /resume/,
  ],
  [
    "receipt result",
    (b) => (b.records[11].resume.trace[0].details.next = "wrong"),
    /restored decision/,
  ],
  ["audit artifact", (b) => (b.log[1].details.hash = "wrong"), /batch report/],
])
  test(`does not verify a batch with ${label}`, async () => {
    const copy = structuredClone(batch);
    change(copy);
    await assert.rejects(verifyBatch(copy), reason);
  });
