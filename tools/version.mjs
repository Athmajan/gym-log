// Stamps sw.js with a hash of the app's files. Run it after every change: npm run version
// With --check it only reports whether the stamp is current.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const sw = readFileSync(new URL('sw.js', root), 'utf8');
const files = [...sw.match(/FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => (m[1] === './' ? 'index.html' : m[1]));
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(new URL(f, root)));
hash.update(sw.replace(/VERSION = '[^']*'/, ''));
const next = sw.replace(/VERSION = '[^']*'/, `VERSION = '${hash.digest('hex').slice(0, 10)}'`);

if (process.argv.includes('--check')) {
  if (next !== sw) {
    console.error('sw.js is out of date. Run: npm run version');
    process.exit(1);
  }
} else writeFileSync(new URL('sw.js', root), next);
