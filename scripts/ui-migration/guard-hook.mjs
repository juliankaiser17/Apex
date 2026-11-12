#!/usr/bin/env node
// Claude Code hook for the Apex UI migration (Phase 0 guardrail).
//   node guard-hook.mjs pre   -> PreToolUse  (Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell)
//   node guard-hook.mjs stop  -> Stop        (runs check:protected; blocks the stop if it fails)
// Decisions are printed as hook JSON. Protected paths -> deny. Guard tooling -> ask (owner approval).
// Fail safe: any internal error, unreadable input, missing library or timeout -> ask (pre) / block (stop),
// never a silent allow.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mode = process.argv[2] || 'pre';
let stopActive = false;

function fail(e) {
  const msg = (e && e.message) || String(e);
  if (mode === 'stop') {
    process.stdout.write(JSON.stringify(stopActive
      ? { systemMessage: `guard-hook stop error: ${msg}` }
      : { decision: 'block', reason: `guard-hook stop error (${msg}); check:protected could not be confirmed.`, systemMessage: 'guard-hook stop error' }));
    process.exit(0);
  }
  out('ask', `guard-hook error (${msg}); asking instead of allowing.`);
}
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
if (mode !== 'stop') setTimeout(() => fail(new Error('no decision within 15 s')), 15000);

// loaded dynamically so a missing or broken library becomes "ask", not a crash that Claude Code ignores
const lib = await import('./protected-lib.mjs').catch(loadError => ({ loadError }));
const { BASELINE_MD, loadMatchers, readBaseline, toRepoRel } = lib;

const LIVE_SCRIPTS = [
  'check_gemini_raw', 'debug_gemini_raw', 'test_flash_latest', 'test_gemini25', 'test_gemini25_pro', 'test_gemini36',
  'test_models', 'test_gemini_preflight', 'preflight_check', 'diagnose_real003', 'run_real_world_acceptance',
  'audit_raw_vlm_adjudication', 'benchmark_vlm_adjudication_v2', 'spotcheck_tier1_registry', 'run_production_parity_eval',
  'test_live_vercel_analyze', 'test_live_physical_scans_and_smoke', 'verify_image_pipeline_hotfix', 'poll_until_live',
  'poll_vercel_deployment', 'daily_vision_canary', 'run_release_grade_validation', 'run_final_test_benchmark',
  'test_api_contract_v2', 'test_shadow_mode', 'benchmark_learned_embeddings', 'benchmark_learning_curve',
  'check_live_db', 'test_rls_policies', 'test_two_users', 'realtime_messaging_test', 'live_social_e2e_test',
  'seed_test_posts', 'comments_deep_audit', 'media_stress_test', 'realtime_reconnection_test', 'two_user_realtime_e2e',
  'e2e_playwright_audit', 'performance_metrics_profiling', 'baseline_measurement', 'verify_final_ux_pass',
  'build_api', 'build_tier1_registry', 'build_full_eval_dataset', 'generate_blind_dataset', 'build_retrieval_v2_gallery',
  'audit_registry_evidence_hardening', 'compute_combined_policy_offline', 'build-android-release', 'build-ios-debug',
  'test_acceptance_infrastructure', 'test_image_repeatability_suite', 'test_cost_blast_radius_guardrails', 'test_engine_ingest',
];

const MUTATING = /(^|[\s;&|(`$])(rm|rmdir|mv|cp|truncate|touch|chmod|chown|ln|install|dd|unlink|patch|rimraf|del|erase|move|copy|ren|robocopy|xcopy|Set-Content|Add-Content|Clear-Content|Out-File|Remove-Item|Move-Item|Copy-Item|Rename-Item|New-Item|prettier|eslint|biome|jscodeshift)(?=[\s;&|)]|$)|\bsed\s+(-[a-zA-Z]*i|--in-place)|\bperl\s+-[a-zA-Z]*i|\bgit\s+(checkout|restore|rm|mv|apply|am|cherry-pick|revert|update-index)\b|\boxlint\b[^;&|]*--fix|\b(writeFile|appendFile|writeFileSync|appendFileSync|createWriteStream|write_text|write_bytes|unlinkSync|rmSync|renameSync|copyFileSync)\b|\bcodemod\b/i;
const COPY_ONLY = /^(cp|copy|Copy-Item|robocopy|xcopy)$/i;

// Ways to skip or disable the git pre-commit hook (check:protected). Each one -> ask.
// git options before the subcommand: -C dir, -c k=v, --git-dir[=| ]path, --work-tree, --namespace, -p, --no-pager, …
const GIT_OPTS = String.raw`(?:\s+(?:-[Cc]\s+\S+|--(?:git-dir|work-tree|namespace|attr-source)(?:=|\s+)\S+|--?[\w-]+(?:=\S+)?))*`;
const GIT = String.raw`\bgit(?:\.exe)?["']?${GIT_OPTS}\s+`; // `git`, `git.exe`, "…\git.exe", then options, then the subcommand
const SKIP_HOOKS = [
  [new RegExp(String.raw`${GIT}commit\b[^;&|]*\s(--no-verify|-[a-zA-Z]*n[a-zA-Z]*)(?=\s|$)`), '`git commit --no-verify` / `-n`'],
  [/hooksPath\b/i, '`core.hooksPath` (git -c, git config, --config-env)'],
  [/\bGIT_CONFIG(_PARAMETERS|_COUNT|_KEY_\d+|_VALUE_\d+|_GLOBAL|_SYSTEM)?\b/, 'Injecting git config through GIT_CONFIG*'],
  [/\binclude(If\.\S+)?\.path\b/i, 'A git config `include.path`'],
  [new RegExp(String.raw`${GIT}config\b[^;&|]*\s(--edit|-e)(?=\s|$)`), '`git config --edit`'],
  [new RegExp(String.raw`${GIT}(commit-tree|update-ref|cherry-pick|revert|am|filter-branch|filter-repo|fast-import|replace)(?=\s|$)`),
    'Creating or rewriting commits outside `git commit` (commit-tree, update-ref, cherry-pick, revert, am, filter-*, fast-import, replace)'],
];

function out(decision, reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
  }));
  process.exit(0);
}

function shellTokens(cmd) {
  // crude tokeniser: split on whitespace and shell operators, keep quoted strings together
  const toks = [];
  const re = /"([^"]*)"|'([^']*)'|([^\s;&|<>()`]+)/g;
  let m;
  while ((m = re.exec(cmd))) toks.push(m[1] ?? m[2] ?? m[3]);
  // also every path-like substring, so paths inside quoted scripts (node -e "...") are seen
  for (const p of cmd.matchAll(/[A-Za-z0-9_.:\-\/\\]+/g)) toks.push(p[0]);
  return [...new Set(toks)];
}

function isPathish(t, cwd) {
  if (/[\/\\]/.test(t) || /^[A-Za-z]:/.test(t) || /\.[A-Za-z0-9]+$/.test(t) || t === '.') return true;
  try { return fs.existsSync(path.resolve(cwd, t)); } catch { return false; } // bare words like `src`, `eval`
}

function classifyPath(rel, matchers) {
  if (rel == null || rel === '') return null;
  if (matchers.isProtected(rel)) return 'protected';
  if (matchers.isGuard(rel)) return 'guard';
  if (rel === BASELINE_MD) return 'guard'; // holds BASE_COMMIT / GUARD_COMMIT: owner approval (ask)
  if (rel === '.git' || rel === '.git/config' || rel.startsWith('.git/hooks')) return 'guard'; // pre-commit hook / hooksPath
  // a directory that contains protected files (e.g. `rm -rf src/ai-engine` or `src`)
  if (rel === '.' || matchers.protectedGlobs.some(g => g.startsWith(rel.replace(/\/+$/, '') + '/'))) return 'protected-dir';
  return null;
}

function preToolUse(input) {
  const matchers = loadMatchers(REPO);
  const tool = input.tool_name;
  const ti = input.tool_input || {};
  const cwd = input.cwd || REPO;

  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
    const rel = toRepoRel(REPO, ti.file_path || ti.notebook_path, cwd);
    const c = classifyPath(rel, matchers);
    if (c === 'protected' || c === 'protected-dir')
      out('deny', `BLOCKED: ${rel} is a protected Scanner AI path (docs/ui-migration/PROTECTED_FILES.md). Do not edit it; record the blocker in OPEN_QUESTIONS.md or use an adapter in a new file.`);
    if (c === 'guard')
      out('ask', `${rel} is guard tooling for the Scanner AI protection. Changes need explicit owner approval.`);
    process.exit(0);
  }

  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(ti.command || '');
    // anything that skips or disables the pre-commit check:protected: ask, but only after every deny check below has run
    const skipHooks = SKIP_HOOKS.find(([re]) => re.test(cmd));
    const done = () => (skipHooks ? out('ask', `${skipHooks[1]} skips or can disable the pre-commit check:protected; needs owner approval every time.`) : process.exit(0));
    // deny patterns accept git options before the subcommand (git -C . push, git -c x=y push, git --git-dir .git push)
    if (new RegExp(String.raw`${GIT}add\s+(?:[^;&|]*\s)?(-A|--all|-u|--update|\.|:\/|\*)(?=\s|$)`).test(cmd))
      out('deny', 'BLOCKED: never `git add -A` / `git add .` / `git add -u`. Stage explicit paths.');
    if (new RegExp(String.raw`${GIT}(push|merge|clean|stash|rebase)\b`).test(cmd) || new RegExp(String.raw`${GIT}reset\b[^;&|]*\s--hard\b`).test(cmd))
      out('deny', 'BLOCKED: push/merge/clean/stash/rebase/reset --hard are not allowed in the UI migration (CLAUDE.md rules 3-4).');
    if (new RegExp(String.raw`${GIT}commit\b[^;&|]*\s(--all|-[a-zA-Z]*a[a-zA-Z]*)(?=\s|$)`).test(cmd))
      out('deny', 'BLOCKED: `git commit -a` stages everything. Stage explicit paths, then commit.');
    if (/\bgh\s+(pr\s+(create|merge)|release)\b/.test(cmd))
      out('deny', 'BLOCKED: no pull requests, merges or releases. Stop and report to the owner.');
    if (/\bcap\s+(sync|copy|run|update)\b/.test(cmd))
      out('deny', 'BLOCKED: `cap sync/copy/run/update` rewrites protected native assets.');
    if (/\bnpm\s+run\s+build:(api|ios)\b/.test(cmd))
      out('deny', 'BLOCKED: build:api rewrites protected api/*.js bundles; build:ios touches native files.');
    for (const s of LIVE_SCRIPTS) {
      if (new RegExp(`(^|[\\s/\\\\'"])${s.replace(/[-]/g, '\\-')}\\.(ts|mjs|js|cjs)\\b`).test(cmd))
        out('deny', `BLOCKED: scripts/${s} is a live-network, paid, held-out-split or protected-file-writing script (PROTECTED_FILES.md "Never run").`);
    }

    // redirect / tee targets
    const targets = [];
    for (const m of cmd.matchAll(/(?:^|[^0-9&>])>{1,2}\s*("[^"]+"|'[^']+'|[^\s;&|<>]+)/g)) targets.push(m[1]);
    for (const m of cmd.matchAll(/\btee\s+(?:-a\s+)?("[^"]+"|'[^']+'|[^\s;&|<>]+)/g)) targets.push(m[1]);
    for (const t of targets) {
      const rel = toRepoRel(REPO, t, cwd);
      const c = classifyPath(rel, matchers);
      if (c === 'protected' || c === 'protected-dir') out('deny', `BLOCKED: command writes to protected path ${rel}.`);
      if (c === 'guard') out('ask', `Command writes to guard tooling ${rel}; needs owner approval.`);
    }

    const mut = cmd.match(MUTATING);
    if (mut) {
      const toks = shellTokens(cmd).filter(t => !t.startsWith('-'));
      const hits = [];
      toks.forEach((t, i) => {
        if (!isPathish(t, cwd)) return;
        const rel = toRepoRel(REPO, t, cwd);
        const c = classifyPath(rel, matchers);
        if (c) hits.push({ rel, c, i });
      });
      if (hits.length) {
        let { base } = { base: '' };
        try { base = readBaseline(REPO).base; } catch { /* no baseline yet */ }
        const verb = (mut[2] || mut[0]).trim();
        // sanctioned revert of a protected file to the base commit
        if (/\bgit\s+(checkout|restore)\b/.test(cmd) && base && cmd.includes(base.slice(0, 7)))
          done();
        // copying FROM a protected file is a read; only block when the destination (last path token) is protected
        if (COPY_ONLY.test(verb)) {
          const pathToks = (cmd.match(/"[^"]*"|'[^']*'|[^\s;&|<>()`]+/g) || [])
            .map(t => t.replace(/^['"]|['"]$/g, ''))
            .filter(t => !t.startsWith('-') && isPathish(t, cwd));
          const destRel = toRepoRel(REPO, pathToks[pathToks.length - 1], cwd);
          const dc = classifyPath(destRel, matchers);
          if (dc === 'protected' || dc === 'protected-dir') out('deny', `BLOCKED: copy destination ${destRel} is protected.`);
          if (dc === 'guard') out('ask', `Copy destination ${destRel} is guard tooling; needs owner approval.`);
          done();
        }
        const prot = hits.find(h => h.c !== 'guard');
        if (prot) out('deny', `BLOCKED: \`${verb}\` would modify, move or delete protected path ${prot.rel}.`);
        out('ask', `Command may modify guard tooling ${hits[0].rel}; needs owner approval.`);
      }
    }
    done();
  }
  process.exit(0);
}

function stop(input) {
  const r = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'check-protected-diff.mjs')], { cwd: REPO, encoding: 'utf8', timeout: 100000 });
  if (r.status === 0) process.exit(0);
  const report = `${r.stdout || ''}${r.stderr || ''}${r.error ? `\n(checker did not finish: ${r.error.message})` : ''}`.trim();
  if (input.stop_hook_active) {
    process.stdout.write(JSON.stringify({ systemMessage: `check:protected is still FAILING:\n${report}` }));
    process.exit(0);
  }
  process.stdout.write(JSON.stringify({
    decision: 'block',
    reason: `npm run check:protected failed. Revert the protected changes before finishing:\n${report}`,
    systemMessage: 'check:protected FAILED (see transcript).',
  }));
  process.exit(0);
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => (raw += d));
process.stdin.on('end', () => {
  try {
    if (mode === 'stop') {
      let input = {};
      try { input = raw.trim() ? JSON.parse(raw) : {}; } catch { /* stop() runs the checker either way */ }
      stopActive = !!input.stop_hook_active;
      stop(input);
    } else {
      if (lib.loadError) throw new Error(`cannot load protected-lib.mjs: ${lib.loadError.message}`);
      let input;
      try { input = JSON.parse(raw); } catch { throw new Error('hook input is not valid JSON'); }
      if (!input || typeof input.tool_name !== 'string') throw new Error('hook input has no tool_name');
      preToolUse(input);
    }
  } catch (e) {
    fail(e);
  }
});
