// Fetches the Azure Maps key from the deployed Maps account (created by infra/main.bicep) and stores it for local runs:
//  - .NET user-secrets (AzureMaps:SubscriptionKey) for `dotnet run` / the IDE
//  - AZURE_MAPS_KEY in the root .env (git-ignored) for docker compose
// Best-effort: geocoding and map tiles just stay off locally until a key is available, so this never fails setup.
// Usage: node scripts/setup-maps-key.mjs [resource-group]   (default rg-lodging-ops-test, or $AZURE_MAPS_RESOURCE_GROUP)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const apiProject = join('api', 'LodgingOps.Api');
const resourceGroup = process.argv[2] ?? process.env.AZURE_MAPS_RESOURCE_GROUP ?? 'rg-lodging-ops-test';

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, shell: true, encoding: 'utf8' });
  return r.status === 0 ? (r.stdout ?? '').trim() : null;
};
const skip = (why) => { console.log(`Azure Maps key not configured: ${why}. Geocoding and map tiles stay off locally until it is (re-run: task setup:maps).`); process.exit(0); };

if (run('dotnet', ['user-secrets', 'list', '--project', apiProject])?.includes('AzureMaps:SubscriptionKey')) {
  console.log('Azure Maps key already set in user-secrets.');
  process.exit(0);
}

if (run('az', ['--version']) === null) skip('Azure CLI (az) is not installed');
if (run('az', ['account', 'show']) === null) skip('not signed in — run `az login`');

const name = run('az', ['maps', 'account', 'list', '-g', resourceGroup, '--query', '[0].name', '-o', 'tsv']);
if (!name) skip(`no Azure Maps account found in resource group ${resourceGroup} (deploy infra/main.bicep first)`);

const key = run('az', ['maps', 'account', 'keys', 'list', '-g', resourceGroup, '-n', name, '--query', 'primaryKey', '-o', 'tsv']);
if (!key) skip(`could not read the key of ${name} (needs Contributor on the resource group)`);

run('dotnet', ['user-secrets', 'set', 'AzureMaps:SubscriptionKey', key, '--project', apiProject]);

const envPath = join(root, '.env');
const lines = existsSync(envPath) ? readFileSync(envPath, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('AZURE_MAPS_KEY=')) : [];
writeFileSync(envPath, [...lines, `AZURE_MAPS_KEY=${key}`].join('\n') + '\n');

console.log(`Azure Maps key from ${name} saved to user-secrets and .env.`);
