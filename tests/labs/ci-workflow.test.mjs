import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = 'types: \\[opened, synchronize, reopened, labeled, unlabeled, edited, ready_for_review, converted_to_draft\\]';
const read = (name) => readFile(path.join(ROOT, '.github/workflows', name), 'utf8');

// Minimal line-based extraction (no YAML library available offline).
function runBlocks(yaml) {
  const lines = yaml.split('\n'); const blocks = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(\s*)(?:- )?run:\s*(.*)$/); if (!match) continue;
    if (match[2] === '|') { const indent = match[1].length; const body = []; while (i + 1 < lines.length && (lines[i + 1].trim() === '' || lines[i + 1].search(/\S/) > indent)) { i += 1; body.push(lines[i]); } blocks.push(body.join('\n')); }
    else blocks.push(match[2]);
  }
  return blocks;
}
const expressions = (yaml) => [...yaml.matchAll(/\$\{\{\s*([^}]+?)\s*\}\}/g)].map((match) => match[1]);
const noComments = (yaml) => yaml.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');

function assertCommon(yaml) {
  const body = noComments(yaml);
  assert.match(yaml, new RegExp(`^    ${TYPES}$`, 'm'));
  assert.match(yaml, /^    branches: \[main(?:, ruleset-test\/base)?\]$/m);
  assert.match(yaml, /^permissions:\n  contents: read\n  pull-requests: read\n\n/m);
  assert.doesNotMatch(body, /workflow_run|issue_comment|^  push:|secrets\.|:\s*(?:write|admin)\b/m);
  assert.doesNotMatch(body, /^\s+cache:|upload-artifact|download-artifact|actions\/cache/m);
  const uses = [...yaml.matchAll(/^\s+uses:\s+([^\s]+)(?:\s+#\s+(.+))?$/gm)]; assert.equal(uses.length, 2);
  for (const use of uses) { assert.match(use[1], /^actions\/(?:checkout|setup-node)@[0-9a-f]{40}$/); assert.match(use[2], /^v\d/); }
  assert.match(yaml, /persist-credentials: false/); assert.match(yaml, /node-version: 24/);
  for (const run of runBlocks(yaml)) assert(!run.includes('${{'), `expression inside run block: ${run}`);
  assert.match(yaml, /cancel-in-progress: true/);
  assert.match(yaml, /^  LABS_LABEL_PREFIX: sveltia-cms$/m);
}

test('only the two reviewed Labs workflows exist', async () => {
  assert.deepEqual((await readdir(path.join(ROOT, '.github/workflows'))).sort(), ['labs-checks.yml', 'labs-policy.yml']);
});

test('labs-checks: unprivileged pull_request workflow with explicit CI build role and live PR state', async () => {
  const yaml = await read('labs-checks.yml'); assertCommon(yaml);
  assert.match(yaml, /^name: labs-checks$/m); assert.match(yaml, /^  pull_request:$/m); assert.doesNotMatch(noComments(yaml), /pull_request_target/);
  assert.match(yaml, /^  labs-checks:\n    runs-on: ubuntu-24\.04\n    timeout-minutes: 10$/m);
  assert.match(yaml, /group: labs-checks-\$\{\{ github\.event\.pull_request\.number \}\}/);
  assert.match(yaml, /fetch-depth: 0/);
  assert.deepEqual([...new Set(expressions(yaml))].sort(), ['github.event.pull_request.number', 'github.token']);
  const commands = ['node --test tests/labs/index.js', '--require-hashes --only-binary=:all: --no-deps -r scripts/requirements-labs-media.txt', 'unittest -v tests/test_prepare_image.py', 'node scripts/labs-media-check.mjs content/labs/media', 'sh scripts/build-public.sh', 'python3 -m unittest tests/test_routing.py', 'artifact --public public --content content/labs', 'labs-fetch-pr.mjs --meta-only', 'pr --event "$GITHUB_EVENT_PATH" --live-pr', '--expect-published "$slug"'];
  let offset = -1; for (const command of commands) { const next = yaml.indexOf(command); assert(next > offset, `missing or out of order: ${command}`); offset = next; }
  // The explicit role must be job-wide: tests/test_routing.py rebuilds public/ with the inherited environment,
  // and GITHUB_REF_NAME (=<n>/merge on pull_request runs) alone must never decide the role.
  assert.match(yaml, /^    env:\n      LABS_BUILD_ROLE: ci-production\n    steps:$/m);
  assert.doesNotMatch(yaml.slice(yaml.indexOf('    steps:')), /LABS_BUILD_ROLE/);
  assert.match(await readFile(path.join(ROOT, 'tests/test_routing.py'), 'utf8'), /\["sh", str\(REPO_ROOT \/ "scripts" \/ "build-public\.sh"\)\]/, 'routing tests rebuild public/ and therefore need the job-wide role');
  assert.doesNotMatch(yaml, /LABS_PREVIEW|LABS_ENV/);
  // The read-only token is exposed to exactly one step (the live-state fetch).
  assert.equal([...yaml.matchAll(/github\.token/g)].length, 1);
  assert(yaml.indexOf('github.token') > yaml.indexOf('Fetch live pull request state'));
});

test('labs-policy: trusted pull_request_target workflow never touches PR code', async () => {
  const yaml = await read('labs-policy.yml'); assertCommon(yaml);
  const body = noComments(yaml);
  assert.match(yaml, /^name: labs-policy$/m); assert.match(yaml, /^  pull_request_target:$/m); assert.doesNotMatch(body, /^  pull_request:$/m);
  assert.match(yaml, /^  labs-policy:\n    runs-on: ubuntu-24\.04\n    timeout-minutes: 5$/m);
  assert.match(yaml, /fetch-depth: 1/);
  // No way to check out anything but the default branch: no ref/repository/token inputs on checkout, no PR refs anywhere.
  assert.doesNotMatch(body, /^\s+ref:|^\s+repository:|^\s+token:|refs\/pull|head\.sha|head\.ref|head_ref|\.merge|merge_commit|github\.sha/m);
  assert.doesNotMatch(body, /npm |npx |pip |yarn|pnpm|bun |curl |wget |build-public|build-labs|--test|unittest|git (?:fetch|checkout|clone)/);
  // Exactly two commands, both scripts from the default branch, in order.
  const runs = runBlocks(yaml); assert.equal(runs.length, 2);
  assert.match(runs[0], /^node scripts\/labs-fetch-pr\.mjs --repo "\$GITHUB_REPOSITORY" --pr "\$PR_NUMBER" --out "\$RUNNER_TEMP\/labs-snapshot\.json"$/);
  assert.match(runs[1], /^node scripts\/labs-ci-check\.mjs policy --snapshot "\$RUNNER_TEMP\/labs-snapshot\.json" --label-prefix "\$LABS_LABEL_PREFIX"$/);
  assert.deepEqual([...new Set(expressions(yaml))].sort(), ['github.event.pull_request.number', 'github.token']);
  assert.equal([...yaml.matchAll(/github\.token/g)].length, 1);
  assert.match(yaml, /group: labs-policy-\$\{\{ github\.event\.pull_request\.number \}\}/);
  for (const script of ['scripts/labs-fetch-pr.mjs', 'scripts/labs-ci-check.mjs', 'scripts/build-labs.mjs']) assert(existsSync(path.join(ROOT, script)), script);
});

test('the label prefix in workflows matches the Sveltia configuration', async () => {
  const config = await readFile(path.join(ROOT, 'labs/admin/config.yml'), 'utf8');
  const configured = config.match(/^\s*cms_label_prefix:\s*['"]?([^'"\s#]+)/m)?.[1] || 'sveltia-cms';
  for (const name of ['labs-checks.yml', 'labs-policy.yml']) assert.match(await read(name), new RegExp(`^  LABS_LABEL_PREFIX: ${configured}$`, 'm'));
});

test('both required check names are documented for branch protection', async () => {
  const docs = await readFile(path.join(ROOT, 'docs/labs/BRANCH-PROTECTION.md'), 'utf8');
  for (const name of ['labs-checks', 'labs-policy']) assert(docs.includes(name), `${name} must be documented as a required check`);
});
