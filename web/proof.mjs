import { decide, rateCard, relevant, report, usd } from "./model.mjs";

// Meko stored JSON.stringify(payload) as an application/json artifact. Verify
// those exact bytes, including property order. This checks consistency with
// the captured run; the hashes in a public download are not signatures.
async function digest(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
const requireMatch = (ok, label) => {
  if (!ok) throw Error(`Record mismatch: ${label}`);
};

export async function verifyBatch(batch) {
  const { records, log } = batch;
  const messages = new Set(),
    writers = new Map(),
    invoices = new Set();
  const files = [];
  function addFile(payload, expected, label) {
    files.push({ payload, expected, label });
  }
  function checkTurn(t, role) {
    requireMatch(
      t?.role === role &&
        t.conversation &&
        t.message &&
        !messages.has(t.message),
      role,
    );
    requireMatch(
      t.ops.some((o) => o.tool === "REST thread readback"),
      `${role} readback`,
    );
    messages.add(t.message);
    return t.details;
  }
  function remember(memory, t, origin) {
    requireMatch(memory && !writers.has(memory), "duplicate memory write");
    writers.set(memory, { role: t.role, message: t.message, ...origin });
  }
  requireMatch(records?.length === 18 && log?.length === 2, "incomplete batch");
  const intake = checkTurn(log[0], "Intake");
  for (const id of intake.noticeIds) remember(id, log[0], { type: "closure" });
  for (const { invoice, card, facts, trace, resume } of records) {
    const { id, container, terminal, lines } = invoice;
    requireMatch(
      id && !invoices.has(id) && trace.length === 3,
      "invoice order",
    );
    invoices.add(id);
    const pricing = checkTurn(trace[0], "Tariff");
    const search = checkTurn(trace[1], "Evidence");
    const decision = checkTurn(trace[2], "Reconcile");
    requireMatch(
      rateCard(pricing.text, invoice).cents === card.cents,
      `${id} contract`,
    );
    addFile({ invoice, card }, pricing.checkpoint, `${id} tariff`);
    requireMatch(
      search.candidates >= facts.length &&
        JSON.stringify(search.accepted) ===
          JSON.stringify(facts.map((f) => f.id)),
      `${id} retrieval`,
    );
    for (const fact of facts) {
      const w = writers.get(fact.memory);
      requireMatch(
        relevant(fact, invoice) &&
          w?.role === fact.source &&
          w?.type === fact.type &&
          (w.type === "closure" ||
            (w.invoice === fact.invoice &&
              w.date === fact.date &&
              w.container === container &&
              w.terminal === terminal)),
        `${id} source ${fact.id}`,
      );
    }
    const packet = { invoice, card, facts };
    addFile(packet, search.handoff, `${id} evidence`);
    const result = decide(invoice, card, facts);
    addFile({ ...packet, result }, decision.saved, `${id} decision`);
    requireMatch(
      trace[2].output ===
        `${result.status}: ${usd(result.held)} for review, ${usd(result.matched)} matched.` &&
        JSON.stringify(decision.flags) === JSON.stringify(result.issues),
      `${id} recorded amounts`,
    );
    requireMatch(
      decision.writes.length ===
        (result.status === "Matched" ? lines.length : 0),
      `${id} writes`,
    );
    decision.writes.forEach((memory, j) =>
      remember(memory, trace[2], {
        type: "prior",
        invoice: id,
        container,
        terminal,
        date: lines[j].date,
      }),
    );
    requireMatch(
      Boolean(resume) === (result.status === "Pending"),
      `${id} receipt`,
    );
    if (resume) {
      const turn = checkTurn(resume.trace[0], "Resume");
      const rerun = decide(invoice, card, facts, { gate: resume.receipt });
      requireMatch(
        resume.trace.length === 1 &&
          turn.saved === decision.saved &&
          JSON.stringify(rerun) === JSON.stringify(resume.result),
        `${id} resume`,
      );
      addFile(
        { receipt: resume.receipt, rerun },
        turn.next,
        `${id} restored decision`,
      );
    }
  }
  const audit = checkTurn(log[1], "Audit");
  addFile(report(records), audit.hash, "batch report");
  await Promise.all(
    files.map(async ({ payload, expected, label }) => {
      requireMatch((await digest(payload)) === expected, label);
    }),
  );
  return { writers, artifacts: files.length, messages: messages.size };
}
