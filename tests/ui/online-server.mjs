/**
 * Server für den Online-Oberflächentest: baut die App (vite build → dist/) und startet `wrangler dev`
 * mit einem frischen, leeren Speicher – die Raum-Grenzen (12 je Stunde) zählen so bei jedem Lauf neu.
 *   node tests/ui/online-server.mjs <port>
 */
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const port = process.argv[2] ?? '8813';
const root = resolve(import.meta.dirname, '../..');
const state = join(root, 'node_modules/.cache/sj-ui-wrangler');
rmSync(state, { recursive: true, force: true });

const build = spawnSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const wrangler = spawn(
  process.execPath,
  [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--ip', '127.0.0.1', '--port', port, '--persist-to', state, '--show-interactive-dev-session=false'],
  { cwd: root, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
);
const stop = () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(wrangler.pid), '/T', '/F']);
  else wrangler.kill();
};
process.on('SIGINT', () => (stop(), process.exit(0)));
process.on('SIGTERM', () => (stop(), process.exit(0)));
process.on('exit', stop);
wrangler.on('exit', (code) => process.exit(code ?? 0));
