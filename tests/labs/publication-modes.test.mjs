import { BUILD_ENV_NAMES } from './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANALYTICS_HTML, buildLabs, renderMarkdown } from '../../scripts/build-labs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-labs');
await mkdir(SCRATCH, { recursive: true });

function article(status = 'published', extra = '') {
  return `---\ntitle: State fixture\nslug: state-fixture\ndescription: Lifecycle fixture for publication mode tests.\ndate: 2026-01-01\nauthor: Test Author\ncategory: Reliability\ntags: [build-test]\nstatus: ${status}\n${extra}---\n\nIntro.\n\n## One\n\nText.\n\n## Two\n\nText.\n\n## Three\n\nText.\n`;
}

async function setup(source = article()) {
  const root = await mkdtemp(path.join(SCRATCH, 'modes-')); const content = path.join(root, 'content'); const out = path.join(root, 'public');
  await mkdir(path.join(content, 'media'), { recursive: true }); await mkdir(out); await writeFile(path.join(content, 'state-fixture.md'), source);
  return { root, content, out, options: { contentDir: content, outDir: out, sitemap: path.join(ROOT, 'sitemap.xml'), adminDir: path.join(ROOT, 'labs/admin'), cssFile: path.join(ROOT, 'labs/labs.css') } };
}

async function withEnv(values, action) {
  const names = BUILD_ENV_NAMES; const old = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  for (const name of names) delete process.env[name]; for (const [name, value] of Object.entries(values)) process.env[name] = value;
  try { return await action(); } finally { for (const name of names) { if (old[name] === undefined) delete process.env[name]; else process.env[name] = old[name]; } }
}

test('published article on a non-main branch is visible but noindexed and excluded from discovery files', async () => {
  const fixture = await setup();
  const result = await withEnv({ CF_PAGES_BRANCH: 'cms/labs/state-fixture' }, () => buildLabs(fixture.options));
  assert(result.branchBuild); assert(!result.production);
  const html = await readFile(path.join(fixture.out, 'labs/state-fixture/index.html'), 'utf8');
  assert.match(html, /PREVIEW – not published/); assert.match(html, /meta name="robots" content="noindex"/);
  assert.match(html, /Published 1 January 2026/); assert.match(html, /datePublished/); assert.match(html, /article:published_time/);
  await assert.rejects(readFile(path.join(fixture.out, 'labs/feed.xml'), 'utf8'), /ENOENT/);
  assert(!(await readFile(path.join(fixture.out, 'sitemap.xml'), 'utf8')).includes('/labs/'));
});

test('branch builds hide non-published states unless LABS_PREVIEW=1', async () => {
  const fixture = await setup(article('review'));
  await withEnv({ BRANCH: 'feature/review' }, () => buildLabs(fixture.options));
  await assert.rejects(readFile(path.join(fixture.out, 'labs/state-fixture/index.html'), 'utf8'), /ENOENT/);
  await withEnv({ BRANCH: 'feature/review', LABS_PREVIEW: '1' }, () => buildLabs(fixture.options));
  assert.match(await readFile(path.join(fixture.out, 'labs/state-fixture/index.html'), 'utf8'), /PREVIEW – not published/);
  for (const values of [{ CF_PAGES_BRANCH: 'main', LABS_PREVIEW: '1' }, { GITHUB_REF_NAME: 'main', LABS_PREVIEW: '1' }, { LABS_ENV: 'production', LABS_PREVIEW: '1' }]) {
    await assert.rejects(withEnv(values, () => buildLabs(fixture.options)), /refused/);
  }
});

test('full editorial state transition keeps every non-published state out of production', async () => {
  const fixture = await setup(article('draft')); const file = path.join(fixture.content, 'state-fixture.md');
  await withEnv({ HEAD_BRANCH: 'cms/labs/state-fixture', LABS_PREVIEW: '1' }, () => buildLabs(fixture.options));
  assert.match(await readFile(path.join(fixture.out, 'labs/index.html'), 'utf8'), /class="status">draft/);
  await writeFile(file, article('review')); await withEnv({ HEAD_BRANCH: 'cms/labs/state-fixture', LABS_PREVIEW: '1' }, () => buildLabs(fixture.options));
  assert.match(await readFile(path.join(fixture.out, 'labs/index.html'), 'utf8'), /class="status">review/);
  await writeFile(file, article('published')); await withEnv({ HEAD_BRANCH: 'cms/labs/state-fixture' }, () => buildLabs(fixture.options));
  assert.match(await readFile(path.join(fixture.out, 'labs/state-fixture/index.html'), 'utf8'), /noindex/);
  await writeFile(file, article('draft'));
  await withEnv({}, () => assert.rejects(buildLabs({ ...fixture.options, expectPublished: ['state-fixture'] }), /expected published/));
  await assert.rejects(readFile(path.join(fixture.out, 'labs/state-fixture/index.html'), 'utf8'), /ENOENT/);
  await writeFile(file, article('published')); await withEnv({}, () => buildLabs(fixture.options));
  assert((await readFile(path.join(fixture.out, 'labs/feed.xml'), 'utf8')).includes('state-fixture'));
  await writeFile(file, article('published', 'updated: 2026-02-03\n')); await withEnv({}, () => buildLabs(fixture.options));
  assert.match(await readFile(path.join(fixture.out, 'sitemap.xml'), 'utf8'), /<lastmod>2026-02-03<\/lastmod>/);
  await writeFile(file, article('unpublished')); await withEnv({}, () => buildLabs(fixture.options));
  for (const name of ['sitemap.xml', 'labs/feed.xml', 'labs/index.html']) assert(!(await readFile(path.join(fixture.out, name), 'utf8')).includes('state-fixture'));
  await writeFile(file, article('published')); await withEnv({}, () => buildLabs(fixture.options));
  assert(await readFile(path.join(fixture.out, 'labs/state-fixture/index.html'), 'utf8'));
});

test('invalid media paths, extensions and escaping symlinks fail; SVG stays img-only', async () => {
  for (const target of ['media/missing.svg', '../escape.svg', '/absolute.svg', 'media/file.exe']) {
    const fixture = await setup(article().replace('Intro.', `![Test image](${target})`));
    await assert.rejects(buildLabs(fixture.options), /does not exist|directly under|unsupported image extension/);
  }
  const symlinkFixture = await setup(article().replace('Intro.', '![Test image](media/link.svg)'));
  const outside = path.join(symlinkFixture.root, 'outside.svg'); await writeFile(outside, '<svg xmlns="http://www.w3.org/2000/svg"/>'); await symlink(outside, path.join(symlinkFixture.content, 'media/link.svg'));
  await assert.rejects(buildLabs(symlinkFixture.options), /must be a regular file|media symlink path escapes/);

  const valid = await setup(article().replace('Intro.', '![Test image](media/test.svg "Caption")'));
  await writeFile(path.join(valid.content, 'media/test.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
  await buildLabs(valid.options); const html = await readFile(path.join(valid.out, 'labs/state-fixture/index.html'), 'utf8');
  assert.match(html, /<img src="\/labs\/media\/test\.svg"/); assert(!html.includes('<svg')); assert(!html.includes('<script>alert'));
});

test('injection variants are escaped or rejected, including encoded URL tricks', async () => {
  const ctx = { file: 'injection.md', links: [], registerImage: () => ({ url: '/labs/media/x.svg' }) };
  for (const value of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<svg onload=alert(1)>']) assert.throws(() => renderMarkdown(value, ctx), /raw HTML/);
  for (const value of ['[x](javascript:alert(1))', '[x](data:text/html,bad)', '[x](java&#x73;cript:alert(1))']) assert.throws(() => renderMarkdown(value, ctx), /disallowed URL scheme|HTML entities/);
  const fixture = await setup(article().replace('title: State fixture', 'title: "<img onerror=alert(1)>"').replace('description: Lifecycle fixture for publication mode tests.', 'description: "Description <script>"'));
  await buildLabs(fixture.options); const html = await readFile(path.join(fixture.out, 'labs/state-fixture/index.html'), 'utf8');
  assert(!html.includes('<img onerror')); assert(!html.replace(ANALYTICS_HTML, '').includes('<script>')); assert(html.includes('&lt;img onerror=alert(1)&gt;'));
});

test('case and Unicode slug variants cannot bypass the filename and slug rules', async () => {
  for (const [filename, slug] of [['State-Fixture.md', 'State-Fixture'], ['café.md', 'café']]) {
    const fixture = await setup(); await rm(path.join(fixture.content, 'state-fixture.md'));
    await writeFile(path.join(fixture.content, filename), article().replace('slug: state-fixture', `slug: ${slug}`));
    await assert.rejects(buildLabs(fixture.options), /lowercase kebab-case/);
  }
});
