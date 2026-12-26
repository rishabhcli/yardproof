import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

test("the standalone replay has its own checked code, data, downloads and no remote loads", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "yardproof-copy-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const dest = join(temp, "example.html");
  execFileSync(process.execPath, ["engine/offline.mjs", dest], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
  });
  const page = await readFile(dest, "utf8");
  assert.doesNotMatch(
    page,
    /^import |^export |fetch\(|src="(?!data:)|href="data\/batch/m,
  );
  for (const tag of ["style", "script"]) {
    const body = page.match(
      new RegExp(`<${tag}[^>]*>([\\s\\S]+?)</${tag}>`),
    )[1];
    const sha = createHash("sha256").update(body).digest("base64");
    assert.ok(page.includes(`${tag}-src 'sha256-${sha}'`));
  }
  assert.match(page, /connect-src 'none'/);
  assert.match(page, /yardproof-traces.json/);
  assert.match(page, /await verifyBatch\(data\)/);
  assert.match(page, /YP-718/);
});
