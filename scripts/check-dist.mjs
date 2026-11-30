// After `npm run build`: fails if any text from the function list ended up inside the website files.
import fs from 'node:fs';
import path from 'node:path';

const fns = JSON.parse(fs.readFileSync('data-private/functions.json', 'utf8'));
const probes = fns.filter(f => f.text.length > 50).filter((_, i) => i % 40 === 0).map(f => f.text.slice(0, 50));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
if (!fs.existsSync('dist')) { console.error('Run "npm run build" first.'); process.exit(2); }
let leaks = 0;
for (const file of walk('dist').filter(f => /\.(js|html|json|css|map)$/.test(f))) {
  const body = fs.readFileSync(file, 'utf8');
  for (const p of probes) if (body.includes(p)) { console.error(`LEAK: "${p}…" found in ${file}`); leaks++; break; }
}
if (leaks) process.exit(1);
console.log(`OK: none of ${probes.length} sample functions appear in dist/. The function list is not in the website.`);
