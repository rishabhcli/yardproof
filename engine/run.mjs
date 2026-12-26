import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { call, connect, rest } from "./mcp.mjs";
import { fixtures, notices, contracts } from "./fixtures.mjs";
import { decide, rateCard, report, relevant, usd, csv } from "../web/model.mjs";
const dest = fileURLToPath(new URL("../web/data/", import.meta.url)),
  temp = await fs.mkdtemp(path.join(os.tmpdir(), "yardproof-"));
const timed = async (name, p, ops = []) => {
  const t = performance.now();
  const d = await call(name, p);
  if (!d || d.error || (d.detail && !d.id))
    throw Error(
      name + ": " + (d?.error || "no result") + " " + (d?.detail || ""),
    );
  ops.push({ tool: name, ms: +(performance.now() - t).toFixed(2) });
  return d;
};
await connect();
const init = await timed("conversation_create", { title: "Yardproof setup" });
const { datapack_id } = await timed("datapack_create", {
  conversation_id: init.id,
  name: "Yardproof " + Date.now(),
});
const pack = { datapack_id };
const log = [];
async function agent(id, role, trace) {
  const ops = [];
  const info = await timed(
    "conversation_create",
    { ...pack, agent_id: role, title: `${id} / ${role}` },
    ops,
  );
  const ctx = { ...pack, conversation_id: info.id, agent_id: role };
  return {
    async do(tool, inputs) {
      return timed(tool, { ...ctx, ...inputs }, ops);
    },
    async finish(input, output, details = {}) {
      const a = await timed(
        "conversation_add_message",
        {
          ...ctx,
          input,
          output,
          metadata: JSON.stringify({ id, ops, details }),
        },
        ops,
      );
      const r = await timed(
        "conversation_get",
        { ...ctx, include_messages: true },
        ops,
      );
      const msg = r.messages.find((m) => m.message_id === a.message_id);
      assert.equal(msg.output, output);
      assert.equal(msg.input, input);
      assert.equal(msg.metadata.id, id);
      const t = performance.now();
      const verify = await rest(
        `/datapacks/${datapack_id}/conversations/${info.id}`,
      );
      assert(
        verify.data.conversation.thread.some(
          (m) => m.message_id === a.message_id,
        ),
      );
      ops.push({
        tool: "REST thread readback",
        ms: +(performance.now() - t).toFixed(2),
      });
      trace.push({
        role,
        conversation: info.id,
        message: msg.message_id,
        time: msg.created_at,
        input: msg.input,
        output: msg.output,
        details: msg.metadata.details,
        ops: [...ops],
      });
    },
  };
}
async function store(agent, file, d) {
  const content_base64 = Buffer.from(JSON.stringify(d)).toString("base64");
  const a = await agent.do("artifact_put", {
    content_base64,
    filename: file + ".json",
    content_type: "application/json",
  });
  return a.content_hash;
}
async function load(agent, hash) {
  const a = await agent.do("artifact_get", { content_hash: hash });
  assert.equal(a.content_hash, hash);
  return JSON.parse(Buffer.from(a.content_base64, "base64").toString());
}
async function remember(agent, f) {
  const text =
    f.type === "closure"
      ? `${f.terminal} yard pickup gates unavailable on ${f.date}, status ${f.status}, notice ${f.id}.`
      : `${f.terminal} container ${f.container} demurrage previously matched ${f.date} on invoice ${f.invoice}.`;
  const m = await agent.do("memory_add", { text, metadata: JSON.stringify(f) });
  assert(m.results[0].id);
  return m.results[0].id;
}
const seed = await agent("setup", "Intake", log);
for (const text of contracts) {
  const f = path.join(temp, text.slice(0, 5) + ".txt");
  await fs.writeFile(f, text);
  const doc = await seed.do("knowledgebase_upload_file", { path: f });
  assert(doc.document_key);
}
const noticeIds = [];
for (const f of notices) noticeIds.push(await remember(seed, f));
await seed.finish(
  "Load the rate sheets and terminal notices.",
  "Indexed three contracts and stored six dated notices.",
  { noticeIds },
);
await fs.rm(temp, { recursive: true, force: true });
const records = [];
const round = (v) => (Number.isFinite(v) ? +v.toFixed(5) : null);
for (const { invoice, receipt, expected } of fixtures) {
  const trace = [],
    id = invoice.id;
  const pricing = await agent(id, "Tariff", trace);
  const query = `${invoice.contract} ${invoice.terminal} demurrage USD cents daily rate`;
  let match;
  for (let j = 0; j < 10 && !match; j++) {
    const s = await pricing.do("knowledgebase_search", { query, limit: 5 });
    match = s.results.find((k) =>
      k.chunk_text.startsWith(invoice.contract + " | "),
    );
    if (!match) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  assert(match, "Missing tariff " + invoice.contract);
  const card = rateCard(match.chunk_text, invoice);
  const checkpoint = await store(pricing, id + "-intake", { invoice, card });
  await pricing.finish(
    query,
    `${invoice.contract} allows ${usd(card.cents)} per day at ${card.terminal}.`,
    {
      document: match.document_id,
      match: match.match_type,
      rerank: round(match.rerank_score),
      text: match.chunk_text,
      checkpoint,
    },
  );
  const gate = await agent(id, "Evidence", trace);
  const snap = await load(gate, checkpoint);
  const i = snap.invoice;
  const q = [
    `${i.terminal} yard pickup gates unavailable on ${i.lines.map((l) => l.date).join(" ")}`,
    `${i.terminal} container ${i.container} demurrage previously matched invoice`,
  ];
  const hits = new Map();
  const facts = [];
  for (const query of q) {
    const r = await gate.do("memory_search", { query, limit: 30 });
    for (const h of r.results) {
      const { type, id, terminal, date, status, invoice, container } =
        h.metadata || {};
      if (!id) continue;
      const f = { type, id, terminal, date, status, invoice, container };
      const score = round(h.score);
      if (!hits.has(id) || hits.get(id).score < score)
        hits.set(id, { ...f, source: h.agent_id, memory: h.id, score });
    }
  }
  for (const f of hits.values()) if (relevant(f, i)) facts.push(f);
  const handoff = await store(gate, id + "-evidence", { ...snap, facts });
  await gate.finish(
    "Look up service notices and previously matched charges for " +
      i.container +
      ".",
    `${facts.length} matching records after checking terminal, date, status and container where applicable.`,
    {
      queries: q,
      candidates: hits.size,
      accepted: facts.map((f) => f.id),
      rejected: [...hits.values()]
        .filter((f) => !relevant(f, i))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((f) => f.id),
      handoff,
    },
  );
  const auditor = await agent(id, "Reconcile", trace);
  const packet = await load(auditor, handoff);
  const result = decide(packet.invoice, packet.card, packet.facts);
  if (result.held !== expected)
    console.log(
      id,
      "unexpected evidence",
      facts.map((f) => f.id),
      result.held,
      expected,
    );
  assert.equal(result.held, expected, id);
  const writes = [];
  if (result.status === "Matched") {
    for (const l of packet.invoice.lines) {
      const f = {
        type: "prior",
        id: id + "-" + l.date,
        terminal: i.terminal,
        container: i.container,
        date: l.date,
        status: "matched",
        invoice: id,
      };
      writes.push(await remember(auditor, f));
    }
  }
  const saved = await store(auditor, id + "-result", { ...packet, result });
  await auditor.finish(
    "Reconcile every line against the tariff and shared records.",
    `${result.status}: ${usd(result.held)} for review, ${usd(result.matched)} matched.`,
    { writes, saved, flags: result.issues },
  );
  const record = { ...packet, trace };
  if (receipt) {
    const resumed = [];
    const resume = await agent(id, "Resume", resumed);
    const prior = await load(resume, saved);
    assert.equal(prior.result.status, "Pending");
    const rerun = decide(prior.invoice, prior.card, prior.facts, {
      gate: receipt,
    });
    assert.equal(rerun.held, 24000);
    const next = await store(resume, id + "-resumed", { receipt, rerun });
    await resume.finish(
      "Load the paused review and apply receipt R-712 dated " + receipt + ".",
      `${usd(rerun.held)} still needs review. The original decision is unchanged.`,
      { saved, next },
    );
    record.resume = { receipt, trace: resumed, result: rerun };
  }
  records.push(record);
  console.log(id, result.status, result.held, facts.map((f) => f.id).join(","));
}
const stats = report(records);
const publish = await agent("batch", "Audit", log);
const hash = await store(publish, "batch", stats);
assert.deepEqual(await load(publish, hash), stats);
await publish.finish(
  "Compare the same invoices with and without shared memory.",
  `${stats.changed} review amounts changed.`,
  { hash },
);
const batch = {
  generated: new Date().toISOString(),
  pack: datapack_id,
  log,
  records,
};
await fs.mkdir(dest, { recursive: true });
await fs.writeFile(dest + "batch.json", JSON.stringify(batch, null, 2) + "\n");
await fs.writeFile(dest + "audit.csv", csv(records));
console.log("verified", stats.billed, stats.held, stats.changed, stats.extra);
