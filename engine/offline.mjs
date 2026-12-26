import fs from "node:fs";
import { verifyBatch } from "../web/proof.mjs";
import { createHash } from "node:crypto";
const file = (x) => fs.readFileSync("web/" + x, "utf8");
const csp = (code) =>
  `'sha256-${createHash("sha256").update(code).digest("base64")}'`;
const css = file("style.css");
await verifyBatch(JSON.parse(file("data/batch.json")));
const raw = JSON.stringify(JSON.parse(file("data/batch.json"))).replaceAll(
  "<",
  "\\u003c",
);
const source = ["model", "proof", "replay", "trail", "app"]
  .map((name) =>
    file(name + ".mjs")
      .replace(/^import .*?;\n/gm, "")
      .replace(/^export /gm, ""),
  )
  .join("\n")
  .replace(
    /const res = await fetch\("data\/batch.json"\);[\s\S]*?data = await res.json\(\);/,
    () => `data=${raw};`,
  )
  .replace(
    '<a href="data/batch.json" download>Download recorded traces</a>',
    '${btn("alltraces","Download recorded traces","textbtn")}',
  )
  .replace(
    'case "csv":',
    'case "alltraces":return download("yardproof-traces.json",JSON.stringify(data,null,2),"application/json");case "csv":',
  );
if (
  /^import /m.test(source) ||
  source.includes("fetch(") ||
  source.includes('href="data/batch') ||
  source.includes("</script>")
)
  throw Error("Unexpected external reference");
let html = file("index.html")
  .replaceAll(
    "mark.svg",
    "data:image/svg+xml;base64," +
      Buffer.from(file("mark.svg")).toString("base64"),
  )
  .replace(/<link rel="stylesheet"[^>]+>/, () => `<style>${css}</style>`)
  .replace(
    /<script type="module"[^>]+><\/script>/,
    () => `<script type="module">${source}</script>`,
  )
  .replace(
    /default-src [^"]+/,
    `default-src 'none'; img-src data:; style-src ${csp(css)}; script-src ${csp(source)}; base-uri 'none'; form-action 'none'; connect-src 'none'`,
  );
fs.writeFileSync(process.argv[2] ?? "Yardproof-offline.html", html);
