import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, fetchPullMeta, fetchSnapshot } from '../../scripts/labs-fetch-pr.mjs';
import { checkSnapshot } from '../../scripts/labs-ci-check.mjs';
import { runNodeCli } from './_child-process.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HEAD = 'b'.repeat(40); const MERGE_BASE = 'a'.repeat(40);

function art(slug, status) {
  return `---\ntitle: Article ${slug}\nslug: ${slug}\ndescription: Distinct description for ${slug} fetch tests.\ndate: 2026-01-01\nauthor: Test Author\ncategory: Security\ntags: [ci-test]\nstatus: ${status}\n---\n\nText.\n`;
}

// The contents API answers JSON metadata by default and raw text for the raw media type.
const dual = (json, raw) => ({ dual: true, json, raw });

// A fake GitHub REST API. Routes are keyed by path+query; every call is recorded.
function fakeApi(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    const parsed = new URL(url); const value = routes[`${parsed.pathname}${parsed.search}`];
    if (value === undefined) return new Response('not found', { status: 404 });
    if (typeof value === 'number') return new Response('boom', { status: value });
    if (value?.dual) return String(init.headers.Accept).includes('raw') ? new Response(value.raw) : new Response(JSON.stringify(value.json));
    return new Response(typeof value === 'string' ? value : JSON.stringify(value));
  };
  return { fetchImpl, calls };
}
const clientFor = (table, token = 'tkn-secret-value') => { const api = fakeApi(table); return { api, client: createClient({ token, fetchImpl: api.fetchImpl }) }; };

function prPayload(over = {}) {
  return { number: 5, state: 'open', draft: false, labels: [{ name: 'sveltia-cms/pending_publish' }], head: { sha: HEAD, ref: 'cms/labs/x', repo: { full_name: 'o/r' } }, base: { ref: 'main', repo: { full_name: 'o/r' } }, ...over };
}

function routes({ headStatus = 'published', labels, ...over } = {}) {
  return {
    '/repos/o/r/pulls/5': prPayload(labels ? { labels: labels.map((name) => ({ name })) } : {}),
    [`/repos/o/r/compare/main...${HEAD}`]: { merge_base_commit: { sha: MERGE_BASE } },
    '/repos/o/r/pulls/5/files?per_page=100&page=1': [{ filename: 'content/labs/x.md', status: 'modified' }],
    [`/repos/o/r/contents/content/labs/x.md?ref=${HEAD}`]: dual({ type: 'file' }, art('x', headStatus)),
    [`/repos/o/r/contents/content/labs/x.md?ref=${MERGE_BASE}`]: dual({ type: 'file' }, art('x', 'draft')),
    [`/repos/o/r/contents/content/labs?ref=${MERGE_BASE}`]: [{ type: 'file', path: 'content/labs/x.md' }, { type: 'dir', path: 'content/labs/media' }],
    [`/repos/o/r/contents/content/labs?ref=${HEAD}`]: [{ type: 'file', path: 'content/labs/x.md' }],
    ...over,
  };
}

test('snapshot of a publish PR: shape, auth header, host, and no token in the output', async () => {
  const { api, client } = clientFor(routes());
  const snapshot = await fetchSnapshot({ client, repo: 'o/r', number: 5 });
  assert.equal(snapshot.schema, 1); assert.equal(snapshot.mergeBase, MERGE_BASE);
  assert.deepEqual(snapshot.pr, { number: 5, state: 'open', draft: false, labels: ['sveltia-cms/pending_publish'], headSha: HEAD, headRef: 'cms/labs/x', baseRef: 'main', headRepo: 'o/r', baseRepo: 'o/r' });
  assert.deepEqual(snapshot.changes, [{ path: 'content/labs/x.md', status: 'M', type: 'file' }]);
  assert.match(snapshot.articles.base['content/labs/x.md'], /status: draft/); assert.match(snapshot.articles.head['content/labs/x.md'], /status: published/);
  assert(!JSON.stringify(snapshot).includes('tkn-secret-value'));
  assert(api.calls.length >= 7);
  for (const call of api.calls) { assert(call.url.startsWith('https://api.github.com/')); assert.equal(call.headers.Authorization, 'Bearer tkn-secret-value'); assert.equal(call.headers['X-GitHub-Api-Version'], '2022-11-28'); }
});

test('end to end: fetched data goes through the trusted policy', async () => {
  const evaluate = async (options) => checkSnapshot({ snapshot: await fetchSnapshot({ client: clientFor(routes(options)).client, repo: 'o/r', number: 5 }) });
  assert.deepEqual((await evaluate({})).findings, []);
  assert.deepEqual((await evaluate({ labels: [] })).findings.map((item) => item.code), ['PUBLICATION_NOT_AUTHORISED']);
  assert.deepEqual((await evaluate({ headStatus: 'draft' })).findings.map((item) => item.code), ['APPROVED_BUT_NOT_PUBLISHED']);
  assert.deepEqual((await evaluate({ labels: ['sveltia-cms/draft', 'sveltia-cms/pending_publish'] })).findings.map((item) => item.code), ['PUBLICATION_NOT_AUTHORISED']);
});

test('renames become delete+add, symlinks are recorded, missing directories are empty', async () => {
  const table = routes({
    '/repos/o/r/pulls/5/files?per_page=100&page=1': [{ filename: 'content/labs/media/new.png', previous_filename: 'content/labs/media/old.png', status: 'renamed' }, { filename: 'content/labs/media/link.png', status: 'added' }, { filename: 'index.html', status: 'removed' }],
    [`/repos/o/r/contents/content/labs/media/new.png?ref=${HEAD}`]: { type: 'file' }, [`/repos/o/r/contents/content/labs/media/link.png?ref=${HEAD}`]: { type: 'symlink' },
  });
  delete table[`/repos/o/r/contents/content/labs?ref=${MERGE_BASE}`];
  const snapshot = await fetchSnapshot({ client: clientFor(table).client, repo: 'o/r', number: 5 });
  assert.deepEqual(snapshot.changes, [
    { path: 'content/labs/media/old.png', status: 'D', type: 'file' }, { path: 'content/labs/media/new.png', status: 'A', type: 'file' },
    { path: 'content/labs/media/link.png', status: 'A', type: 'symlink' }, { path: 'index.html', status: 'D', type: 'file' },
  ]);
  assert.deepEqual(snapshot.articles.base, {});
});

test('a symlinked article in a CMS PR is rejected by the policy', async () => {
  const table = routes({ [`/repos/o/r/contents/content/labs/x.md?ref=${HEAD}`]: dual({ type: 'symlink' }, art('x', 'draft')), headStatus: 'draft', labels: [] });
  const result = checkSnapshot({ snapshot: await fetchSnapshot({ client: clientFor(table).client, repo: 'o/r', number: 5 }) });
  assert(result.findings.some((item) => item.code === 'CMS_UNRELATED_CHANGE'));
});

test('pagination and limits', async (t) => {
  const page = (count, start = 0) => Array.from({ length: count }, (_, i) => ({ filename: `scripts/f${start + i}.sh`, status: 'modified' }));
  await t.test('collects several pages', async () => {
    const table = routes({ '/repos/o/r/pulls/5/files?per_page=100&page=1': page(100), '/repos/o/r/pulls/5/files?per_page=100&page=2': page(3, 100) });
    assert.equal((await fetchSnapshot({ client: clientFor(table).client, repo: 'o/r', number: 5 })).changes.length, 103);
  });
  await t.test('refuses PRs it cannot fully enumerate', async () => {
    const table = routes(); for (let i = 1; i <= 31; i += 1) table[`/repos/o/r/pulls/5/files?per_page=100&page=${i}`] = page(100);
    await assert.rejects(fetchSnapshot({ client: clientFor(table).client, repo: 'o/r', number: 5 }), /too many changed files/);
  });
  await t.test('refuses a possibly truncated directory listing', async () => {
    const listing = Array.from({ length: 1000 }, (_, i) => ({ type: 'file', path: `content/labs/a${i}.md` }));
    await assert.rejects(fetchSnapshot({ client: clientFor(routes({ [`/repos/o/r/contents/content/labs?ref=${HEAD}`]: listing })).client, repo: 'o/r', number: 5 }), /truncated/);
  });
});

test('untrusted API responses fail closed', async (t) => {
  for (const [name, over, pattern] of [
    ['different PR number', { '/repos/o/r/pulls/5': prPayload({ number: 6 }) }, /different pull request/],
    ['missing draft flag', { '/repos/o/r/pulls/5': prPayload({ draft: undefined }) }, /draft flag/],
    ['bad head sha', { '/repos/o/r/pulls/5': prPayload({ head: { sha: 'zzz', ref: 'x', repo: { full_name: 'o/r' } } }) }, /not a commit id/],
    ['missing labels', { '/repos/o/r/pulls/5': prPayload({ labels: undefined }) }, /lacks labels/],
    ['unsupported file status', { '/repos/o/r/pulls/5/files?per_page=100&page=1': [{ filename: 'a', status: 'copied' }] }, /unsupported file status/],
    ['no merge base', { [`/repos/o/r/compare/main...${HEAD}`]: {} }, /merge base/],
    ['API error', { '/repos/o/r/pulls/5': 500 }, /returned 500/],
  ]) await t.test(name, async () => assert.rejects(fetchSnapshot({ client: clientFor(routes(over)).client, repo: 'o/r', number: 5 }), pattern));
  await t.test('a missing PR', async () => assert.rejects(fetchPullMeta(clientFor({}).client, 'o/r', 5), /not found/));
  await t.test('no token', () => assert.throws(() => createClient({ token: '' }), /GITHUB_TOKEN/));
});

test('changed workflow files are read as data (never deleted ones) and a name-collision PR is rejected end to end', async () => {
  const WF = '.github/workflows/';
  const spoof = 'name: labs-checks\non: pull_request\njobs:\n  labs-policy:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: "true"\n';
  const table = routes({
    '/repos/o/r/pulls/5/files?per_page=100&page=1': [{ filename: `${WF}labs-checks.yml`, status: 'modified' }, { filename: `${WF}new.yml`, status: 'added' }, { filename: `${WF}labs-policy.yml`, status: 'removed' }],
    [`/repos/o/r/contents/${WF}labs-checks.yml?ref=${HEAD}`]: spoof,
    [`/repos/o/r/contents/${WF}new.yml?ref=${HEAD}`]: 'name: new\n',
  });
  table['/repos/o/r/pulls/5'] = prPayload({ head: { sha: HEAD, ref: 'feature/wf', repo: { full_name: 'o/r' } }, labels: [] });
  const snapshot = await fetchSnapshot({ client: clientFor(table).client, repo: 'o/r', number: 5 });
  assert.deepEqual(Object.keys(snapshot.workflows).sort(), [`${WF}labs-checks.yml`, `${WF}new.yml`]);
  assert.equal(snapshot.workflows[`${WF}labs-checks.yml`], spoof);
  const errors = new Set(checkSnapshot({ snapshot }).findings.filter((item) => item.level === 'error').map((item) => item.code));
  for (const code of ['WORKFLOW_CHECK_NAME_COLLISION', 'WORKFLOW_GATE_REMOVED', 'WORKFLOW_NOT_REVIEWED', 'WORKFLOW_PERMISSIONS']) assert(errors.has(code), `${code} missing from ${[...errors].join(',')}`);
});

test('meta-only mode returns just the live PR state',async () => {
  const meta = await fetchPullMeta(clientFor(routes()).client, 'o/r', 5);
  assert.deepEqual(Object.keys(meta).sort(), ['base', 'draft', 'head', 'labels', 'number', 'state']); assert.deepEqual(meta.labels, [{ name: 'sveltia-cms/pending_publish' }]);
});

test('CLI argument validation happens before any network use, and --api-root does not exist', async (t) => {
  const run = (args) => runNodeCli(path.join(ROOT, 'scripts/labs-fetch-pr.mjs'), args, { env: { PATH: process.env.PATH } });
  for (const [name, args, pattern] of [
    ['bad repo', ['--repo', 'not a repo', '--pr', '1', '--out', 'x'], /owner\/name/],
    ['injection-looking repo', ['--repo', 'o/r;rm -rf', '--pr', '1', '--out', 'x'], /owner\/name/],
    ['non-numeric PR', ['--repo', 'o/r', '--pr', '1;2', '--out', 'x'], /positive integer/],
    ['zero PR', ['--repo', 'o/r', '--pr', '0', '--out', 'x'], /positive integer/],
    ['missing out', ['--repo', 'o/r', '--pr', '1'], /--out is required/],
    ['api-root override', ['--repo', 'o/r', '--pr', '1', '--out', 'x', '--api-root', 'https://evil.example'], /unknown or incomplete argument/],
    ['missing token', ['--repo', 'o/r', '--pr', '1', '--out', 'x'], /GITHUB_TOKEN/],
  ]) await t.test(name, () => { const result = run(args); assert.notEqual(result.status, 0); assert.match(result.stderr, pattern); });
});
