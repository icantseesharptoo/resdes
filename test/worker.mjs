// Runs the LTI tests against the Cloudflare version on this computer: npm run test:worker
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'resdes-')), port = 8799, base = `http://127.0.0.1:${port}`;
const cli = join('node_modules', 'wrangler', 'bin', 'wrangler.js');
const dev = spawn(process.execPath, [cli, 'dev', '--port', port, '--ip', '127.0.0.1', '--persist-to', dir, '--var', 'REGISTRATION_KEY:key-1', '--show-interactive-dev-session=false'], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const s of [dev.stdout, dev.stderr]) s.on('data', (d) => { log += d; });
let code = 1;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/healthz`).then((r) => r.ok, () => false)) break;
    if (i > 120 || dev.exitCode !== null) throw new Error('The worker did not start.');
    await new Promise((r) => setTimeout(r, 500));
  }
  const test = spawn(process.execPath, ['--test', 'test/lti.test.js'], { stdio: 'inherit', env: { ...process.env, TOOL_URL: base, REGISTRATION_KEY: 'key-1' } });
  code = await new Promise((r) => test.on('exit', r));
} catch (e) { console.error(e.message); }
if (code) console.error(log);
if (process.platform === 'win32') await new Promise((r) => spawn('taskkill', ['/pid', dev.pid, '/t', '/f'], { stdio: 'ignore' }).on('exit', r)); else dev.kill();
try { rmSync(dir, { recursive: true, force: true }); } catch { /* still locked */ }
process.exit(code);
