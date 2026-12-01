// Verifies every relative markdown link inside Brain/ points at a file that exists.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
const dir = 'Brain', bad = [];
for (const file of readdirSync(dir).filter(f => f.endsWith('.md'))) {
  const text = readFileSync(path.join(dir, file), 'utf8');
  for (const m of text.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/g)) {
    const target = decodeURIComponent(m[1]);
    if (!/^https?:/.test(target) && !existsSync(path.join(dir, target))) bad.push(`${file} -> ${m[1]}`);
  }
}
if (bad.length) { console.error('Broken Brain links:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('All Brain links resolve.');
