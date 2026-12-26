/**
 * The protected edits the Haiku scanner needs, as data. Nothing here is applied: the owner approves them first
 * (docs/ui-migration/proposals/PROTECTED_WINDOW_11.md). The tests build the app with these edits in memory, so what
 * was tested is exactly what gets applied. Each `find` must occur once in the file.
 */
export const PROTECTED_EDITS = {
  'src/api/analyze.ts': [
    {
      find: `import { monitorIntegrity } from './integrity/playIntegrityMonitor';
`,
      replace: `import { monitorIntegrity } from './integrity/playIntegrityMonitor';
import { claudeConfig } from './claude/claudeConfig';
import { tryClaude } from './claude/claudePath';
`,
    },
    {
      find: `  try {
    console.log('[BACKEND] vision_provider_request_started', {`,
      replace: `  // Haiku scanner (CLAUDE_SCAN_ENABLED, default off): at most 2 paid Haiku calls (the photo, then a new car's specs),
  // each reserved against the daily and total limits first. No answer: the pipeline below runs as before.
  const haiku = await tryClaude({
    cfg: claudeConfig(), appBuild, bytes: imageBytes, imageSha256, db: supabase, startedMs: requestStartMs, format: formatScanResponse
  });
  if (haiku.path !== 'off') console.log('[api/analyze] haiku', { path: haiku.path, reason: haiku.reason, ms: haiku.ms });
  if (haiku.response) {
    const { status, body } = haiku.response;
    if (status === 200) scanResultImageCache.set(versionedCacheKey, { responsePayload: body, timestamp: Date.now() });
    await integrityP;
    return res.status(status).json(body);
  }

  try {
    console.log('[BACKEND] vision_provider_request_started', {`,
    },
  ],
  'src/services/aiVisionService.ts': [
    {
      find: `  recognition_source?: string;
  timing?: {`,
      replace: `  recognition_source?: string;
  /** Haiku scanner: the specs are the AI's estimates for \`specs_version\`, not catalogue values. */
  specs_estimated?: boolean;
  specs_version?: string | null;
  timing?: {`,
    },
    {
      find: `      rarity: ['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(r.rarity) ? r.rarity : 'common',
      scan_id: r.scan_id,`,
      replace: `      rarity: ['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(r.rarity) ? r.rarity : 'common',
      ...(r.specs_estimated === true ? {
        engine: r.engine || 'N/A',
        horsepower: r.horsepower || 0,
        torque_nm: r.torque_nm || 0,
        kerb_weight_kg: r.kerb_weight_kg || 0,
        top_speed_kmh: r.top_speed_kmh || 0,
        zero_to_hundred_seconds: r.zero_to_hundred_seconds || 0,
        production_years: r.production_years || 'N/A',
        origin_country: r.origin_country || 'Unknown',
        body_style: r.body_style || 'Coupe',
        specs_estimated: true,
        specs_version: r.specs_version || null
      } : {}),
      scan_id: r.scan_id,`,
    },
    {
      find: `    recognition_source: typeof r.recognition_source === 'string' ? r.recognition_source : undefined
  };`,
      replace: `    recognition_source: typeof r.recognition_source === 'string' ? r.recognition_source : undefined,
    specs_estimated: r.specs_estimated === true,
    specs_version: r.specs_version || null
  };`,
    },
  ],
  'src/components/scanner/ScannerModal.tsx': [
    {
      find: `      const specResolution = resolveCanonicalVehicleSpecs({
        make,
        model,
        generation: aiResult?.generation,
        trim: aiResult?.trim,
        canonicalVehicleId: aiResult?.canonical_vehicle_id
      });
`,
      replace: `      // Haiku scanner: the server already checked the catalogue strictly. The phone's lookup is looser and could put
      // another car's specs on a car outside it.
      const haikuOutside = aiResult?.status === 'not_in_catalogue' && aiResult?.recognition_source === 'haiku';
      const specResolution = resolveCanonicalVehicleSpecs(haikuOutside ? { make } : {
        make,
        model,
        generation: aiResult?.generation,
        trim: aiResult?.trim,
        canonicalVehicleId: aiResult?.canonical_vehicle_id
      });
      const specsEstimated = aiResult?.specs_estimated === true && !specResolution.isVerified;
`,
    },
    {
      find: `      const engine = specResolution.engine || aiResult?.engine`,
      replace: `      const engine = (specsEstimated && aiResult?.engine) || specResolution.engine || aiResult?.engine`,
    },
    {
      find: `      const bodyStyle = specResolution.bodyStyle || aiResult?.body_style || 'Coupe';`,
      replace: `      const bodyStyle = (specsEstimated && aiResult?.body_style) || specResolution.bodyStyle || aiResult?.body_style || 'Coupe';`,
    },
    {
      find: `        ? 'Not in the catalogue yet · no specs'`,
      replace: `        ? (specsEstimated ? 'Not in the catalogue yet · estimated specs' : 'Not in the catalogue yet · no specs')`,
    },
    {
      find: `      const carnetOutside = isAiGuess && aiResult?.recognition_source === 'carnet' && aiResult?.rarity;`,
      replace: `      // (the Haiku scanner's outside cards too)
      const carnetOutside = isAiGuess && (aiResult?.recognition_source === 'carnet' || haikuOutside) && aiResult?.rarity;`,
    },
    {
      find: `      (newCard as any).recognitionSource = aiResult?.recognition_source || null; // window 9 (D57): CarNET credit
`,
      replace: `      (newCard as any).recognitionSource = aiResult?.recognition_source || null; // window 9 (D57): CarNET credit
      (newCard as any).specsEstimated = specsEstimated; // Haiku scanner: the card shows "Est." and the version
      (newCard as any).specsVersion = specsEstimated ? (aiResult?.specs_version || null) : null;
`,
    },
  ],
};

/** Window 12: tells the Haiku scanner which country the request comes from (proposals/PROTECTED_WINDOW_12.md). */
export const COUNTRY_EDIT = {
  file: 'src/api/analyze.ts',
  find: `startedMs: requestStartMs, format: formatScanResponse
  });`,
  replace: `startedMs: requestStartMs, format: formatScanResponse,
    country: req.headers['x-vercel-ip-country'] // Claude is not offered everywhere (claude/regions.ts)
  });`,
};

/** withEdits() plus window 12. Already applied: unchanged. */
export function withCountryEdit(file, text) {
  if (file !== COUNTRY_EDIT.file) return withEdits(file, text);
  const s = withEdits(file, text.replace(/\r\n/g, '\n').replace(COUNTRY_EDIT.replace, () => COUNTRY_EDIT.find));
  if (s.split(COUNTRY_EDIT.find).length !== 2) throw new Error(`${file}: country anchor not found once`);
  return s.replace(COUNTRY_EDIT.find, () => COUNTRY_EDIT.replace);
}

/** The file's text with its edits. Already applied: unchanged. Throws when an anchor is missing or not unique. */
export function withEdits(file, text) {
  let s = text.replace(/\r\n/g, '\n');
  for (const { find, replace } of PROTECTED_EDITS[file] ?? []) {
    if (s.includes(replace)) continue;
    if (s.split(find).length !== 2) throw new Error(`${file}: anchor found ${s.split(find).length - 1} times: ${find.trim().slice(0, 70)}`);
    s = s.replace(find, () => replace);
  }
  return s;
}
