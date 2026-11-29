// D49 helper: COLORS.* (old dark constants) -> THEME.* (CSS variables that follow the theme). Usage: node theme-convert.cjs <file>...
const fs = require('fs');
const MAP = { background: 'bg', surface: 'surface', cardInner: 'card', border: 'line', borderStrong: 'line', text: 'text', textMuted: 'muted', tabInactive: 'muted', accentGold: 'text', goldLabel: 'muted' };
for (const p of process.argv.slice(2)) {
  let s = fs.readFileSync(p, 'utf8');
  const before = (s.match(/COLORS\.\w+/g) || []).length;
  s = s.replace(/COLORS\.(\w+)/g, (m, k) => (MAP[k] ? `THEME.${MAP[k]}` : m));
  // import: COLORS -> THEME (keep other names on the same import)
  s = s.replace(/import \{([^}]*)\bCOLORS\b([^}]*)\} from '([^']*designTokens)';/, (m, a, b, f) => {
    const names = (a + 'THEME' + b).split(',').map(x => x.trim()).filter(Boolean);
    const uniq = [...new Set(names)];
    return `import { ${uniq.join(', ')} } from '${f}';`;
  });
  if (/COLORS\./.test(s)) s = s.replace(/import \{([^}]*)\bTHEME\b([^}]*)\} from '([^']*designTokens)';/, (m, a, b, f) => `import {${a}THEME, COLORS${b}} from '${f}';`);
  fs.writeFileSync(p, s);
  console.log(p, before, '->', (s.match(/COLORS\.\w+/g) || []).length, 'left');
}
