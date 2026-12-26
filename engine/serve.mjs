import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const web = fileURLToPath(new URL("../web/", import.meta.url));
const port = Number(process.env.PORT || 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".csv": "text/csv",
  ".mp4": "video/mp4",
  ".vtt": "text/vtt",
  ".pdf": "application/pdf",
};
http
  .createServer((req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const p = path.resolve(
        web,
        "." +
          (url.pathname === "/"
            ? "/index.html"
            : decodeURIComponent(url.pathname)),
      );
      const type = types[path.extname(p)];
      if (!p.startsWith(web) || !type || !fs.statSync(p).isFile())
        throw Error("missing");
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "no-store");
      fs.createReadStream(p)
        .on("error", () => res.destroy())
        .pipe(res);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
