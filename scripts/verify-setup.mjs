// Verifies the developer machine is ready to build, run and test Lodging Ops.
// Cross-platform (Windows / macOS / Linux): plain Node, no shell-specific syntax.
// Exit code 0 = ready, 1 = something required is missing. Warnings do not fail.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = [];

const run = (cmd, args) => {
  // shell: true so Windows resolves npm.cmd / docker.exe the same way a terminal does.
  const r = spawnSync(cmd, args, { cwd: root, shell: true, encoding: 'utf8' });
  return r.status === 0 ? (r.stdout ?? '').trim() : null;
};

const major = (version) => Number.parseInt(String(version).replace(/^v/, '').split('.')[0], 10);

function check(name, fn) {
  try {
    const { ok, detail, warn } = fn();
    results.push({ name, status: ok ? 'ok' : warn ? 'warn' : 'fail', detail });
  } catch (e) {
    results.push({ name, status: 'fail', detail: e.message });
  }
}

check('Node.js 20+', () => {
  const v = process.version;
  return major(v) >= 20 ? { ok: true, detail: v } : { detail: `${v} found — install Node 20 or newer (https://nodejs.org)` };
});

check('npm', () => {
  const v = run('npm', ['--version']);
  return v ? { ok: true, detail: v } : { detail: 'not found — it ships with Node.js' };
});

check('.NET SDK 10', () => {
  const v = run('dotnet', ['--version']);
  if (!v) return { detail: 'not found — install the .NET 10 SDK (https://dotnet.microsoft.com/download)' };
  return major(v) >= 10 ? { ok: true, detail: v } : { detail: `${v} found — install the .NET 10 SDK` };
});

check('Docker CLI', () => {
  const v = run('docker', ['--version']);
  return v ? { ok: true, detail: v } : { detail: 'not found — install Docker Desktop (https://www.docker.com/products/docker-desktop)' };
});

check('Docker is running', () => {
  const v = run('docker', ['info', '--format', '{{.ServerVersion}}']);
  return v ? { ok: true, detail: `engine ${v}` } : { detail: 'cannot reach the Docker engine — start Docker Desktop' };
});

check('Docker Compose v2', () => {
  const v = run('docker', ['compose', 'version', '--short']);
  return v ? { ok: true, detail: v } : { detail: '`docker compose` not available — update Docker Desktop' };
});

check('Frontend dependencies installed', () =>
  existsSync(join(root, 'web', 'node_modules'))
    ? { ok: true, detail: 'web/node_modules present' }
    : { warn: true, detail: 'missing — run `task setup`' });

check('web/.env present', () =>
  existsSync(join(root, 'web', '.env'))
    ? { ok: true, detail: 'web/.env present' }
    : { warn: true, detail: 'missing — run `task setup` (copies web/.env.example)' });

const icon = { ok: '✓', warn: '!', fail: '✗' };
for (const r of results) console.log(`${icon[r.status]} ${r.name} — ${r.detail}`);

const failed = results.filter((r) => r.status === 'fail').length;
const warned = results.filter((r) => r.status === 'warn').length;
console.log(
  failed
    ? `\n${failed} required check(s) failed. Fix the items marked ✗ and run \`task verify\` again.`
    : warned
      ? `\nTools are ready, with ${warned} warning(s). Run \`task setup\` to resolve them.`
      : '\nDeveloper setup looks good.',
);
process.exit(failed ? 1 : 0);
