// Window 6: applies the exact, reviewed edits to src/api/analyze.ts and api/analyze.js under <root>.
// Refuses if an anchor is missing or the file is already patched. Never run against the repo root until the
// owner has lifted the guard for exactly these two files (docs/ui-migration/recognition/WINDOW6_PROPOSAL.md).
//   node scripts/scan-verify/window6/apply-window6.mjs <root>
// Line endings are kept as found (Windows checkouts use CRLF).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.argv[2];
if (!root) { console.error('usage: node scripts/scan-verify/window6/apply-window6.mjs <root>'); process.exit(2); }

const CRLF = /\r\n/g;
const read = f => { const raw = fs.readFileSync(f, 'utf8'); return { crlf: raw.includes('\r\n'), text: raw.replace(CRLF, '\n') }; };
const write = (f, text, crlf) => fs.writeFileSync(f, crlf ? text.replace(/\n/g, '\r\n') : text);

function replaceOnce(text, from, to, file) {
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`${file}: anchor found ${n} times (expected 1): ${from.slice(0, 80)}`);
  return text.replace(from, to);
}

// ---- src/api/analyze.ts ----
const tsFile = path.join(root, 'src/api/analyze.ts');
const tsIn = read(tsFile);
let ts = tsIn.text;
if (ts.includes('SCANNER_DECISION_V6')) throw new Error('analyze.ts is already patched');
ts = replaceOnce(ts,
  "import { canonicalVehicleRegistry } from '../ai-engine/canonical/canonicalVehicleRegistry';",
  "import { canonicalVehicleRegistry } from '../ai-engine/canonical/canonicalVehicleRegistry';\nimport { decisionV6, scannerDecisionMode, agreesViaCatalogue } from '../scanner-decision/decisionV6';", tsFile);
ts = replaceOnce(ts,
  "      let aiGuessConfirmed = false;\n",
  "      // Window 6 (SCANNER_DECISION_V6=off|shadow|on, default off): off leaves every byte of the response unchanged.\n" +
  "      const v6Mode = scannerDecisionMode(process.env.SCANNER_DECISION_V6);\n" +
  "      const v6Lookup = (name: string, make: string) => canonicalVehicleRegistry.lookupByTextOrAlias(name, make);\n" +
  "      let v6Scout: { make: string; model: string } | null = null;\n" +
  "      let v6ViaCatalogue = false;\n" +
  "      let aiGuessConfirmed = false;\n", tsFile);
ts = replaceOnce(ts,
  "        aiGuessConfirmed = secondOpinionAgrees(guessMake, aiGuess, scout);\n",
  "        aiGuessConfirmed = secondOpinionAgrees(guessMake, aiGuess, scout);\n" +
  "        v6Scout = scout;\n" +
  "        if (v6Mode !== 'off' && !aiGuessConfirmed) {\n" +
  "          v6ViaCatalogue = agreesViaCatalogue(v6Lookup, guessMake, aiGuess, scout);\n" +
  "          if (v6Mode === 'on' && v6ViaCatalogue) aiGuessConfirmed = true;\n" +
  "        }\n", tsFile);
ts = replaceOnce(ts,
  "      const responsePayload = formatScanResponse(finalResult, { aiGuessConfirmed });\n",
  "      let responsePayload = formatScanResponse(finalResult, { aiGuessConfirmed });\n" +
  "      if (v6Mode !== 'off') {\n" +
  "        const v6 = decisionV6(responsePayload, {\n" +
  "          rawIdentity: finalResult.canonicalResult?.raw_provider_identity, classifierReason: finalResult.canonicalResult?.reason,\n" +
  "          aiGuess, aiGuessConfirmed, secondOpinion: v6Scout, lookup: v6Lookup\n" +
  "        });\n" +
  "        console.log('[api/analyze] decision_v6', { mode: v6Mode, viaCatalogue: v6ViaCatalogue, ...v6.trace });\n" +
  "        if (v6Mode === 'on') responsePayload = v6.payload;\n" +
  "      }\n", tsFile);

// ---- api/analyze.js (esbuild bundle, same edits by hand; helper inlined from decisionV6.ts) ----
const jsFile = path.join(root, 'api/analyze.js');
const jsIn = read(jsFile);
let js = jsIn.text;
if (js.includes('SCANNER_DECISION_V6')) throw new Error('analyze.js is already patched');
const helper = read(path.join(here, 'decisionV6.inline.js')).text.trim();
js = replaceOnce(js, '\nfunction formatScanResponse(r, opts) {', `\n${helper}\nfunction formatScanResponse(r, opts) {`, jsFile);
js = replaceOnce(js,
  "      let aiGuessConfirmed = false;\n",
  "      const v6Mode = scannerDecisionMode(process.env.SCANNER_DECISION_V6);\n" +
  "      const v6Lookup = (name, make) => canonicalVehicleRegistry.lookupByTextOrAlias(name, make);\n" +
  "      let v6Scout = null;\n" +
  "      let v6ViaCatalogue = false;\n" +
  "      let aiGuessConfirmed = false;\n", jsFile);
js = replaceOnce(js,
  "        aiGuessConfirmed = secondOpinionAgrees(guessMake, aiGuess, scout);\n",
  "        aiGuessConfirmed = secondOpinionAgrees(guessMake, aiGuess, scout);\n" +
  "        v6Scout = scout;\n" +
  "        if (v6Mode !== \"off\" && !aiGuessConfirmed) {\n" +
  "          v6ViaCatalogue = agreesViaCatalogue(v6Lookup, guessMake, aiGuess, scout);\n" +
  "          if (v6Mode === \"on\" && v6ViaCatalogue) aiGuessConfirmed = true;\n" +
  "        }\n", jsFile);
js = replaceOnce(js,
  "      const responsePayload = formatScanResponse(finalResult, { aiGuessConfirmed });\n",
  "      let responsePayload = formatScanResponse(finalResult, { aiGuessConfirmed });\n" +
  "      if (v6Mode !== \"off\") {\n" +
  "        const v6 = decisionV6(responsePayload, {\n" +
  "          rawIdentity: finalResult.canonicalResult?.raw_provider_identity,\n" +
  "          classifierReason: finalResult.canonicalResult?.reason,\n" +
  "          aiGuess,\n" +
  "          aiGuessConfirmed,\n" +
  "          secondOpinion: v6Scout,\n" +
  "          lookup: v6Lookup\n" +
  "        });\n" +
  "        console.log(\"[api/analyze] decision_v6\", { mode: v6Mode, viaCatalogue: v6ViaCatalogue, ...v6.trace });\n" +
  "        if (v6Mode === \"on\") responsePayload = v6.payload;\n" +
  "      }\n", jsFile);
js = replaceOnce(js, '  formatScanResponse,\n', '  agreesViaCatalogue,\n  decisionV6,\n  formatScanResponse,\n  scannerDecisionMode,\n', jsFile);

write(tsFile, ts, tsIn.crlf);
write(jsFile, js, jsIn.crlf);
console.log(`patched ${tsFile} and ${jsFile}`);
