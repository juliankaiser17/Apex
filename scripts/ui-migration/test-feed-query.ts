/**
 * Home feed query: the author join must name its foreign key (2026-12-15). Production answered every unnamed
 * `profiles ( … )` join from posts with HTTP 300 (PGRST201: posts reach profiles directly and through post_likes),
 * so the feed showed no posts. Run: tsx scripts/ui-migration/test-feed-query.ts
 */
import { readFileSync } from 'node:fs';
import { POST_AUTHOR } from '../../src/features/feed/feedPages';

let failed = 0;
const check = (name: string, ok: boolean) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
};

const src = readFileSync('src/features/feed/feedPages.ts', 'utf8');
check('author join names posts_user_id_fkey', POST_AUTHOR.startsWith('profiles!posts_user_id_fkey ('));
check('both feed queries use the named join', (src.match(/\$\{POST_AUTHOR\}/g) ?? []).length === 2);
check('no unnamed profiles join left in the feed queries', !/[,\s]profiles \(/.test(src.replace(/\/\/.*$/gm, '')));

console.log(failed ? `\n${failed} failed` : '\nall passed');
if (failed) process.exit(1);
