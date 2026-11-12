#!/usr/bin/env node
// Pipe-tests scripts/ui-migration/guard-hook.mjs with synthetic Claude Code hook payloads.
// Usage: node scripts/ui-migration/test-guard-hook.mjs   (exit 1 if any expectation fails)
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
];

let fail = 0;
for (const [label, payload, expected] of cases) {
  const r = spawnSync(process.execPath, [HOOK, 'pre'], { input: JSON.stringify(payload), encoding: 'utf8' });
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
console.log(`\n${cases.length - fail}/${cases.length} guard-hook cases passed`);
process.exit(fail ? 1 : 0);
