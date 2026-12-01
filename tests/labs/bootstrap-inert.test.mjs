import './_env.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PR0_FILES = Object.freeze([
  '.github/workflows/labs-policy.yml',
  'scripts/labs-fetch-pr.mjs',
  'scripts/labs-ci-check.mjs',
  'scripts/build-labs.mjs',
  'scripts/labs-schema.mjs',
]);
const SCRATCH = await mkdtemp(path.join(ROOT, 'tests/.tmp-inert-'));
after(() => rm(SCRATCH, { recursive: true, force: true }));

const cleanEnv = { PATH: process.env.PATH, LANG: 'C', LC_ALL: 'C' };
const gitEnv = { ...cleanEnv, ...(process.env.HOME === undefined ? {} : { HOME: process.env.HOME }) };
const run = (command, args, options = {}) => spawnSync(command, args, { encoding: 'utf8', env: cleanEnv, maxBuffer: 64 * 1024 * 1024, ...options });

async function copyBootstrap(destination) {
  for (const name of PR0_FILES) {
    const target = path.join(destination, name);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(ROOT, name), target);
  }
}

async function fileTree(root, relative = '') {
  const files = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const name = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...await fileTree(root, name));
    else files.push(name);
  }
  return files.sort();
}

function minimalSnapshot() {
  return {
    schema: 1,
    mergeBase: 'a'.repeat(40),
    pr: { number: 1, state: 'open', draft: false, labels: [], headSha: 'b'.repeat(40), headRef: 'feature/bootstrap-test', baseRef: 'main', baseRepo: 'owner/repo', headRepo: 'owner/repo' },
    changes: [],
    articles: { base: {}, head: {} },
  };
}

test('PR #0 file list is identical to the activation checklist', async () => {
  const docs = await readFile(path.join(ROOT, 'docs/labs/ACTIVATION-CHECKLIST.md'), 'utf8');
  const block = docs.match(/<!-- PR0_FILES_BEGIN -->\s*```text\s*([\s\S]*?)\s*```\s*<!-- PR0_FILES_END -->/);
  assert(block, 'marked PR #0 file list is missing');
  assert.deepEqual(block[1].trim().split('\n'), PR0_FILES);
});

test('PR #0 policy scripts have no relative import outside the five-file bootstrap', async () => {
  const allowed = new Set(PR0_FILES.map((name) => path.resolve(ROOT, name)));
  const pending = ['scripts/labs-fetch-pr.mjs', 'scripts/labs-ci-check.mjs'].map((name) => path.resolve(ROOT, name));
  const visited = new Set();
  while (pending.length) {
    const file = pending.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    assert(allowed.has(file), `relative import escaped PR #0: ${path.relative(ROOT, file)}`);
    const source = await readFile(file, 'utf8');
    const imports = [...source.matchAll(/^(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm)].map((match) => match[1]);
    for (const specifier of imports) {
      const resolved = path.resolve(path.dirname(file), specifier);
      assert(allowed.has(resolved), `${path.relative(ROOT, file)} imports hidden dependency ${path.relative(ROOT, resolved)}`);
      pending.push(resolved);
    }
  }
  assert.deepEqual([...visited].map((name) => path.relative(ROOT, name)).sort(), [
    'scripts/build-labs.mjs', 'scripts/labs-ci-check.mjs', 'scripts/labs-fetch-pr.mjs', 'scripts/labs-schema.mjs',
  ]);
});

test('the five-file minimal tree runs policy and rejects invalid fetch arguments', async () => {
  const minimal = path.join(SCRATCH, 'minimal');
  await copyBootstrap(minimal);
  const snapshot = path.join(minimal, 'snapshot.json');
  await writeFile(snapshot, `${JSON.stringify(minimalSnapshot())}\n`);
  const policy = run(process.execPath, [path.join(minimal, 'scripts/labs-ci-check.mjs'), 'policy', '--snapshot', snapshot], { cwd: minimal });
  assert.equal(policy.status, 0, `${policy.stdout}\n${policy.stderr}`);
  assert.match(policy.stdout, /labs-ci-check: PASS/);
  const fetch = run(process.execPath, [path.join(minimal, 'scripts/labs-fetch-pr.mjs')], { cwd: minimal });
  assert.equal(fetch.status, 1, `${fetch.stdout}\n${fetch.stderr}`);
  assert.match(fetch.stderr, /--repo must be owner\/name/);
});

test('a789603 builds byte-identically with the five bootstrap files', async (t) => {
  const reachable = run('git', ['cat-file', '-e', 'a789603^{commit}'], { cwd: ROOT, env: gitEnv });
  if (reachable.status !== 0) {
    const stderr = reachable.stderr.trim();
    if (/not a valid object name|bad object|unknown revision/i.test(stderr)) {
      t.skip(`a789603 is not reachable in this checkout: ${stderr || 'git cat-file failed'}`);
      return;
    }
    assert.equal(reachable.status, 0, stderr || 'git cat-file failed');
  }

  const archive = spawnSync('git', ['archive', '--format=tar', 'a789603'], { cwd: ROOT, env: gitEnv, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(archive.status, 0, archive.stderr?.toString());
  const base = path.join(SCRATCH, 'base');
  const withBootstrap = path.join(SCRATCH, 'with-bootstrap');
  await mkdir(base); await mkdir(withBootstrap);
  for (const destination of [base, withBootstrap]) {
    const extract = spawnSync('tar', ['-xf', '-', '-C', destination], { input: archive.stdout, env: cleanEnv, maxBuffer: 64 * 1024 * 1024 });
    assert.equal(extract.status, 0, extract.stderr?.toString());
  }
  await copyBootstrap(withBootstrap);

  for (const directory of [base, withBootstrap]) {
    const build = run('sh', ['scripts/build-public.sh'], { cwd: directory });
    assert.equal(build.status, 0, `${build.stdout}\n${build.stderr}`);
  }
  const baseFiles = await fileTree(path.join(base, 'public'));
  const bootstrapFiles = await fileTree(path.join(withBootstrap, 'public'));
  assert.equal(baseFiles.length, 18);
  assert.deepEqual(bootstrapFiles, baseFiles);
  for (const name of baseFiles) {
    assert.deepEqual(await readFile(path.join(withBootstrap, 'public', name)), await readFile(path.join(base, 'public', name)), name);
  }
});
