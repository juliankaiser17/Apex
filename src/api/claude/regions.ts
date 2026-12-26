/**
 * Where Claude may be used: Anthropic's Supported Regions Policy (effective 2026-11-12, read 2026-12-25),
 * https://www.anthropic.com/legal/supported-regions. Not on it: Hong Kong, Macao, mainland China, Russia, Iran, ...
 * Anyone else, or anyone whose country is unknown, gets today's scanner. Check the page again when Anthropic changes it.
 *
 * Left out on purpose: Ukraine (UA), because some of its regions are excluded and we only look at the country.
 * Territories of a listed country are supported too; only the ones likely to have players are here (last line).
 */
const SUPPORTED = new Set((
  'AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CO KM CG CD CR CI HR ' +
  'CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IQ IE IL IT JM JP ' +
  'JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ NA NR NP NL NZ NI NE NG ' +
  'MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SO SB ZA KR SS ES LK SD SR SE ' +
  'CH TW TJ TZ TH TL TG TO TT TN TR TM TV UG AE GB US UY UZ VU VA VN ZM ZW ' +
  'PR GG JE IM GI'
).split(' '));

/** `country` is Vercel's x-vercel-ip-country header (two letters, from the IP address). It is not stored or logged. */
export function claudeAllowedIn(country: unknown): boolean {
  return typeof country === 'string' && SUPPORTED.has(country.trim().toUpperCase());
}
