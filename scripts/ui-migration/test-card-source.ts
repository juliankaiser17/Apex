/**
 * Window 10 (D64): the card's recognition source restored after a restart (src/features/cards/cardSource.ts), offline.
 * Run: tsx scripts/ui-migration/test-card-source.ts (part of npm run test:carnet)
 */
import { readFileSync } from 'node:fs';
import { applySources, cardsToCheck, type SourceRow } from '../../src/features/cards/cardSource';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};

const card = (id: string, o: Record<string, unknown> = {}) => ({ id, make: 'Lamborghini', model: 'Countach', serverRecorded: true, ...o }) as never;
const rows: SourceRow[] = [
  { id: 'a', recognition_source: 'carnet', in_catalogue: false },
  { id: 'b', recognition_source: 'ai_guess', in_catalogue: false },
  { id: 'c', recognition_source: 'carnet', in_catalogue: true },
];
const garage = [card('a'), card('b'), card('c'), card('d'), card('e', { identificationStatus: 'identified' })];
const next = applySources(garage, rows) as Array<Record<string, unknown>> | null;
const by = (id: string) => next?.find(c => c.id === id) ?? {};

check('CarNET outside card → not_in_catalogue + carnet (card back "CarNET · Not a catalogue card")', by('a').identificationStatus === 'not_in_catalogue' && by('a').recognitionSource === 'carnet', by('a'));
check('AI guess outside card → not_in_catalogue, no CarNET', by('b').identificationStatus === 'not_in_catalogue' && by('b').recognitionSource === null, by('b'));
check('a catalogue card (even by CarNET) is left alone', by('c').identificationStatus === undefined && by('c').recognitionSource === undefined, by('c'));
check('a card with no row is left alone', by('d').identificationStatus === undefined);
check('a card that already has a status keeps it', by('e').identificationStatus === 'identified');
check('nothing to change → null (no store write)', applySources([card('e', { identificationStatus: 'identified' })], rows) === null);
check('a just-scanned CarNET card is not overwritten', applySources([card('a', { identificationStatus: 'not_in_catalogue', recognitionSource: 'carnet' })], [{ id: 'a', recognition_source: 'ai_guess', in_catalogue: false }]) === null);
check('null / unknown rows are ignored', applySources([card('a')], [{ id: 'a', recognition_source: null, in_catalogue: null }]) === null);

const checked = new Set(['b']);
check('only server cards without a status, not yet looked at', JSON.stringify(cardsToCheck([card('a'), card('b'), card('f', { serverRecorded: false }), card('e', { identificationStatus: 'identified' })], checked)) === '["a"]');

const src = readFileSync(new URL('../../src/features/cards/cardSource.ts', import.meta.url), 'utf8');
check('reads only its own outside cards, two columns, with the session', /\.select\('id, recognition_source, in_catalogue'\)[\s\S]*\.eq\('user_id', uid\)[\s\S]*\.eq\('in_catalogue', false\)/.test(src) && /authStatus !== 'AUTHENTICATED'/.test(src));
check('never writes the columns (no update / upsert / insert)', !/\.(update|upsert|insert)\(/.test(src));
check('started from App.tsx', /startCardSourceSync\(\);/.test(readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8')));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
