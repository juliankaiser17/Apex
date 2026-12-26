// Tests Gemma 4 (an open model, run by Cloudflare) on the same photos and question as test-haiku.mjs.
//   node test-gemma.mjs          dry run: lists the photos and the free allowance needed, sends nothing
//   node test-gemma.mjs --live   sends the photos (needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AUTH_TOKEN)
//   add --think                 lets Gemma think before it answers: slower, uses more of the allowance
// Cloudflare gives 10,000 free "neurons" a day per account, and the live scanner may use the same ones.
// This test stops at 6,000 a day, both versions together. Answers are kept in ./results, so a second run only does the rest.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PROMPT, SCHEMA, loadJobs, mime, modelOk, summary } from "./common.mjs";

const LIVE = process.argv.includes("--live");
const THINK = process.argv.includes("--think");
const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const NEURONS = { in: 9091 / 1e6, out: 27273 / 1e6 };
const MAX_TOKENS = THINK ? 4000 : 1000;
const DAY_LIMIT = 6000;
const TYPICAL = THINK ? 50 : 9; // 9 measured on 2026-12-23, 50 is a guess
const WORST_CASE = 3000 * NEURONS.in + MAX_TOKENS * NEURONS.out;
const RESULTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "results");
const OUT = path.join(RESULTS, THINK ? "gemma-think" : "gemma");
// Cloudflare does not promise to follow the schema, so the question names the fields too.
const QUESTION = `${PROMPT}
Answer with one JSON object only, with these fields: ${SCHEMA.required.join(", ")}. is_car is true or false, alternatives is a list, confidence is high, medium or low.`;

const jobs = loadJobs(OUT);
const todo = jobs.filter((j) => !j.answer);
const usedFile = path.join(RESULTS, "gemma", `used-${new Date().toISOString().slice(0, 10)}.txt`); // Cloudflare's day is UTC
let used = fs.existsSync(usedFile) ? Number(fs.readFileSync(usedFile, "utf8")) : 0;
console.log(`${jobs.length} photos (${jobs.filter((j) => j.set === "mine").length} of yours), ${todo.length} not tested yet.`);
console.log(`Estimate: ${todo.length * TYPICAL} of Cloudflare's 10,000 free neurons a day. This test has used ${Math.round(used)} today and stops at ${DAY_LIMIT}.`);
if (!LIVE) {
  console.log("Dry run: nothing was sent. Add --live to run it.");
  process.exit(0);
}

const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
const token = process.env.CLOUDFLARE_AUTH_TOKEN?.trim();
if (!account || !token) {
  console.error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AUTH_TOKEN first. Nothing was sent.");
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.dirname(usedFile), { recursive: true });
let running = 0;
let stop = "";
// One photo first: if its answer is unusable, don't use up the allowance on the rest.
if (todo.length) {
  const first = todo[0];
  await worker(1);
  if (!stop && !first.answer) stop = "the first photo got no usable answer";
}
await Promise.all([worker(), worker(), worker()]);
if (stop) console.log(`\nStopped: ${stop}.`);

const left = jobs.filter((j) => !j.answer).length;
if (left) console.log(`${left} photos have no answer yet and are not in the scores below. Run it again to finish them.`);
summary("Gemma", jobs);
const lengths = jobs.filter((j) => j.answer?.tokens).map((j) => j.answer.tokens).sort((a, b) => a - b);
if (lengths.length) console.log(`\nMedian answer length: ${lengths[lengths.length >> 1]} tokens (thinking ${THINK ? "on" : "off"})`);
if (THINK) console.log("Gemma without thinking: model 108/140");
console.log("Haiku in the earlier blind test: model 121/140");
console.log(`\nFree neurons used by this test today: about ${Math.round(used)}`);
if (stop) process.exitCode = 1;

async function worker(count = Infinity) {
  while (todo.length && count-- > 0 && !stop) {
    // Count the requests still running at their highest expected use.
    if (used + (running + 1) * WORST_CASE > DAY_LIMIT) {
      stop = "today's limit for this test is reached, carry on tomorrow";
      return;
    }
    running++;
    await testPhoto(todo.shift());
    running--;
  }
}

function addUse(n) {
  used += n;
  fs.writeFileSync(usedFile, String(used));
}

async function testPhoto(j) {
  const started = Date.now();
  let status, body;
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(THINK ? 180000 : 60000),
      body: JSON.stringify({
        messages: [{
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${mime(j.p)};base64,${fs.readFileSync(j.p).toString("base64")}` } },
            { type: "text", text: QUESTION },
          ],
        }],
        max_completion_tokens: MAX_TOKENS,
        temperature: 0,
        chat_template_kwargs: { enable_thinking: THINK },
        response_format: { type: "json_schema", json_schema: { name: "car", schema: SCHEMA, strict: true } },
      }),
    });
    status = res.status;
    body = await res.json();
  } catch (e) {
    addUse(WORST_CASE); // Cloudflare may have counted it
    console.log(`${j.file}: failed, run again to retry (${e.message})`);
    return;
  }
  if (status !== 200 || !body?.result) {
    const err = body?.errors?.[0] ?? {};
    const why = `Cloudflare said ${status} ${err.code ?? ""} ${err.message ?? ""}`.trim();
    if ([3036, 4006].includes(err.code)) stop = "Cloudflare's free allowance for today is used up";
    else if (status >= 400 && status < 500 && ![408, 429].includes(status)) stop = why;
    else console.log(`${j.file}: failed, run again to retry (${why})`);
    return;
  }
  const { choices, usage } = body.result;
  addUse(usage ? usage.prompt_tokens * NEURONS.in + usage.completion_tokens * NEURONS.out : WORST_CASE);
  const answer = readAnswer(choices?.[0]?.message?.content);
  if (!answer) {
    console.log(`${j.file}: no usable answer (${choices?.[0]?.finish_reason ?? "empty"}), run again to retry`);
    return;
  }
  j.answer = { ...answer, ms: Date.now() - started, tokens: usage?.completion_tokens };
  fs.writeFileSync(j.cache, JSON.stringify(j.answer, null, 2));
  console.log(`${j.file.padEnd(38)} ${answer.make} ${answer.model} (${answer.confidence})${j.label && !modelOk(j) ? "   <- WRONG" : ""}`);
}

function readAnswer(content) {
  // The answer has no objects inside it, so the last "{" starts it even if thinking comes first.
  try {
    const a = typeof content === "string" ? JSON.parse(content.slice(content.lastIndexOf("{"), content.lastIndexOf("}") + 1)) : content;
    const ok = typeof a?.is_car === "boolean" && ["make", "model"].every((k) => typeof a[k] === "string")
      && SCHEMA.properties.photo_type.enum.includes(a.photo_type) && SCHEMA.properties.confidence.enum.includes(a.confidence);
    return ok ? a : null;
  } catch {
    return null;
  }
}
