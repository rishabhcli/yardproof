import { date, decide, explain, usd } from "./model.mjs";

// Only recorded inputs enter this view. Local scenarios are labelled separately.
export function trail(record, restored = false) {
  const { invoice, card, facts, trace, resume } = record;
  const original = decide(invoice, card, facts);
  const saved = restored ? resume.result : original;
  const retrieval = trace[1].details;
  const rows = saved.rows.flatMap((row, index) => {
    if (!row.why.length) return [];
    return [
      {
        index,
        day: date(row.date),
        held: row.held,
        why: explain(row, invoice, card),
        sources: row.evidence.map((f) => f.id),
      },
    ];
  });
  const labels = rows.map((r) => usd(r.held));
  return {
    title: restored ? "Recorded after receipt R-712" : "Original Meko decision",
    held: saved.held,
    matched: saved.matched,
    rows,
    tariff: trace[0].output,
    retrieval: `Evidence kept ${facts.length} of ${retrieval.candidates} candidate records.`,
    before: restored
      ? `The missing receipt held ${usd(original.held)}. R-712 confirms pickup on ${date(resume.receipt)}.`
      : "",
    total:
      labels.length > 1
        ? `${labels.join(" + ")} = ${usd(saved.held)}`
        : usd(saved.held),
  };
}
