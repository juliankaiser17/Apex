// D49 helper: old dark Tailwind classes -> theme variables (light by default). Usage: node class-convert.cjs <file>...
const fs = require('fs');
const RULES = [
  [/\s?backdrop-blur(-\w+)?/g, ''],
  [/\s?shadow-\[[^\]]*\]/g, ''],
  [/\s?shadow(-(sm|md|lg|xl|2xl|inner|none))?(?=[\s"'`])/g, ''],
  [/bg-gradient-to-\w+ from-\[#E8B84B\] to-\[#C9972F\] text-black/g, 'bg-[var(--apex-primary)] text-[var(--apex-on-primary)]'],
  [/bg-gradient-to-\w+(\s+(from|via|to)-[^\s"'`]+)+/g, 'bg-[var(--apex-surface)]'],
  [/\btext-white\/\d+\b/g, 'text-[var(--apex-muted)]'],
  [/\btext-white\b/g, 'text-[var(--apex-text)]'],
  [/\bhover:text-white\b/g, 'hover:text-[var(--apex-text)]'],
  [/\bhover:bg-white\/\d+\b/g, 'hover:bg-[var(--apex-surface)]'],
  [/\bbg-white\/(\[[^\]]+\]|\d+)/g, 'bg-[var(--apex-surface)]'],
  [/\bborder-white\/(\[[^\]]+\]|\d+)/g, 'border-[var(--apex-line)]'],
  [/\bbg-black\/\d+\b/g, 'bg-[var(--apex-bg)]'],
  [/\bbg-black\b/g, 'bg-[var(--apex-bg)]'],
  [/\bbg-\[#(0[0-9A-Fa-f]{5}|1[0-9A-Fa-f]{5}|2[0-9A-Fa-f]{5})\]/g, 'bg-[var(--apex-surface)]'],
  [/\btext-amber-(300|400)(\/\d+)?\b/g, 'text-[#8a5a00]'],
  [/\bbg-amber-500\/\d+\b/g, 'bg-[#fff1c2]'],
  [/\bborder-amber-\d+\/\d+\b/g, 'border-[#e0b84d]'],
  [/\btext-emerald-400\b/g, 'text-[#2e7d4f]'],
  [/\bfont-sans\b/g, 'font-apex-ui'],
];
for (const p of process.argv.slice(2)) {
  let s = fs.readFileSync(p, 'utf8');
  let n = 0;
  for (const [re, to] of RULES) s = s.replace(re, m => { n++; return to; });
  fs.writeFileSync(p, s);
  console.log(p, n, 'class changes');
}
