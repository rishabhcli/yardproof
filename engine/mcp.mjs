import { execFileSync } from "node:child_process";
const port = Number(process.env.MEKO_PORT || 7777),
  origin = `http://127.0.0.1:${port}`,
  auth =
    "Bearer " +
    execFileSync("meko", ["token"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
let session;
let n = 0;
export async function rest(path) {
  const r = await fetch(origin + "/api/v1" + path, {
    headers: { Authorization: auth },
    redirect: "error",
  });
  if (!r.ok) throw Error("Meko REST " + r.status);
  return r.json();
}
export async function send(method, params, notify = false) {
  const r = await fetch(origin + "/mcp", {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: auth,
      ...(session ? { "mcp-session-id": session } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(!notify ? { id: ++n } : {}),
      method,
      params,
    }),
  });
  if (!r.ok) throw Error("MCP error " + r.status);
  session = r.headers.get("mcp-session-id") || session;
  const t = await r.text();
  if (!t.trim()) return;
  const data = JSON.parse(
    t.startsWith("event:") || t.startsWith("data:")
      ? t
          .split("\n")
          .find((x) => x.startsWith("data:"))
          .slice(5)
      : t,
  );
  if (data.error) throw Error(data.error.message);
  return data.result;
}
export async function connect() {
  await send("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "yardproof", version: "1.0.0" },
  });
  await send("notifications/initialized", {}, true);
}
export async function call(name, args = {}) {
  const res = await send("tools/call", { name, arguments: args });
  const raw = res.content?.[0]?.text;
  if (res.isError)
    throw Error("Tool " + name + " failed: " + raw?.slice(0, 200));
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
