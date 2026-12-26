import { day, sources } from "./model.mjs";

// All replay inputs stay in the URL fragment. IDs and edits must come from the
// captured batch or the exact same ranges as the date form.
export function encodeReplay(record, { source, panel, picked, edit, resumed }) {
  const p = new URLSearchParams();
  if (source !== "both") p.set("source", source);
  if (panel) p.set("view", ["charges", "evidence", "trace"][panel]);
  if (picked != null) p.set("line", String(picked + 1));
  if (resumed) p.set("receipt", "1");
  if (edit.free) {
    p.set("free", edit.free);
    p.set("gate", edit.gate);
  }
  return `#${record.invoice.id}${p.size ? "?" + p : ""}`;
}
export function decodeReplay(records, fragment) {
  const [id, query = ""] = fragment.replace(/^#/, "").split(/\?(.*)/s);
  const record = records.find((r) => r.invoice.id === id);
  if (!record) return null;
  const q = new URLSearchParams(query);
  const keys = ["source", "line", "view", "receipt", "gate", "free"];
  for (const key of q.keys())
    if (!keys.includes(key) || q.getAll(key).length !== 1) return null;
  const source = q.get("source") ?? "both";
  const panel = ["charges", "evidence", "trace"].indexOf(
    q.get("view") ?? "charges",
  );
  if (!Object.hasOwn(sources, source) || panel < 0) return null;
  const resumed = q.has("receipt");
  if (resumed && (!record.resume || q.get("receipt") !== "1")) return null;
  const edit = {};
  if (q.has("free") || q.has("gate")) {
    if (resumed) return null;
    for (const key of ["free", "gate"]) {
      const value = q.get(key);
      if (
        !value ||
        value < "2026-01-01" ||
        value > (key === "gate" ? record.invoice.issued : "2026-12-31")
      )
        return null;
      try {
        day(value);
      } catch {
        return null;
      }
      edit[key] = value;
    }
  }
  let picked;
  if (q.has("line")) {
    if (!/^[1-9]\d*$/.test(q.get("line"))) return null;
    picked = Number(q.get("line")) - 1;
    if (picked >= record.invoice.lines.length) return null;
  }
  return { record, source, panel, picked, edit, resumed };
}
