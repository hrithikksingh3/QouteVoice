// Starts the Cloudflare Worker API (wrangler dev, http://localhost:8787) and the Next.js
// frontend (http://localhost:3000) together. Secrets come from apps/worker/.dev.vars.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import net from 'node:net';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(path.join(root, 'apps/worker/.dev.vars'))) {
  console.error('Missing apps/worker/.dev.vars. Copy apps/worker/.dev.vars.example to apps/worker/.dev.vars and fill in DATABASE_URL and JWT_KEY.');
  process.exit(1);
}
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
function run(command, args, options) {
  const child = spawn(command, args, { stdio: 'inherit', cwd: root, windowsHide: true, shell: process.platform === 'win32', ...options });
  children.push(child);
  child.on('error', () => { console.error('Could not start a service. Check that Node.js 20+ is installed and run npm install.'); stop(1); });
  child.on('exit', code => { if (!stopping) stop(code || 1); });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
for (const port of [3000, 8787]) {
  const free = await new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, () => server.close(() => resolve(true)));
  });
  if (!free) { console.error(`Port ${port} is already in use. Stop the previous dev server first.`); process.exit(1); }
}
run('npx', ['wrangler', 'dev', '--port', '8787'], { cwd: path.join(root, 'apps/worker') });
run('npx', ['next', 'dev', '--port', '3000'], {
  cwd: path.join(root, 'apps/web'), env: { ...process.env, NEXT_PUBLIC_API_URL: 'http://localhost:8787/api/v1' },
});
