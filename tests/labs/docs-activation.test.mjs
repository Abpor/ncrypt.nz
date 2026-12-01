import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const docsDir = path.join(ROOT, 'docs/labs');
const readDoc = (name) => readFile(path.join(docsDir, name), 'utf8');

test('activation checklist has G0–G8 in order and pins the safe bootstrap sequence', async () => {
  const docs = await readDoc('ACTIVATION-CHECKLIST.md');
  let position = -1;
  for (let gate = 0; gate <= 8; gate += 1) {
    const next = docs.indexOf(`## G${gate} `);
    assert(next > position, `G${gate} is missing or out of order`);
    position = next;
  }
  assert.match(docs, /automatic production deployments must be paused before merging PR #0 or PR #1/i);
  assert.match(docs, /Evaluate does not permit execution/i);
  assert.match(docs, /Do not create required checks until their actual GitHub execution has been demonstrated/i);
});

test('Access and branch protection docs preserve preview and merge safety', async () => {
  const access = await readDoc('CLOUDFLARE-ACCESS.md');
  for (const phrase of ['Hash deployment URLs', 'Branch aliases', 'Production:', 'production alias', 'custom domain']) assert(access.includes(phrase), phrase);
  assert(access.indexOf('Only after Access is proven') < access.indexOf('set `LABS_PREVIEW=1`'));
  const branches = await readDoc('BRANCH-PROTECTION.md');
  assert.match(branches, /merge commits (?:must )?(?:remain|stay) allowed/i);
  assert.match(branches, /linear history (?:must stay|stays?) OFF/i);
});

test('no Labs document retains the superseded full-branch merge instruction', async () => {
  for (const name of await readdir(docsDir)) {
    if (!name.endsWith('.md')) continue;
    const source = await readDoc(name);
    assert.doesNotMatch(source, /Merge PR #1 yourself|merge it yourself \(no ruleset yet\)/i, name);
  }
});
