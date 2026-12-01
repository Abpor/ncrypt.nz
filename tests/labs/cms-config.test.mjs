import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ALLOWED_BACKEND_KEYS = new Set([
  'name', 'repo', 'branch', 'base_url', 'preview_context', 'cms_label_prefix', 'squash_merges', 'open_authoring',
  'api_root', 'auth_type', 'auth_endpoint', 'app_id', 'commit_messages', 'skip_ci', 'root_dir', 'site_domain', 'auth_scope',
]);

test('Sveltia backend config uses only documented 5.0.3 options and safe merge defaults', async () => {
  const config = await readFile(path.join(ROOT, 'labs/admin/config.yml'), 'utf8');
  const backend = config.match(/^backend:\n((?:  .*\n)+)/m)?.[1];
  assert(backend, 'backend block is missing');
  const entries = new Map();
  for (const line of backend.split('\n')) {
    const match = line.match(/^  ([a-z_]+):\s*(.*?)\s*$/);
    if (match) entries.set(match[1], match[2]);
  }
  for (const key of entries.keys()) assert(ALLOWED_BACKEND_KEYS.has(key), `undocumented backend option: ${key}`);
  assert.equal(entries.get('preview_context'), 'Cloudflare Pages');
  assert(!entries.has('squash_merges') || entries.get('squash_merges') === 'false', 'squash_merges must remain absent or false');
});

test('configured CMS label prefix, when present, matches both workflows', async () => {
  const config = await readFile(path.join(ROOT, 'labs/admin/config.yml'), 'utf8');
  const configured = config.match(/^\s*cms_label_prefix:\s*['"]?([^'"\s#]+)/m)?.[1];
  if (!configured) return;
  for (const name of ['labs-checks.yml', 'labs-policy.yml']) {
    const workflow = await readFile(path.join(ROOT, '.github/workflows', name), 'utf8');
    assert.match(workflow, new RegExp(`^  LABS_LABEL_PREFIX: ${configured}$`, 'm'));
  }
});
