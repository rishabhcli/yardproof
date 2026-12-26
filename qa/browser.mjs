import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const url = process.argv[2] || "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  executablePath: process.env.PW_EXE || undefined,
});
const violations = new Set();
const csv = await fs.readFile(
  new URL("../web/data/audit.csv", import.meta.url),
  "utf8",
);

try {
  for (const [width, height] of [
    [1366, 720],
    [1600, 960],
    [390, 844],
    [320, 640],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
      acceptDownloads: true,
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400 && new URL(r.url()).origin === new URL(url).origin)
        errors.push([r.status(), r.url()]);
    });
    const txt = () => p.locator("main").innerText();
    const act = (k) => p.locator(`[data-act="${k}"]`).first().click();
    const check = async (label) => {
      const tooWide = await p.evaluate(() =>
        [
          "body",
          "main",
          ".page",
          ".daystrip",
          "dialog[open]",
          "#workspace",
          "aside",
        ].flatMap((s) => {
          const el = document.querySelector(s);
          return el && el.clientWidth && el.scrollWidth > el.clientWidth + 1
            ? [[s, el.scrollWidth, el.clientWidth]]
            : [];
        }),
      );
      assert.deepEqual(
        tooWide,
        [],
        `${width} ${label} ${JSON.stringify(tooWide)}`,
      );
    };
    const axe = async (label) => {
      if (![1366, 390].includes(width)) return;
      const a = await new AxeBuilder({ page: p })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      for (const v of a.violations)
        violations.add(
          [v.id, v.nodes[0].target, v.nodes[0].failureSummary].join(" "),
        );
    };
    await p.goto(url);
    if (
      new URL(url).hostname === "rawcdn.githack.com" &&
      (await p.getByRole("button", { name: "Open the page" }).count())
    ) {
      await p.getByRole("button", { name: "Open the page" }).click();
    }
    await p.waitForSelector(".daystrip");
    await check("landing");
    assert.match(await txt(), /\$480 more/);
    await axe("landing");
    await act("day:2");
    assert.match(await txt(), /N-14/);
    await act("memory");
    assert.match(await txt(), /Without shared records/);
    assert.equal(await p.locator(".tally strong").last().innerText(), "$0");
    await act("memory");
    assert.match(await txt(), /N-14/);
    await act("panel:1");
    await check("evidence");
    assert.match(await txt(), /YP-701/);
    assert.match(await txt(), /Written by YP-701 · message/);
    assert.match(await txt(), /Written by Intake · message/);
    await act("source:prior");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$240");
    await act("panel:0");
    assert.match(await p.locator(".reason").innerText(), /Dec 6/);
    await act("panel:1");
    await act("source:closure");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$240");
    await act("panel:0");
    assert.match(await p.locator(".reason").innerText(), /Dec 8/);
    await act("panel:1");
    await act("source:none");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$0");
    await act("source:both");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$480");
    await axe("source controls");
    await act("panel:2");
    await check("trace");
    assert.match(await txt(), /\$240 \+ \$240 = \$480 to review/);
    assert.match(await txt(), /YP-701/);
    assert.match(await txt(), /N-14/);
    await act("memory");
    assert.match(await txt(), /Local scenario: \$0 to review/);
    assert.match(await txt(), /still has \$480 in review/);
    await act("memory");
    await p.locator("summary").first().click();
    assert.match(await txt(), /knowledgebase_search/);
    await p.locator("summary").nth(1).click();
    assert.match(await txt(), /memory_search/);
    await axe("trace");
    await act("panel:0");
    await act("edit");
    await check("edit");
    await p.locator("input[name=free]").fill("2026-12-09");
    await p.getByText("Recalculate", { exact: true }).click();
    assert.match(await txt(), /Date scenario/);
    assert.equal(await p.locator(".tally strong").last().innerText(), "$960");
    assert.match(p.url(), /free=2026-12-09/);
    await p.reload();
    await p.waitForSelector(".daystrip");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$960");
    await act("reset");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$480");
    await p.keyboard.press("/");
    await p.locator("#filter").fill("northpole");
    await p.waitForSelector(".empty");
    await act("clear");
    await p.locator("#status").selectOption("Pending");
    assert.equal(await p.locator(".ticket").count(), 1);
    await p.locator(".ticket").click();
    assert.match(await txt(), /Waiting for pickup/);
    await act("resume");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$240");
    await check("resume");
    await act("panel:2");
    assert.match(await txt(), /Recorded after receipt R-712/);
    assert.match(await txt(), /missing receipt held \$720/);
    assert.equal(await p.locator(".breakdown li").count(), 1);
    await check("receipt trace");
    const [d] = await Promise.all([p.waitForEvent("download"), act("save")]);
    const record = JSON.parse(await fs.readFile(await d.path(), "utf8"));
    assert.equal(record.replay.result.held, 24000);
    assert.equal(record.record.invoice.gate, null);
    assert.ok(record.replayLink.endsWith(new URL(p.url()).hash));
    assert.match(record.replayLink, /receipt=1/);
    await p.locator("#batch").click();
    await p.locator("#queue").click();
    await p.reload();
    await p.waitForSelector(".breakdown");
    assert.match(await txt(), /Recorded after receipt R-712/);
    await act("resume");
    assert.match(await txt(), /Waiting for pickup/);
    await p.locator("#batch").click();
    assert.equal(await p.locator("tbody tr").count(), 18);
    assert.match(await txt(), /\$2,080/);
    await check("batch");
    assert.match(await txt(), /56 Meko artifacts matched/);
    assert.match(await txt(), /alone add \$610.*alone add \$1,470/);
    await axe("batch");
    const [audit] = await Promise.all([p.waitForEvent("download"), act("csv")]);
    assert.equal(await fs.readFile(await audit.path(), "utf8"), csv);
    await act("jump:YP-703");
    assert.match(await txt(), /All charges match/);
    await p.keyboard.press("j");
    assert.match(await txt(), /YP-706/);
    await p.keyboard.press("k");
    assert.match(await txt(), /YP-703/);
    await p.locator("#about").click();
    await check("about");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("dialog").isVisible(), false);
    assert.equal(await p.evaluate(() => document.activeElement.id), "about");
    await p.goto(url.split("#")[0] + "#YP-717");
    await p.reload();
    await p.waitForSelector(".daystrip");
    assert.equal(await p.locator(".tally strong").last().innerText(), "$275");
    assert.deepEqual(errors, []);
    console.log(
      `${width}x${height}: review, memory, receipt, trace, export, keyboard and resize passed`,
    );
    await ctx.close();
  }
  if (new URL(url).hostname === "127.0.0.1") {
    const bad = await browser.newPage();
    await bad.route("**/data/batch.json", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.records[3].trace[1].details.handoff = "different";
      await route.fulfill({ response, json });
    });
    await bad.goto(url);
    await bad.getByRole("alert").waitFor({ timeout: 5000 });
    assert.match(
      await bad.locator("main").innerText(),
      /could not be verified/,
    );
    assert.equal(await bad.locator(".ticket, .tally").count(), 0);
    await bad.close();
    console.log("Changed handoff blocked before display");
  }
  console.log("WCAG A/AA automated scan:", [...violations]);
  assert.equal(violations.size, 0);
} finally {
  await browser.close();
}
