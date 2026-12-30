import fs from 'node:fs';
const other = fs.readFileSync(process.argv[2], 'utf8');
const STUB = new Function(`${other.slice(other.indexOf("const A = '"), other.indexOf('async function freshDb'))}; return STUB;`)();
process.stdout.write(STUB);
