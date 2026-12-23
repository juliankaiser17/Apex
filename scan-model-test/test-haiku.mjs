// Tests Claude Haiku 5.5 on car photos: the 140 labelled test photos plus anything in ./my-photos.
//   node test-haiku.mjs          dry run: lists the photos and the estimated cost, sends nothing
//   node test-haiku.mjs --live   sends the photos (needs ANTHROPIC_API_KEY or an `ant auth login` sign-in)
// Name your own photos after the car, e.g. "Ferrari LaFerrari.jpg". The name is shown to you, never sent.
// Answers are cached in ./results, so a second run does not pay twice.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const LIVE = process.argv.includes("--live");
const BUDGET_USD = 1;
const MODEL = "claude-haiku-5-5";
const PRICE = { in: 0.1 / 1e6, out: 0.5 / 1e6 }; // prompts up to 100k tokens
const MAX_TOKENS = 3000;
const WORST_CASE_USD = 6000 * PRICE.in + MAX_TOKENS * PRICE.out;
const TYPICAL_USD = 0.0005;
const OUT = path.join(here, "results");

const PROMPT = `Identify the main car in this photo for a car-spotting app.
Set photo_type: is this a real, full-size car photographed directly? Answer real, screen, toy, poster, or unsure.
Look at body shape, lights, grille, vents, roofline, wheels and any badges before you decide.
Give the manufacturer, the model, the generation, and the production years of that generation.
The car can be from any maker and any era, including low-volume hypercars, classics and regional models.
Do not include trim or special-edition names in the model unless the photo shows them.
Set confidence to "high" only if visible features rule out similar cars. If you can tell the maker but not the model, leave model empty.
Put other plausible cars in alternatives.`;

const str = { type: "string" };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_car", "photo_type", "visible_features", "make", "model", "generation", "years", "color", "confidence", "alternatives"],
  properties: {
    is_car: { type: "boolean" },
    photo_type: { type: "string", enum: ["real", "screen", "toy", "poster", "unsure"] },
    visible_features: str,
    make: str,
    model: str,
    generation: str,
    years: str,
    color: str,
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    alternatives: { type: "array", items: str },
  },
};

const labels = readCsv(path.join(root, "labels.csv"));
const carnet = new Map(readCsv(path.join(root, "carnet-results.csv")).map((r) => [r.file, r]));
const jobs = [
  ...listPhotos(path.join(here, "my-photos")).map((p) => ({ set: "mine", p, file: path.basename(p) })),
  ...labels.map((l) => ({ set: "test", p: path.join(root, "carnet-test", l.file), file: l.file, label: l })),
].filter((j) => fs.existsSync(j.p));
for (const j of jobs) {
  j.cache = path.join(OUT, `${j.set}-${j.file}.json`);
  j.answer = fs.existsSync(j.cache) ? JSON.parse(fs.readFileSync(j.cache, "utf8")) : null;
}
const todo = jobs.filter((j) => !j.answer);
console.log(`${jobs.length} photos (${jobs.filter((j) => j.set === "mine").length} of yours), ${todo.length} not tested yet.`);
console.log(`Estimated cost: $${(todo.length * TYPICAL_USD).toFixed(2)}. The run stops before $${BUDGET_USD}.`);
if (!LIVE) {
  console.log("Dry run: nothing was sent. Add --live to run it.");
  process.exit(0);
}

fs.mkdirSync(OUT, { recursive: true });
const client = new Anthropic();
let spent = 0;
let running = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (todo.length) {
    // Count the requests still running at their highest possible cost.
    if (spent + (running + 1) * WORST_CASE_USD > BUDGET_USD) {
      console.log("Stopped at the budget.");
      return;
    }
    running++;
    await testPhoto(todo.shift());
    running--;
  }
}));

const scored = jobs.filter((j) => j.label && j.answer);
report("All test photos", scored);
report("Photos CarNET was not confident on", scored.filter((j) => !(Number(carnet.get(j.file)?.probability || 0) >= 0.85)));
const high = scored.filter((j) => j.answer.confidence === "high");
console.log(`\nHigh confidence but wrong model: ${high.filter((j) => !modelOk(j)).length} of ${high.length}`);
const refused = scored.filter((j) => ["screen", "toy", "poster"].includes(j.answer.photo_type));
console.log(`Real cars the app would refuse as a screen, toy or poster: ${refused.length} of ${scored.length}${refused.map((j) => `\n  ${j.file}: ${j.answer.photo_type}`).join("")}`);
const times = scored.map((j) => j.answer.ms).sort((a, b) => a - b);
if (times.length) console.log(`Median time: ${times[times.length >> 1]} ms`);
console.log("\nYour photos (file name -> answer):");
for (const j of jobs.filter((x) => x.set === "mine" && x.answer)) {
  console.log(`  ${j.file} -> ${j.answer.make} ${j.answer.model}, ${j.answer.years} (${j.answer.confidence}), photo: ${j.answer.photo_type}`);
}
console.log(`\nSpent this run: about $${spent.toFixed(3)}`);

async function testPhoto(j) {
  try {
    const started = Date.now();
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mime(j.p), data: fs.readFileSync(j.p).toString("base64") } },
          { type: "text", text: PROMPT },
        ],
      }],
    });
    spent += res.usage.input_tokens * PRICE.in + res.usage.output_tokens * PRICE.out;
    if (res.stop_reason !== "end_turn") {
      console.log(`${j.file}: no answer (${res.stop_reason})`);
      return;
    }
    j.answer = { ...JSON.parse(res.content.find((b) => b.type === "text").text), ms: Date.now() - started };
    fs.writeFileSync(j.cache, JSON.stringify(j.answer, null, 2));
    const mark = j.label && !modelOk(j) ? "   <- WRONG" : "";
    console.log(`${j.file.padEnd(38)} ${j.answer.make} ${j.answer.model} (${j.answer.confidence})${mark}`);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.BadRequestError) {
      console.error(`Stopped: ${e.message}`);
      process.exit(1);
    }
    if (!(e instanceof Anthropic.APIError) && !(e instanceof SyntaxError)) throw e;
    console.log(`${j.file}: failed, run again to retry (${e.message})`);
  }
}

function report(name, rows) {
  const n = (f) => `${rows.filter(f).length}/${rows.length}`;
  console.log(`\n${name}`);
  console.log(`  Haiku:  make ${n(makeOk)}, model ${n(modelOk)}`);
  console.log(`  CarNET: make ${n((j) => carnet.get(j.file)?.make_ok === "true")}, model ${n((j) => carnet.get(j.file)?.model_ok === "true")}`);
}

function norm(s) {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function makeOk(j) {
  const same = { mercedesmaybach: "mercedesbenz", maybach: "mercedesbenz", mercedesamg: "mercedesbenz", datsun: "nissan", hindustan: "hindustanmotors" };
  const maker = (m) => same[norm(m)] ?? norm(m);
  return !!norm(j.answer.make) && maker(j.answer.make) === maker(j.label.make);
}

function modelOk(j) {
  const a = norm(j.answer.model);
  const b = norm(j.label.model);
  return makeOk(j) && !!a && (a.includes(b) || b.includes(a));
}

function mime(p) {
  return { ".png": "image/png", ".webp": "image/webp" }[path.extname(p).toLowerCase()] ?? "image/jpeg";
}

function listPhotos(d) {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => path.join(d, f));
}

function readCsv(p) {
  const lines = fs.readFileSync(p, "utf8").split(/\r?\n/).filter(Boolean)
    .map((l) => (l.startsWith('"') ? l.slice(1, -1).split('","') : l.split(",")).map((c) => c.trim()));
  const head = lines.shift();
  return lines.map((c) => Object.fromEntries(head.map((h, i) => [h, c[i] ?? ""])));
}
