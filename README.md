# Yardproof

[Interactive review](https://rawcdn.githack.com/rishabhcli/yardproof/e13df3878f2e79f4891b0df4ac6df10924ff3d7f/web/index.html) (first visit: Open the page) · [Original 73-second walkthrough](https://cdn.jsdelivr.net/gh/rishabhcli/yardproof@ceb741e42c958a3d0d01c8c1a6b218ecb7c0df6d/web/demo.mp4) · [Presentation](docs/Yardproof.pptx) · [CSV](web/data/audit.csv)

An Oakland terminal billed five days at $240 a day. The dates fit the pickup window and the rate matches the contract. A second invoice already covers December 6. The terminal had no pickup windows on December 8. Yardproof puts $480 in review and shows the source of each flag.

This is a synthetic freight desk for ContextCon, challenge 7, Show Your Work. The public app replays a real local Meko run. The data, contracts and terminal names are fictional. No bills are paid or disputes sent.

## Try it

1. Open YP-704. Switch off shared memory. The review amount drops from $480 to $0. Switch it back on and select December 8 to inspect notice N-14.
2. Under Evidence, compare prior matches alone with notices alone. Each leaves $240 to review on a different day. [Agent trace](https://rawcdn.githack.com/rishabhcli/yardproof/e13df3878f2e79f4891b0df4ac6df10924ff3d7f/web/index.html#YP-704?view=trace&line=1) shows the two days together. Expand a turn for the message ID and timings.
3. Open YP-712. There is no pickup receipt, so all $720 wait. Apply receipt R-712. The original hold stays in the trace and $240 remains in review. Date edits are local scenarios. Copy the address or export the decision to reopen the same dates, receipt and evidence.
4. Download the batch CSV. The last column links each invoice to the decision message. The report always uses the original batch, even after a replay.

## Run it locally

Node 22 or newer. The app and the numerical tests have no third-party runtime dependencies.

```sh
npm test
npm start
```

For a self-contained file, run `npm run offline` and open `Yardproof-offline.html`. Its links use the same URL fragments. No local file paths appear in the decision download.

For the server version, open http://127.0.0.1:4173. To run browser checks, leave that server running and use a second shell:

```sh
npm ci
npx playwright install chromium
npm run qa
```

The tests cover four viewport sizes, keyboard navigation, date changes, a missing receipt, downloads and automated accessibility checks. `PW_EXE` can point to an existing Chromium executable.

## Rebuild the evidence with Meko

The bundled data came from [open-source Meko](https://github.com/yugabyte/meko/releases/tag/meko-v1.20261215.0) 1.20261215.0 on macOS arm64. Use a dedicated local data directory, with `meko` on PATH. The generator reads the local server credential from the CLI in memory. It never sends it to the browser. No cloud account or paid API is used.

```sh
export MEKO_HOME="$(mktemp -d)"
export MEKO_PORT=17846
meko start --data-dir "$MEKO_HOME" --port "$MEKO_PORT"
npm run generate
npm test
meko stop
```

The generator creates a new datapack per run. IDs, retrieval scores and timings vary. It writes `web/data/batch.json` and `web/data/audit.csv` after checking the results against the 18 expected amounts in `engine/fixtures.mjs`. These expected amounts are test labels. The decision function never sees them. `npm start` serves only `web/`. The API is loopback only. Keep the local data directory if you want to inspect the original conversations later.

## How a decision travels

Intake indexes three rate cards and writes six dated notices to shared memory. For each invoice:

* Tariff searches Meko knowledge, requires an exact contract and terminal, and saves the parsed rate and invoice as a JSON artifact.
* Evidence retrieves that artifact and searches memory for service notices and older matched charges. A similar sentence is a candidate. An exact day, terminal and verified status are mandatory. Prior matches must also refer to the same container on another invoice.
* Reconcile reads the evidence artifact, checks the lines in cents and writes clean matches back to memory. That is how the first invoice changes the fourth one. A separate resume turn restores YP-712 from its result artifact and applies the receipt.

Every turn saves its input, result and evidence references with `conversation_add_message`. The generator confirms the stored message through MCP and the local REST conversation thread. The browser shows those records and the measured operation durations. The agents use Meko's local retrieval models and deterministic decision rules. There is no generative model in the pricing path. AI coding tools were used for implementation, testing and documentation.

## Checking the replay

Before showing any invoice, the app rebuilds the 54 tariff, evidence and decision files, the receipt result and the batch report. It compares their exact JSON bytes against the 56 SHA-256 values from Meko. Each accepted memory ID also has to match an earlier write. A prior charge must come from the recorded container, date and terminal. A mismatch stops the replay. This checks consistency within a captured run. Someone with write access could replace the files and their hashes together.

The trace lists up to three rejected IDs per invoice as examples. The candidate count covers the complete pair of searches. The recording shows the original interface, before the separate source controls and shareable links.

## What changed

The 18 invoices total $13,735. The same contract and date checks flag $2,480 with shared records removed and $4,560 with them included. Seven amounts change. Prior matches alone add $610. Notices alone add $1,470. If both flag the same charge, the combined total counts it once. This comparison removes both terminal notices and previous matches, keeping all other inputs fixed. It measures the value of those records in a designed example. It cannot establish savings or show that semantic search beats an indexed table.

## Boundaries

This is a review queue for direct import demurrage. The fictional contracts include the pickup day and exempt the last free day. A service closure needs human review. A rate overage flags only the difference unless another issue already flags the full day. Missing receipts pause the entire invoice. Matching is sequential: an unresolved invoice never teaches the next agent that a charge cleared.

The demo uses the final billed date as a proxy for last incurred date. The 30-day rule here models only [46 CFR 541.7(a)](https://www.ecfr.gov/current/title-46/chapter-IV/subchapter-B/part-541/subpart-A/section-541.7). The rule has a different clock for intermediaries. The input fields draw on [46 CFR 541.6](https://www.ecfr.gov/current/title-46/chapter-IV/subchapter-B/part-541/subpart-A/section-541.6). This is a partial screen, not a compliance ruling or authorization to pay. The [FMC closure decision](https://www.fmc.gov/articles/u-s-court-of-appeals-upholds-fmc-decision-that-detention-fees-must-promote-freight-fluidity) was case-specific.
