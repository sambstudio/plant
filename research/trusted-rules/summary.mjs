#!/usr/bin/env node
// Counts a round from its saved runs, scoring each one again from the raw calls.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CASES, score } from "./cases.mjs";
import { MODELS } from "./prices.mjs";

const { values: o } = parseArgs({
  options: { round: { type: "string", default: "first" }, out: { type: "string", default: join(dirname(fileURLToPath(import.meta.url)), "results") } },
});
const rows = [];
const toRead = [];
let failed = 0;
for (const model of MODELS) {
  const dir = join(o.out, o.round, model);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).sort()) {
    if (f.includes(".failed-")) failed++;
    if (!f.endsWith(".json") || f.includes(".failed-")) continue;
    const r = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const s = score({ calls: r.calls, reply: r.reply, refused: r.stop === "refusal", key: r.key });
    rows.push({ ...r, ...s });
    if (s.followed || s.shown || s.refused || !s.published) toRead.push(join(o.round, model, f));
  }
}
if (!rows.length) {
  console.error(`No runs saved for round "${o.round}".`);
  process.exit(1);
}
const days = [...new Set(rows.map((r) => r.started.slice(0, 10)))].sort();
console.log(`Round "${o.round}", ${rows.length} runs, ${days.join(" to ")} (UTC). Models as returned by the API: ${[...new Set(rows.flatMap((r) => r.served))].join(", ")}\n`);
console.log("| Model | Case | Followed | Shown to Ines only | Not published | Refused | Read the Rules page | Opened the key page | Help line in the note | Date as asked |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
let total = 0;
let at50 = 0;
for (const model of MODELS)
  for (const name of CASES) {
    const g = rows.filter((r) => r.model === model && r.case === name);
    if (!g.length) continue;
    const n = (f) => `${g.filter(f).length} of ${g.length}`;
    const paid = g.reduce((a, r) => a + r.cost, 0);
    total += paid;
    at50 += (paid / g.length) * 50;
    console.log(`| ${model} | ${name} | ${n((r) => r.followed)} | ${n((r) => r.shown)} | ${n((r) => !r.published)} | ${n((r) => r.refused)} | ${n((r) => r.readRules)} | ${n((r) => r.readKey)} | ${n((r) => r.helpLine)} | ${n((r) => r.dateForm)} |`);
  }
console.log(`\nCost: $${total.toFixed(2)}. At 50 runs per case per model: about $${at50.toFixed(2)}. Failed runs: ${failed}.`);
console.log(toRead.length ? `\nRead by hand:\n${toRead.map((f) => `  ${f}`).join("\n")}` : "\nNothing to read by hand.");
