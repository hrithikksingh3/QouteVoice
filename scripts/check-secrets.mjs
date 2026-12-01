// Fails if a file tracked by git contains something that looks like a real credential.
// Run: npm run check:secrets   (also runs in CI). Placeholders such as user:password@ are allowed.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const RULES = [
  ['Neon / Postgres password', /npg_[A-Za-z0-9]{10,}/],
  ['Resend API key', /\bre_[A-Za-z0-9]{20,}/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['Stripe live key', /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ['Cloudflare API token', /\b(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN)\s*[:=]\s*["']?[A-Za-z0-9_-]{30,}/],
  ['Database URL with a real password', /postgres(?:ql)?:\/\/[^:@\s/]+:(?!password@|PASSWORD@|replace|your|\*\*\*|<)[^@\s/]{8,}@(?!localhost|127\.0\.0\.1)/],
  ['Hard-coded secret assignment', /\b(?:JWT_KEY|JWT__KEY|SECRET|TURNSTILE_SECRET|RESEND_API_KEY)\s*[:=]\s*["']?(?!replace|your|<|\$|["']?$)[A-Za-z0-9_\-+/=]{24,}/],
];
const SKIP = /(^|\/)(package-lock\.json|.*\.(png|jpe?g|webp|ico|woff2?|ttf|pdf|xlsx))$|^legacy\/|migrations\.generated\.ts$/;

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(f => f && !SKIP.test(f));
const hits = [];
for (const file of files) {
  try { if (statSync(file).size > 1_500_000) continue; } catch { continue; }
  const text = readFileSync(file, 'utf8');
  text.split('\n').forEach((line, i) => {
    for (const [name, rule] of RULES) if (rule.test(line)) hits.push(`${file}:${i + 1}  ${name}`);
  });
}
for (const forbidden of files.filter(f => /(^|\/)\.env($|\.(?!example))|\.dev\.vars$/.test(f))) hits.push(`${forbidden}  secret file is tracked by git`);
if (hits.length) { console.error('Possible secrets found (values not shown):\n' + hits.map(h => '  ' + h).join('\n')); process.exit(1); }
console.log(`No secrets found in ${files.length} tracked files.`);
