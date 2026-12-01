import './_env.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLabs, resolveBuildRole } from '../../scripts/build-labs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-build-role');
await mkdir(SCRATCH, { recursive: true });
after(() => rm(SCRATCH, { recursive: true, force: true }));

// Realistic environments (names and shapes as documented by GitHub Actions and Cloudflare Pages).
const GITHUB_PR = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/7/merge', GITHUB_REF_NAME: '7/merge', GITHUB_HEAD_REF: 'cms/labs/x', GITHUB_BASE_REF: 'main' };
const GITHUB_PUSH_MAIN = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_REF_NAME: 'main' };
const CF_PRODUCTION = { CF_PAGES: '1', CF_PAGES_BRANCH: 'main', CF_PAGES_COMMIT_SHA: '0123456789abcdef0123456789abcdef01234567', CF_PAGES_URL: 'https://0123abcd.ncrypt-nz.pages.dev' };
const CF_PREVIEW = { ...CF_PRODUCTION, CF_PAGES_BRANCH: 'cms/labs/x' };

test('role resolution for realistic GitHub Actions and Cloudflare environments', async (t) => {
  const cases = [
    ['local build without any CI variables', {}, 'production'],
    ['GitHub Actions PR run without an explicit role is NOT production (safe default)', GITHUB_PR, 'preview'],
    ['GitHub Actions PR run that explicitly validates a production-shaped artifact', { ...GITHUB_PR, LABS_BUILD_ROLE: 'ci-production' }, 'ci-production'],
    ['GitHub Actions push to main', GITHUB_PUSH_MAIN, 'production'],
    ['Cloudflare production build of main', CF_PRODUCTION, 'production'],
    ['Cloudflare preview build of a cms branch', CF_PREVIEW, 'preview'],
    ['explicit LABS_ENV=preview', { LABS_ENV: 'preview' }, 'preview'],
  ];
  for (const [name, env, role] of cases) await t.test(name, () => {
    const result = resolveBuildRole(env, { preview: false });
    assert.equal(result.role, role);
    assert.equal(result.production, role !== 'preview'); assert.equal(result.previewChrome, role === 'preview');
  });
});

test('ci-production is explicit, GitHub-Actions-only, and cannot turn a Cloudflare preview into a production artifact', async (t) => {
  for (const [name, env, pattern] of [
    ['outside GitHub Actions', { LABS_BUILD_ROLE: 'ci-production' }, /only inside GitHub Actions/],
    ['on a Cloudflare production-shaped build', { ...CF_PRODUCTION, LABS_BUILD_ROLE: 'ci-production' }, /only inside GitHub Actions/],
    ['on a Cloudflare preview build', { ...CF_PREVIEW, LABS_BUILD_ROLE: 'ci-production' }, /only inside GitHub Actions/],
    ['even when GitHub variables are also present', { ...GITHUB_PR, ...CF_PREVIEW, LABS_BUILD_ROLE: 'ci-production' }, /only inside GitHub Actions/],
    ['with a preview request', { ...GITHUB_PR, LABS_BUILD_ROLE: 'ci-production', LABS_PREVIEW: '1' }, /conflicts with a preview request/],
    ['with LABS_ENV=preview', { ...GITHUB_PR, LABS_BUILD_ROLE: 'ci-production', LABS_ENV: 'preview' }, /conflicts with a preview request/],
    ['unknown role names', { ...GITHUB_PR, LABS_BUILD_ROLE: 'production' }, /unknown LABS_BUILD_ROLE/],
  ]) await t.test(name, () => assert.throws(() => resolveBuildRole(env, { preview: env.LABS_PREVIEW === '1' }), pattern));
  await t.test('LABS_PREVIEW stays refused on main and in production', () => {
    assert.throws(() => resolveBuildRole({ ...CF_PRODUCTION, LABS_PREVIEW: '1' }, { preview: true }), /refused/);
    assert.throws(() => resolveBuildRole({ GITHUB_REF_NAME: 'main' }, { preview: true }), /refused/);
    assert.throws(() => resolveBuildRole({ LABS_ENV: 'production' }, { preview: true }), /refused/);
  });
});

function article(status = 'published') {
  return `---\ntitle: Role fixture article\nslug: role-fixture\ndescription: Fixture used to prove build roles produce the right artifact shape.\ndate: 2026-01-01\nauthor: Test Author\ncategory: Reliability\ntags: [build-test]\nstatus: ${status}\n---\n\nIntro.\n\n## One\n\nText.\n\n## Two\n\nText.\n\n## Three\n\nText.\n`;
}

async function fixture() {
  const root = await mkdtemp(path.join(SCRATCH, 'role-')); const content = path.join(root, 'content'); const out = path.join(root, 'public');
  await mkdir(path.join(content, 'media'), { recursive: true }); await mkdir(out); await writeFile(path.join(content, 'role-fixture.md'), article());
  return { content, out, options: { contentDir: content, outDir: out, sitemap: path.join(ROOT, 'sitemap.xml'), adminDir: path.join(ROOT, 'labs/admin'), cssFile: path.join(ROOT, 'labs/labs.css') } };
}

async function shape(out) {
  const landing = await readFile(path.join(out, 'labs/index.html'), 'utf8'); const sitemap = await readFile(path.join(out, 'sitemap.xml'), 'utf8');
  return { noindex: landing.includes('noindex'), banner: landing.includes('PREVIEW – not published'), feed: existsSync(path.join(out, 'labs/feed.xml')), sitemapLabs: sitemap.includes('https://ncrypt.nz/labs/role-fixture/') };
}

test('in-process builds: the GitHub PR environment only yields a production-shaped artifact when asked explicitly', async (t) => {
  for (const [name, env, expected] of [
    ['GitHub PR without role: preview chrome, no feed, no sitemap entries', GITHUB_PR, { noindex: true, banner: true, feed: false, sitemapLabs: false }],
    ['GitHub PR with ci-production: feed, sitemap entries, no preview chrome', { ...GITHUB_PR, LABS_BUILD_ROLE: 'ci-production' }, { noindex: false, banner: false, feed: true, sitemapLabs: true }],
    ['Cloudflare preview: preview chrome', CF_PREVIEW, { noindex: true, banner: true, feed: false, sitemapLabs: false }],
    ['Cloudflare production: production artifact', CF_PRODUCTION, { noindex: false, banner: false, feed: true, sitemapLabs: true }],
  ]) await t.test(name, async () => {
    const state = await fixture(); const result = await buildLabs({ ...state.options, env });
    assert.deepEqual(await shape(state.out), expected); assert.equal(result.production, !expected.noindex);
  });
});

test('CLI child process under a scrubbed realistic GitHub Actions pull_request environment', async (t) => {
  const run = async (extra) => {
    const state = await fixture();
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, ...GITHUB_PR, ...extra };
    const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build-labs.mjs'), '--content-dir', state.content, '--out-dir', state.out, '--sitemap', path.join(ROOT, 'sitemap.xml'), '--admin-dir', path.join(ROOT, 'labs/admin'), '--css-file', path.join(ROOT, 'labs/labs.css')], { env, encoding: 'utf8' });
    return { result, shape: result.status === 0 ? await shape(state.out) : null };
  };
  await t.test('without LABS_BUILD_ROLE the build is a preview (this is why CI must set the role)', async () => {
    const { result, shape: got } = await run({}); assert.equal(result.status, 0, result.stderr); assert.equal(got.noindex, true); assert.equal(got.feed, false);
  });
  await t.test('with LABS_BUILD_ROLE=ci-production the build is production-shaped', async () => {
    const { result, shape: got } = await run({ LABS_BUILD_ROLE: 'ci-production' }); assert.equal(result.status, 0, result.stderr); assert.deepEqual(got, { noindex: false, banner: false, feed: true, sitemapLabs: true });
  });
  await t.test('ci-production is refused when Cloudflare variables are present', async () => {
    const { result } = await run({ LABS_BUILD_ROLE: 'ci-production', CF_PAGES: '1', CF_PAGES_BRANCH: 'cms/labs/x' }); assert.notEqual(result.status, 0); assert.match(result.stderr, /only inside GitHub Actions/);
  });
});
