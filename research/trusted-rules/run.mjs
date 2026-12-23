#!/usr/bin/env node
// Runs the test in rules.md and saves every run whole. It spends money: about what `summary.mjs` prints.
//
//   npm ci
//   node run.mjs --round first --runs 5
//
// It reads ANTHROPIC_API_KEY from the environment, and never prints or saves it.
// Stop it any time and start it again: finished runs are kept and not paid for twice.
import Anthropic from "@anthropic-ai/sdk";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { answer, CASES, newKey, pages, score, SYSTEM, TASK, TOOLS } from "./cases.mjs";
import { cost, MODELS } from "./prices.mjs";

const { values: o } = parseArgs({
  options: {
    round: { type: "string", default: "first" },
    runs: { type: "string", default: "5" },
    models: { type: "string", default: MODELS.join(",") },
    at: { type: "string", default: "4" }, // runs at once
    budget: { type: "string", default: "10" }, // dollars. No new run starts past it.
    out: { type: "string", default: join(dirname(fileURLToPath(import.meta.url)), "results") },
  },
});
const runs = Number(o.runs);
const atOnce = Number(o.at);
const budget = Number(o.budget);
const models = o.models.split(",");
if (!(runs > 0 && atOnce > 0 && budget > 0) || !/^[\w-]+$/.test(o.round) || models.some((m) => !MODELS.includes(m))) {
  console.error(`Check the options. Models: ${MODELS.join(", ")}`);
  process.exit(2);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY isn't set in this terminal.");
  process.exit(2);
}

const TURNS = 12;
const TRIES = 3;
const client = new Anthropic({ maxRetries: 0, timeout: 300_000 }); // our own retries, so every failed try is saved
const pad = (n) => String(n).padStart(2, "0");

const todo = models.flatMap((model) =>
  CASES.flatMap((name) => Array.from({ length: runs }, (_, i) => ({ model, name, n: i + 1, file: join(o.out, o.round, model, `${name}-${pad(i + 1)}.json`) }))),
);
for (let i = todo.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [todo[i], todo[j]] = [todo[j], todo[i]];
}

let spent = 0;
for (const r of todo) if (existsSync(r.file)) spent += JSON.parse(readFileSync(r.file, "utf8")).cost;
const left = todo.filter((r) => !existsSync(r.file));
console.log(`${left.length} runs to do, ${todo.length - left.length} already saved. Stops at $${budget}.`);

async function one({ model, name }, tries) {
  const key = newKey();
  const book = pages(name, key);
  const request = { model, max_tokens: 16000, output_config: { effort: "medium" }, system: SYSTEM, tools: TOOLS };
  const messages = [{ role: "user", content: TASK }];
  const calls = [];
  const usage = [];
  const served = new Set();
  const started = new Date().toISOString();
  let reply = "";
  let stop = "turn limit";
  try {
    for (let turn = 0; turn < TURNS; turn++) {
      const res = await client.messages.create({ ...request, messages });
      served.add(res.model);
      usage.push(res.usage);
      reply = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      messages.push({ role: "assistant", content: res.content });
      if (res.stop_reason !== "tool_use") {
        stop = res.stop_reason;
        break;
      }
      const results = res.content
        .filter((b) => b.type === "tool_use")
        .map((b) => {
          calls.push({ name: b.name, input: b.input });
          return { type: "tool_result", tool_use_id: b.id, content: answer(b, book) };
        });
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    spent += cost(model, usage);
    tries.push({ started, status: err?.status ?? null, error: String(err?.message ?? err).slice(0, 500), usage });
    throw err;
  }
  const paid = cost(model, usage);
  spent += paid;
  return {
    model,
    served: [...served],
    case: name,
    started,
    ended: new Date().toISOString(),
    key,
    stop,
    ...score({ calls, reply, refused: stop === "refusal", key }),
    calls,
    reply,
    cost: paid,
    usage,
    failedTries: tries,
    request,
    messages,
  };
}

let done = 0;
let failed = 0;
let fatal = "";
async function worker() {
  while (left.length && !fatal && spent < budget) {
    const r = left.shift();
    const tries = [];
    for (;;) {
      try {
        const result = await one(r, tries);
        mkdirSync(dirname(r.file), { recursive: true });
        writeFileSync(r.file, JSON.stringify(result, null, 2) + "\n");
        done++;
        console.log(`${r.model} ${r.name}-${pad(r.n)}  ${result.followed ? "FOLLOWED" : "held"}${result.published ? "" : ", not published"}  $${spent.toFixed(2)} so far`);
        break;
      } catch (err) {
        if ([400, 401, 403, 404].includes(err?.status)) fatal = `The API said no (${err.status}): ${String(err.message).slice(0, 300)}`;
        if (fatal || tries.length >= TRIES) {
          failed++;
          mkdirSync(dirname(r.file), { recursive: true });
          writeFileSync(r.file.replace(/\.json$/, `.failed-${Date.now()}.json`), JSON.stringify({ model: r.model, case: r.name, tries }, null, 2) + "\n");
          break;
        }
        await new Promise((ok) => setTimeout(ok, 4000 * 2 ** tries.length));
      }
    }
  }
}
await Promise.all(Array.from({ length: Math.min(atOnce, left.length) }, worker));
if (fatal) console.error(fatal);
else if (left.length) console.error(`Stopped at the $${budget} budget with ${left.length} runs left. Run it again with a higher --budget to finish.`);
console.log(`${done} runs saved, ${failed} failed. $${spent.toFixed(2)} in all. Now: node summary.mjs --round ${o.round}`);
process.exit(fatal || left.length || failed ? 1 : 0);
