// The owner's launch discount report (docs/ui-migration/queries/launch_discount_check.sql) on made-up rows. Offline (PGlite).
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
  create table public.waitlist (redeemed_by uuid unique, discount_pct int);
  create table public.subscription_events (event_type text, product_id text, period_type text, is_sandbox boolean, user_id uuid,
    original_transaction_id text, event_timestamp timestamptz, price numeric, price_in_purchased_currency numeric, currency text, raw jsonb);`);
const uid = n => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const card = (n, pct) => db.query('insert into public.waitlist values ($1,$2)', [uid(n), pct]);
let day = 1;
const ev = (n, o = {}) => db.query('insert into public.subscription_events values ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10)', [
  o.type ?? 'INITIAL_PURCHASE', o.product ?? 'apex_pro_annual:annual', o.period ?? 'TRIAL', o.sandbox ?? false, n === null ? null : uid(n), o.tx ?? `tx-${n}`,
  `2027-01-${String(day++).padStart(2, '0')}`, o.price ?? 0, o.cur ?? 'USD', JSON.stringify(o.raw ?? {})]);
const paid = (price, o = {}) => ({ type: 'RENEWAL', period: 'INTRO', price, ...o });
await card(1, 40); await ev(1); await ev(1, paid(35.99));                                   // right card
await card(2, 15); await ev(2); await ev(2, paid(35.99));                                   // 15% card, 40% price
await ev(3); await ev(3, paid(35.99));                                                      // no card, 40% price
await ev(4); await ev(4, paid(59.99));                                                      // no card, full price
await card(5, 40); await ev(5);                                                             // still in the trial
await card(6, 25); await ev(6); await ev(6, paid(2999, { cur: 'INR' }));                    // no details, other currency
await card(7, 15); await ev(7, { raw: { discount_identifier: 'launch-40' } });              // named offer, before paying
await card(8, 40); await ev(8); await ev(8, paid(59.99));                                   // card holder paid full
await ev(9, { sandbox: true, raw: { discount_identifier: 'launch-40' } });                  // a test purchase
await ev(10, { tx: 'a' }); await ev(10, { tx: 'b' }); await ev(10, paid(59.99, { tx: 'b' })); // two trials
await ev(11, { product: 'apex_pro_monthly:monthly', price: 8.99 });                         // monthly
await card(12, 25); await ev(12); await ev(12, paid(2999, { cur: 'INR', raw: { discount_percentage: 25 } }));
const sql = fs.readFileSync('docs/ui-migration/queries/launch_discount_check.sql', 'utf8');
const rows = (await db.query(sql)).rows;
const got = n => rows.filter(r => r.user_id === uid(n)).map(r => r.result);
let bad = 0;
const check = (name, ok, d) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` ${JSON.stringify(d)}`}`); };
for (const [n, want] of [[1, 'ok'], [2, 'BIGGER DISCOUNT THAN THE CARD'], [3, 'BIGGER DISCOUNT THAN THE CARD'], [4, 'ok'], [5, 'wait: still in the free trial'], [6, 'check by hand: no discount details'], [7, 'BIGGER DISCOUNT THAN THE CARD'], [8, 'card holder paid too much'], [12, 'ok']])
  check(`case ${n}: ${want}`, got(n).join() === want, got(n));
check('two free trials are listed', got(10).includes('more than one free trial'), got(10));
check('test purchases and monthly are left out', !got(9).length && !got(11).length);
check('the problems come first', rows.slice(0, 3).every(r => r.result.startsWith('BIGGER')), rows.map(r => r.result));
check('read-only', !/\b(insert|update|delete|drop|alter|create)\b/i.test(sql.replace(/--.*$/gm, '')));
console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
