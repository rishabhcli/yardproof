import { encodeReplay, decodeReplay } from "./replay.mjs";
import { trail } from "./trail.mjs";
import { verifyBatch } from "./proof.mjs";
import { decide, report, csv, usd, date, labels, explain, sources, bySource, impact } from "./model.mjs";
const $ = (id) => document.getElementById(id),
  main = $("main"),
  mobile = matchMedia("(max-width:820px)"),
  dialog = $("dialog");
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const pill = (s) => `<span class="pill ${s}">${s}</span>`;
const btn = (action, text, cl = "", attr = "") =>
  `<button type="button" class="${cl}" data-act="${action}" ${attr}>${text}</button>`;
const download = (name, data, mime) => {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
const money = (name, n, cl = "") =>
  `<div><span>${name}</span><strong class="${cl}">${usd(n)}</strong></div>`;
const base = (x) => decide(x.invoice, x.card, x.facts);
const tabs = ["Charges", "Evidence", "Agent trace"];
let data,
  proof,
  items,
  active,
  panel = 0,
  picked = 0,
  memory = true,
  scope = "both",
  mode = "invoice",
  edit = {},
  resumed = false,
  visible = [];
const ordered = () =>
  [...items].sort((a, b) => {
    const rank = (x) =>
      x.invoice.id === "YP-704"
        ? 0
        : x.resume
          ? 1
          : base(x).status === "Review"
            ? 2
            : 3;
    return rank(a) - rank(b);
  });
function list() {
  const value = $("filter").value.toLowerCase().trim(),
    status = $("status").value;
  visible = ordered().filter((x) => {
    const i = x.invoice,
      a = base(x);
    return (
      (!status || a.status === status) &&
      [
        i.id,
        i.port,
        i.container,
        i.terminal,
        i.contract,
        ...a.issues.map((k) => labels[k]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(value)
    );
  });
  $("count").textContent = `${visible.length} of ${items.length}`;
  $("list").innerHTML =
    visible
      .map((x) => {
        const i = x.invoice,
          a = base(x);
        return `<button class="ticket" data-id="${i.id}" aria-current="${x === active}"><span class="flex"><span class="mono">${i.id}</span><b>${usd(a.billed)}</b></span><span class="flex"><span>${i.port} · ${i.terminal}</span>${pill(a.status)}</span></button>`;
      })
      .join("") ||
    `<div class="empty">No matching invoices.<br>${btn("clear", "Clear filters")}</div>`;
}
const say = (t) => {
  $("announce").textContent = t;
};
function replayHash() {
  return encodeReplay(active, { source: selected(), panel, picked, edit, resumed });
}
function openReplay() {
  const state = decodeReplay(items, location.hash || "#YP-704");
  if (dialog.open) dialog.close();
  if (state) return select(state.record, state);
  select(items.find((x) => x.invoice.id === "YP-704"));
  const warning = document.createElement("p");
  warning.setAttribute("role", "alert");
  warning.textContent = "This link was incomplete. Showing the original YP-704 instead.";
  main.querySelector(".page").prepend(warning);
}
function select(x, state) {
  if (!x) return;
  active = x;
  mode = "invoice";
  panel = state?.panel ?? 0;
  edit = state?.edit ?? {};
  memory = state?.source !== "none";
  scope = memory ? state?.source ?? "both" : "both";
  resumed = state?.resumed ?? false;
  const a = view();
  picked = state?.picked ?? Math.max(0, a.rows.findIndex((l) => l.held));
  $("workspace").className = "";
  list();
  render();
  main.scrollTop = 0;
  main.focus({ preventScroll: true });
  $("list")
    .querySelector("[aria-current=true]")
    ?.scrollIntoView({ block: "nearest" });
  say(`${x.invoice.id}, ${a.status}`);
}
const selected = () => memory ? scope : "none";
const view = () =>
  bySource(active, selected(), {
    ...edit,
    ...(resumed ? { gate: active.resume.receipt } : {}),
  });
function reason(a) {
  const rows = a.rows.filter((r) => r.why.length);
  if (!rows.length)
    return "Every billed date fits the pickup window and the rate sheet. No exception appeared in the selected evidence.";
  if (!a.gate)
    return "The gate-out receipt is missing. All charges stay in review until it arrives.";
  return a.issues
    .map((k) => {
      const affected = rows.filter((r) => r.why.includes(k)),
        dates = [...new Set(affected.map((r) => date(r.date)))].join(", ");
      const fact = affected[0].evidence.find((f) => f.type === k);
      return {
        late: `Issued ${a.lag} days after the final charge. Check the billing clock.`,
        prior: `${fact?.invoice} already includes ${dates} for this container.`,
        closure: `${active.invoice.terminal} had no pickup windows on ${dates}.`,
        free: `${dates} falls within free time.`,
        gate: `${dates} comes after pickup.`,
        repeat: `${dates} appears twice.`,
        rate: `The billed rate differs from ${usd(active.card.cents)} on ${dates}.`,
      }[k];
    })
    .join(" ");
}
function charges(a) {
  const r = a.rows[picked],
    i = active.invoice;
  return `<div class="flex"><h3>Daily charges</h3><span class="muted">${i.contract} · ${usd(active.card.cents)}/day</span></div><div class="daystrip">${a.rows.map((l, n) => btn("day:" + n, `<span>${date(l.date)}</span><strong>${usd(l.cents)}</strong><small>${labels[l.why[0]] || "Matched"}</small>`, l.why.length ? "flag" : "", `aria-pressed="${picked === n}"`)).join("")}</div><div class="reason ${r.why.length ? "flag" : ""}"><div class="flex"><strong>${date(r.date)} · ${r.why.map((k) => labels[k]).join(" + ") || "Matched"}</strong><span class="muted">${usd(r.held)} to review</span></div><p>${explain(r, i, active.card)}</p>${r.evidence.map((f) => btn("panel:1", `View ${f.type === "prior" ? f.invoice : f.id}`, "textbtn")).join(" ")} </div><div class="actions">${btn("edit", "Test different dates")}${btn("save", "Export decision")}${active.resume ? btn("resume", resumed ? "Original record" : "Apply receipt R-712", "primary") : ""}</div>`;
}
function writer(f) {
  const w = proof.writers.get(f.memory);
  return `<code>Memory ${f.memory}</code><code>Written by ${w.invoice || w.role} · message ${w.message}</code>`;
}
function compareSources(a) {
  const held = impact([active], a);
  return `<div class="source-compare"><h3>What changes the hold?</h3>
    <p>Try one source at a time with these dates. Amounts show the full hold.</p>
    <div class="source-options" role="group" aria-label="Records in this replay">${Object.entries(sources).map(([key, label]) =>
      btn("source:" + key, `<span>${label}</span><strong>${usd(held[key])}</strong>`, "", `aria-pressed="${key === selected()}"`)).join("")}</div>
    ${held.overlap ? `<p>Both sources flag the same ${usd(held.overlap)}. It counts once.</p>` : !a.gate ? "<p>The missing receipt already holds every day. Apply it under Charges to see what remains.</p>" : ""}</div>`;
}
function evidence(a) {
  const x = active,
    i = x.invoice;
  return `<section class="detail"><h2>Source records</h2>${compareSources(a)}<div class="entries"><div class="entry"><h3>Invoice ${i.id} · ${i.container}</h3><p>Issued ${date(i.issued)}, ${a.lag} days after the last billed date. Last free day: ${date(a.free)}. Pickup: ${a.gate ? date(a.gate) : "receipt missing"}.</p><span class="muted">${Object.keys(edit).length ? "Includes local date edits." : resumed ? "Includes the R-712 receipt." : "Original invoice dates."}</span></div><div class="entry"><h3>Tariff · ${i.contract}</h3><p>${x.trace[0].details.text}</p><code>Knowledge document ${x.trace[0].details.document}</code></div>${x.facts.map((f) => `<div class="entry"><div class="flex"><h3>${f.type === "prior" ? "Prior match · " + f.invoice : "Terminal notice · " + f.id}</h3><small>${selected() === "both" || selected() === f.type ? "Included" : "Excluded in replay"}</small></div><p>${date(f.date)} · ${f.terminal} · ${f.type === "prior" ? f.container + " already matched." : "No pickup windows available."}</p><p class="muted">${f.source} agent · ${f.status} · similarity ${f.score ?? "unavailable"}</p>${writer(f)}${f.type === "prior" ? btn("jump:" + f.invoice, "Open " + f.invoice, "textbtn") : ""}</div>`).join("") || "<p>No matching shared records. Unrelated retrievals were excluded.</p>"}</div><h3>What this checks</h3><p>Direct import demurrage only. The 30-day check uses the final billed date as a proxy for the last charge incurred. A closure triggers review, not automatic dismissal. No test of payer identity or full invoice compliance.</p><a href="https://www.ecfr.gov/current/title-46/chapter-IV/subchapter-B/part-541/subpart-A/section-541.7" target="_blank" rel="noopener">46 CFR 541.7</a> · <a href="https://www.ecfr.gov/current/title-46/chapter-IV/subchapter-B/part-541/subpart-A/section-541.6" target="_blank" rel="noopener">Invoice fields</a></section>`;
}
function traces(ts, expand = true) {
  return ts
    .map(
      (t, j) =>
        `<details class="entry" ${expand && j === 0 ? "open" : ""}><summary>${String(j + 1).padStart(2, "0")} &nbsp; ${t.role} <span class="muted"> · ${t.ops.length} operations · ${t.ops.reduce((s, o) => s + o.ms, 0).toFixed(1)} ms</span></summary><p>${escape(t.input)}</p><p><strong>${escape(t.output)}</strong></p><code>Message ${t.message}</code><code>${t.time}</code><ul>${t.ops.map((o) => `<li>${o.tool} · ${o.ms} ms</li>`).join("")}</ul><pre>${escape(JSON.stringify(t.details, null, 2))}</pre></details>`,
    )
    .join("");
}
function trace(a) {
  const t = trail(active, resumed);
  const scenario = selected() !== "both" || Object.keys(edit).length > 0;
  const rows = t.rows.map(r => `<li><strong>${r.day}</strong><span>${escape(r.why)}</span><strong>${usd(r.held)}</strong></li>`).join("");
  return `<section class="detail"><h2>${t.title}</h2>
    ${scenario ? `<p class="comparison"><strong>Local scenario: ${usd(a.held)} to review.</strong> The saved decision below still has ${usd(t.held)} in review. This scenario made no new Meko calls.</p>` : ""}
    <p>${t.before ? escape(t.before) + " " : ""}${escape(t.tariff)} ${escape(t.retrieval)}</p>
    ${rows ? `<ul class="breakdown">${rows}</ul>` : "<p>All billed dates fit the contract and pickup window. No exception applied.</p>"}
    <p class="recorded-total"><strong>${t.total} to review</strong> · ${usd(t.matched)} matched</p>
    <div class="actions">${btn("save", "Export decision")}${active.resume ? btn("resume", resumed ? "Original record" : "Apply receipt R-712", "primary") : ""}</div>
    <h3 class="turns">Recorded agent calls</h3>
    <p class="muted">The replay matched the saved tariff, evidence and decision files. Timings include readback. Pricing used rules without a generative model. Rejected IDs are a sample.</p>
    <div class="entries">${traces([...active.trace, ...(resumed ? active.resume.trace : [])], false)}</div></section>`;
}
function render() {
  const x = active,
    i = x.invoice,
    a = view(),
    original = base(x),
    isEdit = Object.keys(edit).length,
    local = isEdit || selected() !== "both",
    simulated = local || resumed;
  const removed = decide(i, x.card, x.facts, {
      free: a.free,
      gate: a.gate,
      memory: false,
    }),
    added = decide(i, x.card, x.facts, {
      free: a.free,
      gate: a.gate,
      memory: true,
    });
  const delta = added.held - removed.held;
  $("queue").setAttribute("aria-pressed", mode === "invoice");
  $("batch").setAttribute("aria-pressed", mode === "report");
  if (mode === "report") return batch();
  main.innerHTML = `<article class="page"><div class="crumb">${btn("mobile", "Queue", "mobile")}<span class="mono">${i.id}</span>${pill(a.status)}<span class="spacer"></span>${simulated ? btn("reset", "Reset") : btn("batch", "All 18 invoices")}</div><h1>${i.port} · ${i.terminal} terminal</h1><p class="subline">${i.container} &nbsp; / &nbsp; Import demurrage &nbsp; / &nbsp; ${date(i.issued)}, 2026</p><div class="tally">${money("Billed", a.billed)}${money("Matched", a.matched, "green")}${money("To review", a.held, a.held ? "red" : "")}</div>
 <div class="summary"><div class="flex"><div><h2>${isEdit ? "Date scenario" : !memory ? "Without shared records" : scope !== "both" ? sources[scope] : resumed ? "Receipt restored" : a.status === "Pending" ? "Waiting for pickup evidence" : a.status === "Matched" ? "All charges match" : `${a.rows.filter((r) => r.why.length).length} of ${a.rows.length} lines flagged`}</h2><p>${reason(a)}</p></div>${btn("memory", "<i></i> Shared memory", "switch", `role="switch" aria-checked="${memory}"`)}</div><div class="note">${memory && scope !== "both" ? `<strong>${sources[scope]}: ${usd(a.held)} to review.</strong> With both: ${usd(added.held)}. Without either: ${usd(removed.held)}.` : delta ? `<strong>${usd(delta)} more to review with memory.</strong> Without it: ${usd(removed.held)} for review.` : `Shared records don’t change the review amount for these dates.`}${local ? ` Local scenario. Original hold: ${usd(original.held)}.` : resumed ? ` Original hold: ${usd(original.held)}.` : ""}</div></div>
 <div class="tabs" role="group" aria-label="Invoice views">${tabs.map((t, n) => btn("panel:" + n, t, "", `aria-pressed="${panel === n}"`)).join("")}</div>${[charges, evidence, trace][panel](a)}<p class="caption">Synthetic invoices · ${local ? "Local scenario" : resumed ? "Recorded Meko receipt" : "Recorded Meko run"} · No payment or dispute is sent.</p></article>`;
  document.title = `${i.id} | Yardproof`;
  const hash = replayHash();
  if (location.hash !== hash) history.replaceState(null, "", hash);
}
function batch() {
  const s = report(items), effects = impact(items);
  main.innerHTML = `<article class="page"><div class="crumb">December 2026 · Synthetic batch</div><div class="flex"><h1>18 import invoices</h1><div class="actions">${btn("csv", "Download audit CSV", "primary")}${btn("print", "Print report")}</div></div><div class="tally">${money("Billed", s.billed)}${money("Matched", s.matched, "green")}${money("To review", s.held, "red")}</div><div class="summary"><h2>${usd(s.extra)} in additional charges flagged</h2><p>Shared memory changed ${s.changed} of ${s.summary.length} review amounts. Without prior matches and terminal notices, the same checks flagged ${usd(s.held - s.extra)}. These are simulated charges, not savings.</p><div class="note">Prior matches alone add ${usd(effects.prior - effects.none)}. Terminal notices alone add ${usd(effects.closure - effects.none)}.${effects.overlap ? ` Shared flags overlap by ${usd(effects.overlap)}.` : ""} The report keeps the original dates, including the pending receipt.</div></div><table><thead><tr><th>Invoice</th><th>Billed</th><th>Without memory</th><th>To review</th><th>Difference</th><th>Reason</th></tr></thead><tbody>${s.summary.map((r) => `<tr><td>${btn("jump:" + r.id, r.id, "textbtn")}</td><td>${usd(r.billed)}</td><td>${usd(r.withoutMemory)}</td><td>${usd(r.held)}</td><td class="${r.extra ? "red" : ""}">${r.extra ? "+" + usd(r.extra) : "0"}</td><td>${r.flags || "Matched"}</td></tr>`).join("")}</tbody></table><h2>Checks on the recorded run</h2><p class="integrity">${proof.artifacts} Meko artifacts matched the replay, including the original decisions, restored receipt and audit. Every shared record used here links to an earlier write. These checks compare files from the same run.</p><div class="entries">${traces(data.log)}</div><a href="data/batch.json" download>Download recorded traces</a></article>`;
  document.title = "Batch report | Yardproof";
}
function modal(title, html) {
  $("heading").textContent = title;
  $("content").innerHTML = html;
  dialog.showModal();
}
function filters() {
  $("filter").value = "";
  $("status").value = "";
  list();
}
function action(name) {
  const [what, arg] = name.split(":");
  const i = active.invoice;
  let focus = name;
  switch (what) {
    case "queue":
      if (mode === "report") return openReplay();
      if (mobile.matches) return action("mobile");
      $("filter").focus();
      return;
    case "mobile":
      $("workspace").className = "mobilelist";
      $("filter").focus();
      return;
    case "jump":
      filters();
      return select(items.find((x) => x.invoice.id === arg));
    case "clear":
      filters();
      $("filter").focus();
      return;
    case "about":
      return modal(
        "About Yardproof",
        `<p>Demurrage is a daily charge for leaving a container in a terminal past its free period. Yardproof compares the bill with pickup records, rate sheets and prior matches.</p><p>These 18 invoices and their contracts are fictional. Three software agents used Meko locally to retrieve evidence and reconcile charges. This public copy replays the captured decisions. No account, live connection or personal data is needed.</p><p>The review queue uses original results. The invoice link keeps your selected day, evidence and any date edits. Copy the address or export the decision to share that view. A match is not authorization to pay. No legal advice.</p><p>Shortcuts: / for search, J and K to move between invoices, Escape to close.</p><a href="https://github.com/rishabhcli/yardproof">Source and setup</a>`,
      );
    case "close":
      dialog.close();
      return;
    case "batch":
      mode = "report";
      $("workspace").className = "report";
      render();
      main.scrollTop = 0;
      main.focus();
      return;
    case "panel":
      panel = Number(arg);
      break;
    case "day":
      picked = Number(arg);
      break;
    case "source":
      memory = arg !== "none";
      scope = memory ? arg : "both";
      picked = Math.max(0, view().rows.findIndex((row) => row.held));
      break;
    case "memory":
      memory = !memory;
      scope = "both";
      break;
    case "reset":
      return select(active);
    case "resume":
      resumed = !resumed;
      edit = {};
      memory = true;
      scope = "both";
      panel = 0;
      picked = resumed ? 1 : 0;
      break;
    case "edit": {
      const a = view();
      modal(
        "Test different dates",
        `<p>Recalculate ${i.id} locally. The saved trace and the batch total stay unchanged.</p><form id="dates"><div class="dategrid"><label>Last free day<input required type="date" min="2026-01-01" max="2026-12-31" name="free" value="${a.free}"></label><label>Pickup day<input required type="date" min="2026-01-01" max="${i.issued}" name="gate" value="${a.gate || ""}"></label></div><div class="actions"><button class="primary" type="submit">Recalculate</button></div></form>`,
      );
      $("dates").onsubmit = (e) => {
        e.preventDefault();
        edit = Object.fromEntries(new FormData(e.target));
        resumed = false;
        dialog.close();
        render();
        main.querySelector("[data-act=edit]").focus();
        say("Updated review " + usd(view().held));
      };
      return;
    }
    case "save":
      return download(
        i.id + ".json",
        JSON.stringify(
          {
            source: "Yardproof synthetic batch",
            record: active,
            replayLink: location.protocol === "file:" ? replayHash() : location.href,
            replay: { memory, sources: selected(), edit, resumed, result: view() },
          },
          null,
          2,
        ),
        "application/json",
      );
    case "csv":
      return download("yardproof-audit.csv", csv(items), "text/csv");
    case "print":
      return window.print();
    default:
      return;
  }
  render();
  main.querySelector(`[data-act="${focus}"]`)?.focus({ preventScroll: true });
  if (what === "panel" && mobile.matches) main.querySelector(".tabs").scrollIntoView({ block: "start" });
  say(`${i.id}: ${usd(view().held)} to review.`);
}
async function init() {
  const res = await fetch("data/batch.json");
  if (!res.ok) throw Error("Could not load decisions");
  data = await res.json();
  try {
    proof = await verifyBatch(data);
  } catch {
    main.innerHTML = '<p role="alert">The saved run could not be verified. No decisions were loaded. Retry over HTTPS or open a fresh offline copy.</p>';
    return;
  }
  items = data.records;
  openReplay();
  window.addEventListener("hashchange", openReplay);
  $("filter").oninput = list;
  $("status").onchange = list;
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || (b.type === "submit" && b.form)) return;
    if (b.dataset.id)
      return select(items.find((x) => x.invoice.id === b.dataset.id));
    action(b.dataset.act || b.id);
  });
  document.addEventListener("keydown", (e) => {
    if (dialog.open || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape" && $("workspace").classList.contains("mobilelist")) {
      $("workspace").className = "";
      main.focus();
      return;
    }
    if (e.target.matches("input,select,textarea")) return;
    if (e.key === "/") {
      e.preventDefault();
      if (mode === "report") openReplay();
      if (mobile.matches) action("mobile");
      $("filter").focus();
      return;
    }
    if (mode === "invoice" && ["j", "k"].includes(e.key) && visible.length) {
      e.preventDefault();
      const at = visible.indexOf(active);
      select(
        visible[
          at < 0
            ? 0
            : (at + (e.key === "j" ? 1 : -1) + visible.length) % visible.length
        ],
      );
    }
  });
  mobile.addEventListener("change", () =>
    $("workspace").classList.remove("mobilelist"),
  );
}
init().catch(() => {
  main.innerHTML =
    '<p role="alert">The batch could not be loaded. Reload this page to try again.</p>';
});
