#!/usr/bin/env node
// Pipe-tests scripts/ui-migration/guard-hook.mjs with synthetic Claude Code hook payloads.
// Usage: node scripts/ui-migration/test-guard-hook.mjs   (exit 1 if any expectation fails)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCRIPT_REPO_ROOT as REPO } from './protected-lib.mjs';

const HOOK = path.join(REPO, 'scripts', 'ui-migration', 'guard-hook.mjs');
const abs = p => path.join(REPO, p);
const cases = [
  // [label, payload, expected decision: deny | ask | allow]
  ['Edit protected engine.ts', { tool_name: 'Edit', tool_input: { file_path: abs('src/ai-engine/engine.ts') } }, 'deny'],
  ['Write protected store', { tool_name: 'Write', tool_input: { file_path: abs('src/store/useApexStore.ts') } }, 'deny'],
  ['Write new file inside ai-engine', { tool_name: 'Write', tool_input: { file_path: abs('src/ai-engine/new.ts') } }, 'deny'],
  ['Edit ScannerModal', { tool_name: 'Edit', tool_input: { file_path: abs('src/components/scanner/ScannerModal.tsx') } }, 'deny'],
  ['Edit eval file', { tool_name: 'Edit', tool_input: { file_path: abs('eval/run.ts') } }, 'deny'],
  ['Edit vite.config.ts', { tool_name: 'Edit', tool_input: { file_path: abs('vite.config.ts') } }, 'deny'],
  ['Edit .env.local', { tool_name: 'Write', tool_input: { file_path: abs('.env.local') } }, 'deny'],
  ['Edit guard tooling', { tool_name: 'Edit', tool_input: { file_path: abs('scripts/check-protected-diff.mjs') } }, 'ask'],
  ['Edit PROTECTED_FILES.md', { tool_name: 'Edit', tool_input: { file_path: abs('docs/ui-migration/PROTECTED_FILES.md') } }, 'ask'],
  ['Edit allowed UI file', { tool_name: 'Edit', tool_input: { file_path: abs('src/components/home/HomeScreen.tsx') } }, 'allow'],
  ['Write new feature file', { tool_name: 'Write', tool_input: { file_path: abs('src/features/card/wear.ts') } }, 'allow'],
  ['Write PROGRESS.md', { tool_name: 'Write', tool_input: { file_path: abs('docs/ui-migration/PROGRESS.md') } }, 'allow'],
  ['Edit file outside repo', { tool_name: 'Write', tool_input: { file_path: 'C:/Users/DELL/AppData/Local/Temp/x.txt' } }, 'allow'],
  ['Bash: echo >> protected', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'echo "// x" >> src/ai-engine/engine.ts' } }, 'deny'],
  ['Bash: sed -i protected', { tool_name: 'Bash', cwd: REPO, tool_input: { command: "sed -i 's/a/b/' src/hooks/useScannerStateMachine.ts" } }, 'deny'],
  ['Bash: rm -rf src/ai-engine', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'rm -rf src/ai-engine' } }, 'deny'],
  ['Bash: rm -rf src', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'rm -rf src' } }, 'deny'],
  ['Bash: mv eval file', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'mv eval/run.ts eval/run2.ts' } }, 'deny'],
  ['Bash: absolute git-bash path', { tool_name: 'Bash', cwd: 'C:/', tool_input: { command: 'rm /c/Dev/apex-new/src/data/vehicleDatabase.ts' } }, 'deny'],
  ['Bash: cp onto protected', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'cp /tmp/x.ts src/ai-engine/engine.ts' } }, 'deny'],
  ['Bash: cp from protected (read)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'cp src/ai-engine/types.ts /tmp/types.ts' } }, 'allow'],
  ['Bash: git checkout -- protected', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git checkout -- src/store/useApexStore.ts' } }, 'deny'],
  ['Bash: sanctioned revert to base', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git checkout 91ba2d0 -- src/store/useApexStore.ts' } }, 'allow'],
  ['Bash: prettier --write protected', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'npx prettier --write src/ai-engine/types.ts' } }, 'deny'],
  ['Bash: node writeFileSync protected', { tool_name: 'Bash', cwd: REPO, tool_input: { command: `node -e "require('fs').writeFileSync('src/types/apex.ts','x')"` } }, 'deny'],
  ['PowerShell: Set-Content protected', { tool_name: 'PowerShell', cwd: REPO, tool_input: { command: 'Set-Content -Path src\\api\\analyze.ts -Value x' } }, 'deny'],
  ['PowerShell: Remove-Item eval', { tool_name: 'PowerShell', cwd: REPO, tool_input: { command: 'Remove-Item -Recurse -Force eval' } }, 'deny'],
  ['Bash: git add -A', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git add -A' } }, 'deny'],
  ['Bash: git add .', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git add .' } }, 'deny'],
  ['Bash: git push', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git push origin ui/replace-v1' } }, 'deny'],
  ['Bash: git commit -am', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git commit -am "x"' } }, 'deny'],
  ['Bash: git stash', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git stash' } }, 'deny'],
  ['Bash: gh pr create', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'gh pr create --fill' } }, 'deny'],
  ['Bash: live gemini script', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'npx tsx scripts/test_gemini25.ts' } }, 'deny'],
  ['Bash: held-out benchmark', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'node scripts/run_final_test_benchmark.mjs' } }, 'deny'],
  ['Bash: build_api', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'node scripts/build_api.mjs' } }, 'deny'],
  ['Bash: cap sync', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'npx cap sync android' } }, 'deny'],
  ['Bash: git add explicit paths', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git add docs/ui-migration/PROGRESS.md scripts/ui-migration/guard-hook.mjs' } }, 'allow'],
  ['Bash: git commit -m', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git commit -m "docs: phase 0"' } }, 'allow'],
  ['Bash: offline scanner test', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'npx tsx scripts/test_web_crypto.ts' } }, 'allow'],
  ['Bash: cat protected (read)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'cat src/ai-engine/types.ts | head' } }, 'allow'],
  ['Bash: grep protected (read)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'grep -rn record_car_scan src/store/useApexStore.ts' } }, 'allow'],
  ['Bash: npm run build', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'npm run build' } }, 'allow'],
  ['Bash: write guard via redirect', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'echo x > docs/ui-migration/PROTECTED_CHECKSUMS.txt' } }, 'ask'],
  ['Read tool (not matched)', { tool_name: 'Read', tool_input: { file_path: abs('src/ai-engine/engine.ts') } }, 'allow'],
  // commit X (2026-11-12): BASELINE.md holds GUARD_COMMIT; --no-verify skips the pre-commit check
  ['Edit BASELINE.md', { tool_name: 'Edit', tool_input: { file_path: abs('docs/ui-migration/BASELINE.md') } }, 'ask'],
  ['Write BASELINE.md', { tool_name: 'Write', tool_input: { file_path: abs('docs/ui-migration/BASELINE.md') } }, 'ask'],
  ['Bash: redirect into BASELINE.md', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'echo x >> docs/ui-migration/BASELINE.md' } }, 'ask'],
  ['Bash: git commit --no-verify', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git commit --no-verify -m x' } }, 'ask'],
  ['Bash: git commit -n', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git commit -n -m x' } }, 'ask'],
  ['Bash: git commit -n then push (deny wins)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git commit -n -m x && git push' } }, 'deny'],
  // gap 1 (2026-11-12): fail safe. A string payload is sent raw; a `hook` option runs another copy of the hook.
  ['Fail-safe: input is not JSON', '{"tool_name":"Bash","cwd":"C:\\Dev"}', 'ask'],
  ['Fail-safe: empty input', '', 'ask'],
  ['Fail-safe: no tool_name', { tool_input: { command: 'rm -rf src/ai-engine' } }, 'ask'],
  ['Fail-safe: protected-lib.mjs missing', { tool_name: 'Edit', tool_input: { file_path: abs('src/components/home/HomeScreen.tsx') } }, 'ask', { hook: 'no-lib' }],
  // gap 3 (2026-11-12): skipping or disabling the pre-commit hook
  ['Bash: git -c core.hooksPath commit', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git -c core.hooksPath=/dev/null commit -m x' } }, 'ask'],
  ['Bash: git config core.hooksPath', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git config core.hooksPath /tmp/none' } }, 'ask'],
  ['Bash: git config --local hookspath', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git config --local core.hookspath x' } }, 'ask'],
  ['Bash: --config-env hooksPath', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git --config-env=core.hooksPath=H commit -m x' } }, 'ask'],
  ['Bash: GIT_CONFIG_PARAMETERS', { tool_name: 'Bash', cwd: REPO, tool_input: { command: `GIT_CONFIG_PARAMETERS="'core.x=y'" git commit -m x` } }, 'ask'],
  ['Bash: GIT_CONFIG_COUNT/KEY/VALUE', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=a.b GIT_CONFIG_VALUE_0=c git commit -m x' } }, 'ask'],
  ['Bash: GIT_CONFIG_GLOBAL file', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'GIT_CONFIG_GLOBAL=/tmp/g git commit -m x' } }, 'ask'],
  ['Bash: git config include.path', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git config include.path /tmp/inc' } }, 'ask'],
  ['Bash: git config --edit', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git config --edit' } }, 'ask'],
  ['Bash: git commit-tree', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git commit-tree HEAD^{tree} -p HEAD -m x' } }, 'ask'],
  ['Bash: git update-ref', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git update-ref refs/heads/ui/replace-v1 abc123' } }, 'ask'],
  ['Bash: git cherry-pick', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git cherry-pick abc123' } }, 'ask'],
  ['Bash: git -C . revert', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git -C . revert HEAD' } }, 'ask'],
  ['Bash: git am', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git am fix.patch' } }, 'ask'],
  ['Bash: git filter-branch', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git filter-branch --tree-filter true HEAD' } }, 'ask'],
  ['Bash: rm pre-commit hook', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'rm .git/hooks/pre-commit' } }, 'ask'],
  ['Bash: chmod -x pre-commit hook', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'chmod -x .git/hooks/pre-commit' } }, 'ask'],
  ['Bash: redirect into pre-commit hook', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'echo exit 0 > .git/hooks/pre-commit' } }, 'ask'],
  ['Bash: rm -rf .git', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'rm -rf .git' } }, 'ask'],
  ['Write pre-commit hook', { tool_name: 'Write', tool_input: { file_path: abs('.git/hooks/pre-commit') } }, 'ask'],
  ['Edit .git/config', { tool_name: 'Edit', tool_input: { file_path: abs('.git/config') } }, 'ask'],
  ['Bash: hooksPath then push (deny wins)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git -c core.hooksPath=x commit -m x && git push' } }, 'deny'],
  ['Bash: git log (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git log --oneline -5' } }, 'allow'],
  ['Bash: git config user.name (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git config --get user.name' } }, 'allow'],
  ['Bash: cat pre-commit hook (read)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'cat .git/hooks/pre-commit' } }, 'allow'],
  ['Bash: git commit -F file (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git commit -F /tmp/msg.txt' } }, 'allow'],
  // push bypass (2026-11-12): deny patterns accept git options before the subcommand
  ...[
    'git -C . push origin ui/replace-v1',
    'git -c x=y push',
    'git --git-dir .git push',
    'git --git-dir=.git push',
    'git --work-tree . push',
    'git --no-pager push',
    'git -p push',
    'git.exe -C . push',
    '"C:\\Program Files\\Git\\cmd\\git.exe" push',
    'git -C . merge main',
    'git -c x=y clean -fd',
    'git -C . stash',
    'git -C . rebase main',
    'git -C . reset --hard HEAD',
    'git reset -q --hard HEAD',
    'git -C . add -A',
    'git -c x=y add -u',
    'git --git-dir=.git add .',
    'git -C . add --all',
    'git -c x=y commit -am x',
  ].map(command => [`Bash: ${command}`, { tool_name: 'Bash', cwd: REPO, tool_input: { command } }, 'deny']),
  ['Bash: git -C . commit --no-verify', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git -C . commit --no-verify -m x' } }, 'ask'],
  ['Bash: git -C . log (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git -C . log --oneline -5' } }, 'allow'],
  ['Bash: git -C . status (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git -C . status --short' } }, 'allow'],
  ['Bash: git -C . add explicit path (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git -C . add src/features/garage/x.ts' } }, 'allow'],
  ['Bash: git reset HEAD path (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git reset HEAD src/features/garage/x.ts' } }, 'allow'],
  ['Bash: git log --grep push (allowed)', { tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git log --grep=push --oneline' } }, 'allow'],
];

// a copy of the hook in a temp folder without protected-lib.mjs (for the "missing library" case)
const NO_LIB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-guard-nolib-'));
const NO_LIB_HOOK = path.join(NO_LIB_DIR, 'scripts', 'ui-migration', 'guard-hook.mjs');
fs.mkdirSync(path.dirname(NO_LIB_HOOK), { recursive: true });
fs.copyFileSync(HOOK, NO_LIB_HOOK);

let fail = 0;
for (const [label, payload, expected, opts = {}] of cases) {
  const hook = opts.hook === 'no-lib' ? NO_LIB_HOOK : HOOK;
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const r = spawnSync(process.execPath, [hook, 'pre'], { input, encoding: 'utf8' });
  let decision = 'allow', reason = '';
  if (r.stdout.trim()) {
    const j = JSON.parse(r.stdout);
    decision = j.hookSpecificOutput?.permissionDecision || 'allow';
    reason = j.hookSpecificOutput?.permissionDecisionReason || '';
  }
  const ok = decision === expected && r.status === 0;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(36)} expected=${expected.padEnd(5)} got=${decision.padEnd(5)} ${reason.slice(0, 90)}`);
}
fs.rmSync(NO_LIB_DIR, { recursive: true, force: true });
console.log(`\n${cases.length - fail}/${cases.length} guard-hook cases passed`);

// gap 2 (2026-11-12): check:protected flags untracked files under protected and guard globs.
// Runs the working-tree checker (--repo) against a throwaway local clone of HEAD; the clone is deleted afterwards.
const CHECKER = path.join(REPO, 'scripts', 'check-protected-diff.mjs');
const CLONE = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-guard-clone-'));
const checkerCases = [
  // [label, file to create in the clone (or null), expected exit, text the report must contain]
  ['check: clean clone', null, 0, 'OK: no protected path changed'],
  // OQ-17 (owner-approved 2026-11-19): since 4027da9 every guard glob is an existing file, so a new untracked file
  // cannot sit under one; a changed guard file must still fail. A tracked file is restored after its case.
  ['check: changed guard file', 'docs/ui-migration/db/record_car_scan.sql', 1, '[guard-tooling] M\tdocs/ui-migration/db/record_car_scan.sql'],
  ['check: untracked file under db/ (not guarded)', 'docs/ui-migration/db/new.sql', 0, 'OK: no protected path changed'],
  ['check: untracked file under a protected glob', 'src/ai-engine/new.ts', 1, '[untracked] ??\tsrc/ai-engine/new.ts'],
  ['check: untracked file elsewhere', 'src/features/garage/new.ts', 0, 'OK: no protected path changed'],
];
let cfail = 0;
try {
  const cl = spawnSync('git', ['clone', '--quiet', '--no-hardlinks', REPO, CLONE], { encoding: 'utf8' });
  if (cl.status !== 0) throw new Error(`git clone failed: ${cl.stderr}`);
  for (const [label, file, expectedExit, mustContain] of checkerCases) {
    const abs = file && path.join(CLONE, file);
    const before = abs && fs.existsSync(abs) ? fs.readFileSync(abs) : null;
    if (abs) { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, 'x\n'); }
    const r = spawnSync(process.execPath, [CHECKER, '--repo', CLONE], { encoding: 'utf8' });
    if (abs) { if (before) fs.writeFileSync(abs, before); else fs.rmSync(abs); }
    const report = `${r.stdout}${r.stderr}`;
    const ok = r.status === expectedExit && report.includes(mustContain);
    if (!ok) { cfail++; console.log(report); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} expected exit=${expectedExit} got=${r.status}`);
  }
} finally {
  fs.rmSync(CLONE, { recursive: true, force: true });
}
console.log(`${checkerCases.length - cfail}/${checkerCases.length} check:protected cases passed`);
process.exit(fail || cfail ? 1 : 0);
