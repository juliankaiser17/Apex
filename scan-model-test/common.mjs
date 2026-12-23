// For test-gemma.mjs: the same photos, question and scoring as test-haiku.mjs, which keeps its own copy.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

export const PROMPT = `Identify the main car in this photo for a car-spotting app.
Set photo_type: is this a real, full-size car photographed directly? Answer real, screen, toy, poster, or unsure.
Look at body shape, lights, grille, vents, roofline, wheels and any badges before you decide.
Give the manufacturer, the model, the generation, and the production years of that generation.
The car can be from any maker and any era, including low-volume hypercars, classics and regional models.
Do not include trim or special-edition names in the model unless the photo shows them.
Set confidence to "high" only if visible features rule out similar cars. If you can tell the maker but not the model, leave model empty.
Put other plausible cars in alternatives.`;

const str = { type: "string" };
export const SCHEMA = {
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

/** Every photo, with its saved answer from the folder `out` if it has one. */
export function loadJobs(out) {
  const jobs = [
    ...listPhotos(path.join(here, "my-photos")).map((p) => ({ set: "mine", p, file: path.basename(p) })),
    ...labels.map((l) => ({ set: "test", p: path.join(root, "carnet-test", l.file), file: l.file, label: l })),
  ].filter((j) => fs.existsSync(j.p));
  for (const j of jobs) {
    j.cache = path.join(out, `${j.set}-${j.file}.json`);
    j.answer = fs.existsSync(j.cache) ? JSON.parse(fs.readFileSync(j.cache, "utf8")) : null;
  }
  return jobs;
}

export function summary(who, jobs) {
  const scored = jobs.filter((j) => j.label && j.answer);
  report(who, "All test photos", scored);
  report(who, "Photos CarNET was not confident on", scored.filter((j) => !(Number(carnet.get(j.file)?.probability || 0) >= 0.85)));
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
}

function report(who, name, rows) {
  const n = (f) => `${rows.filter(f).length}/${rows.length}`;
  console.log(`\n${name}`);
  console.log(`  ${`${who}:`.padEnd(7)} make ${n(makeOk)}, model ${n(modelOk)}`);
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

export function modelOk(j) {
  const a = norm(j.answer.model);
  const b = norm(j.label.model);
  return makeOk(j) && !!a && (a.includes(b) || b.includes(a));
}

export function mime(p) {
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
