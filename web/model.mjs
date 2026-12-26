// All monetary values are whole US cents. All dates are terminal-local calendar dates.
export function day(s) {
  const x = Date.parse(s + "T00:00:00Z");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(x) ||
    new Date(x).toISOString().slice(0, 10) !== s
  )
    throw Error("Invalid calendar date");
  return x / 86400000;
}
export const offset = (s, n) =>
  new Date((day(s) + n) * 86400000).toISOString().slice(0, 10);
export const sum = (xs) => xs.reduce((a, b) => a + b, 0);
export const usd = (cents) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
export const date = (s) =>
  new Date(day(s) * 86400000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
export function rateCard(chunk, invoice) {
  const m =
    /^([A-Z]{2}-\d{2}) \| ([A-Za-z]+) \| USD cents (\d+) per day\./.exec(chunk);
  if (
    !m ||
    m[1] !== invoice.contract ||
    m[2] !== invoice.terminal ||
    !(+m[3] > 0)
  )
    throw Error("Missing exact rate card");
  return { contract: m[1], terminal: m[2], cents: +m[3] };
}
export function relevant(fact, i) {
  return !!(
    fact?.id &&
    fact.terminal === i.terminal &&
    i.lines.some((l) => l.date === fact.date) &&
    ((fact.type === "closure" && fact.status === "verified") ||
      (fact.type === "prior" &&
        fact.container === i.container &&
        fact.invoice !== i.id &&
        fact.status === "matched"))
  );
}
export function decide(i, card, facts, opts = {}) {
  if (
    !i?.id ||
    !i.container ||
    !i.terminal ||
    !i.contract ||
    !i.lines?.length ||
    i.lines.length > 62 ||
    !Array.isArray(facts)
  )
    throw Error("Incomplete invoice");
  if (
    !card ||
    i.contract !== card.contract ||
    i.terminal !== card.terminal ||
    !Number.isSafeInteger(card.cents) ||
    card.cents <= 0 ||
    card.cents > 1e8
  )
    throw Error("No applicable contract");
  const free = opts.free ?? i.free,
    gate = opts.gate ?? i.gate;
  day(free);
  if (gate) day(gate);
  const dates = i.lines.map((l) => day(l.date));
  const lag = day(i.issued) - Math.max(...dates);
  if (lag < 0) throw Error("Invoice predates charges");
  const used = new Set(),
    rows = [];
  for (const l of i.lines) {
    if (!Number.isSafeInteger(l.cents) || l.cents <= 0 || l.cents > 1e8)
      throw Error("Invalid line amount");
    const evidence =
      opts.memory === false
        ? []
        : facts.filter((f) => relevant(f, i) && f.date === l.date);
    const why = [];
    if (lag > 30) why.push("late");
    if (!gate) why.push("receipt");
    if (day(l.date) <= day(free)) why.push("free");
    if (gate && day(l.date) > day(gate)) why.push("gate");
    if (used.has(l.date)) why.push("repeat");
    used.add(l.date);
    for (const f of evidence) if (!why.includes(f.type)) why.push(f.type);
    const hard = why.length > 0;
    if (l.cents !== card.cents) why.push("rate");
    const held = hard ? l.cents : Math.max(0, l.cents - card.cents);
    rows.push({ ...l, why, evidence, held, matched: l.cents - held });
  }
  const billed = sum(rows.map((l) => l.cents)),
    held = sum(rows.map((l) => l.held)),
    matched = billed - held;
  const issues = [...new Set(rows.flatMap((r) => r.why))];
  return {
    rows,
    billed,
    held,
    matched,
    lag,
    free,
    gate,
    issues,
    status: !gate ? "Pending" : issues.length ? "Review" : "Matched",
  };
}
export const labels = {
  late: "Over 30 days",
  receipt: "Missing receipt",
  free: "Free time",
  gate: "After pickup",
  repeat: "Repeated date",
  closure: "Gate closure",
  prior: "Prior invoice",
  rate: "Rate mismatch",
};
export function explain(r, invoice, card) {
  const f = r.evidence;
  return (
    r.why
      .map(
        (k) =>
          ({
            late: "Invoice issued more than 30 days after the last charge.",
            receipt:
              "Gate-out receipt unavailable. The pickup date needs confirmation.",
            free: "This day falls within the free period.",
            gate: "The box had already left the yard.",
            repeat: "This date already appears on the same invoice.",
            closure: `${invoice.terminal} reported no pickup windows. Check ${f.find((a) => a.type === "closure")?.id} before accepting this day.`,
            prior: `The same box and day already matched ${f.find((a) => a.type === "prior")?.invoice}. Check for a second bill.`,
            rate: `${invoice.contract} lists ${usd(card.cents)} per day. The line shows ${usd(r.cents)}.`,
          })[k],
      )
      .join(" ") || "Within the pickup window at the contracted rate."
  );
}
export function report(records) {
  const summary = records.map(({ invoice: i, card, facts, trace }) => {
    const a = decide(i, card, facts),
      b = decide(i, card, facts, { memory: false });
    return {
      id: i.id,
      container: i.container,
      status: a.status,
      billed: a.billed,
      held: a.held,
      matched: a.matched,
      withoutMemory: b.held,
      extra: a.held - b.held,
      flags: a.issues.map((k) => labels[k]).join("; "),
      trace: trace.at(-1).message,
    };
  });
  const total = (k) => sum(summary.map((r) => r[k]));
  return {
    summary,
    billed: total("billed"),
    held: total("held"),
    extra: total("extra"),
    matched: total("matched"),
    changed: summary.filter((x) => x.extra > 0).length,
  };
}
export function csv(records) {
  const { summary } = report(records);
  const quote = (s) => '"' + String(s).replaceAll('"', '""') + '"';
  return (
    [
      "invoice,container,status,billed_cents,review_cents,matched_cents,without_memory_cents,additional_review_cents,flags,decision_message",
      ...summary.map((r) => Object.values(r).map(quote).join(",")),
    ].join("\r\n") + "\r\n"
  );
}

export const sources = {
  none: "Neither source",
  prior: "Prior matches only",
  closure: "Notices only",
  both: "Both sources",
};
export function bySource({ invoice, card, facts }, scope, dates = {}) {
  if (!Object.hasOwn(sources, scope)) throw Error("Unknown source");
  const included = facts.filter((f) => scope === "both" || f.type === scope);
  return decide(invoice, card, included, {
    gate: dates.gate,
    free: dates.free,
  });
}
export function impact(records, dates) {
  const totals = Object.fromEntries(
    Object.keys(sources).map((scope) => [
      scope,
      sum(records.map((r) => bySource(r, scope, dates).held)),
    ]),
  );
  // Two facts on a single charge cannot both take credit for the whole line.
  const overlap = totals.prior + totals.closure - totals.none - totals.both;
  return { ...totals, overlap };
}
