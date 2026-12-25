import './_env.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, readFile, writeFile, readdir, stat, rm } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ANALYTICS_HTML, authorSchema, buildLabs, parseFrontMatter, validateFrontMatter, renderMarkdown } from '../../scripts/build-labs.mjs';
import { LABS_SCHEMA, CMS_FIELD_NAMES } from '../../scripts/labs-schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURES = path.join(ROOT, 'tests/fixtures/labs');
const SCRATCH = path.join(ROOT, 'tests/.tmp-labs');
await mkdir(SCRATCH, { recursive: true });
after(async () => rm(SCRATCH, { recursive: true, force: true }));

async function setup() {
  const root = await mkdtemp(path.join(SCRATCH, 'case-'));
  const content = path.join(root, 'content'); const out = path.join(root, 'public');
  await cp(FIXTURES, content, { recursive: true }); await mkdir(out);
  return { root, content, out, options: { contentDir: content, outDir: out, sitemap: path.join(ROOT, 'sitemap.xml'), adminDir: path.join(ROOT, 'labs/admin'), cssFile: path.join(ROOT, 'labs/labs.css') } };
}

async function files(root) {
  const result = [];
  async function walk(current) {
    for (const name of (await readdir(current)).sort()) {
      const full = path.join(current, name); const info = await stat(full);
      if (info.isDirectory()) await walk(full); else result.push(path.relative(root, full));
    }
  }
  await walk(root); return result;
}

async function manifest(root) {
  const entries = [];
  for (const name of await files(root)) entries.push(`${createHash('sha256').update(await readFile(path.join(root, name))).digest('hex')}  ${name}`);
  return entries.join('\n');
}

test('production includes only published content in pages, sitemap, feed, related and media', async () => {
  const fixture = await setup(); const result = await buildLabs(fixture.options);
  assert.deepEqual(result.published.map((item) => item.slug), ['long-form-stress', 'published-note']);
  const names = await files(path.join(fixture.out, 'labs'));
  assert(names.includes('published-note/index.html')); assert(names.includes('media/test.svg'));
  for (const slug of ['draft-note', 'review-note', 'unpublished-note']) assert(!names.some((name) => name.includes(slug)));
  const sitemap = await readFile(path.join(fixture.out, 'sitemap.xml'), 'utf8'); const feed = await readFile(path.join(fixture.out, 'labs/feed.xml'), 'utf8');
  assert.match(sitemap, /\/labs\/published-note\//); assert.match(feed, /\/labs\/published-note\//);
  for (const slug of ['draft-note', 'review-note', 'unpublished-note']) { assert(!sitemap.includes(slug)); assert(!feed.includes(slug)); }
  const page = await readFile(path.join(fixture.out, 'labs/published-note/index.html'), 'utf8');
  assert.match(page, /<nav class="toc"/); assert.match(page, /class="tok-/); assert.match(page, /width="32" height="32"/);
  assert(!page.includes('Draft fixture note')); assert(!page.includes('Review fixture note')); assert(!page.includes('Unpublished fixture note'));
  const alt = '<link rel="alternate" type="application/atom+xml" title="nCrypt Labs" href="/labs/feed.xml">';
  assert(page.includes(alt)); assert((await readFile(path.join(fixture.out, 'labs/index.html'), 'utf8')).includes(alt));
  assert(page.includes(ANALYTICS_HTML), 'published pages carry the analytics block exactly once'); assert.equal(page.split(ANALYTICS_HTML).length, 2);
  const bare = page.replace(ANALYTICS_HTML, '');   // everything else must still be script-free apart from JSON-LD
  assert.equal((bare.match(/<script/g) || []).length, 2); assert(!/<script(?! type="application\/ld\+json")/.test(bare));
  const jsonLd = [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
  assert.deepEqual(jsonLd.find((value) => value['@type'] === 'TechArticle')?.author, { '@type': 'Person', name: 'Test Author' });
});

test('author schema uses Organization for the trimmed default author and Person otherwise', () => {
  assert.deepEqual(authorSchema('nCrypt Labs'), { '@type': 'Organization', name: 'nCrypt Labs' });
  assert.deepEqual(authorSchema('Jane Example'), { '@type': 'Person', name: 'Jane Example' });
  assert.deepEqual(authorSchema(' nCrypt Labs '), { '@type': 'Organization', name: 'nCrypt Labs' });
  assert.deepEqual(authorSchema(''), { '@type': 'Person', name: '' });
});

test('long-form stress fixture qualifies hierarchy, metadata and bounded overflow', async () => {
  const fixture = await setup(); await buildLabs(fixture.options);
  const source = await readFile(path.join(fixture.content, 'long-form-stress.md'), 'utf8');
  assert(source.split(/\s+/).length >= 2500);
  const page = await readFile(path.join(fixture.out, 'labs/long-form-stress/index.html'), 'utf8');
  assert.match(page, /TEST FIXTURE – not the Labs article/); assert.match(page, /<nav class="toc"/);
  assert.match(page, /<h3 id="/); assert((page.match(/class="table-scroll"/g) || []).length >= 2);
  assert((page.match(/class="code-block"/g) || []).length >= 3); assert.match(page, /<figure><img[^>]+><figcaption>TEST FIXTURE image caption<\/figcaption><\/figure>/);
  assert.match(page, /datePublished":"2026-02-10"/); assert.match(page, /dateModified":"2026-02-12"/);
  const css = await readFile(path.join(fixture.out, 'labs/assets/labs.css'), 'utf8'); assert.match(css, /\.table-scroll[^}]*overflow-x:\s*auto/s); assert.match(css, /pre[^}]*overflow-x:\s*auto/s);
});

test('analytics block is on published pages only, never in preview builds, and reports to the right hosts', async () => {
  const fixture = await setup(); await buildLabs({ ...fixture.options, preview: true });
  for (const name of ['published-note', 'draft-note']) assert(!(await readFile(path.join(fixture.out, `labs/${name}/index.html`), 'utf8')).includes('trackers.js'));
  const trackers = await readFile(new URL('../../assets/trackers.js', import.meta.url), 'utf8'); new Function(trackers);
  assert.match(ANALYTICS_HTML, /src="\/assets\/trackers\.js"/);
  assert.match(trackers, /"https:\/\/stats\.ncrypt\.nz\/script\.js"/); assert.match(trackers, /"data-domains": "ncrypt\.nz"/);
  for (const host of ['app.visitortracking.com', 'www.clarity.ms', 'api.anychat.one']) assert(trackers.includes(host), host);
  assert(!(ANALYTICS_HTML + trackers).includes('do-not-track'), 'Do Not Track is deliberately not honoured');
  for (const name of ['read', 'scroll', 'outbound', 'copy']) assert.match(ANALYTICS_HTML, new RegExp(`trk\\("${name}"`));
  assert.match(trackers, /localStorage\.setItem\("nc_vid", id\)/); assert.match(trackers, /distinctId: id/);
  assert(!/location\.search|document\.cookie|\.search\b/.test(ANALYTICS_HTML + trackers), 'no query strings or cookies are read by our code');
  for (const script of ANALYTICS_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(script[1]);   // every inline script parses
  assert(!/(?:password|secret|api[_-]?key)/i.test(ANALYTICS_HTML));
});

test('preview renders every status with banner and noindex but keeps feed and sitemap published-only', async () => {
  const fixture = await setup(); const result = await buildLabs({ ...fixture.options, preview: true });
  assert.equal(result.visible.length, 6);
  for (const slug of ['published-note', 'long-form-stress', 'draft-note', 'review-note', 'unpublished-note', 'template-fixture']) {
    const html = await readFile(path.join(fixture.out, `labs/${slug}/index.html`), 'utf8');
    assert.match(html, /PREVIEW – not published/); assert.match(html, /<meta name="robots" content="noindex">/);
  }
  const statusCases = [
    ['published-note', /Published 2 January 2026/, true],
    ['draft-note', /Draft – not yet published; working date 4 January 2026/, false],
    ['review-note', /In review · working date 5 January 2026/, false],
    ['unpublished-note', /Unpublished · originally published 6 January 2026/, false],
  ];
  for (const [slug, label, published] of statusCases) {
    const html = await readFile(path.join(fixture.out, `labs/${slug}/index.html`), 'utf8');
    assert.match(html, label);
    assert.equal(html.includes('datePublished'), published, `${slug}: JSON-LD publication date`);
    assert.equal(html.includes('dateModified'), published, `${slug}: JSON-LD modified date`);
    assert.equal(html.includes('article:published_time'), published, `${slug}: OG publication date`);
    assert.equal(html.includes('article:modified_time'), published, `${slug}: OG modified date`);
    if (!published) assert.doesNotMatch(html.match(/<div class="byline">([\s\S]*?)<\/div>/)?.[1] || '', /\bPublished\b/);
  }
  const landing = await readFile(path.join(fixture.out, 'labs/index.html'), 'utf8');
  for (const label of [/Published 2 January 2026/, /Draft · 4 January 2026/, /In review · 5 January 2026/, /Unpublished · 6 January 2026/]) assert.match(landing, label);
  await assert.rejects(readFile(path.join(fixture.out, 'labs/feed.xml'), 'utf8'), /ENOENT/);
  assert(!landing.includes('rel="alternate"')); assert(!(await readFile(path.join(fixture.out, 'labs/published-note/index.html'), 'utf8')).includes('rel="alternate"'));
  const sitemap = await readFile(path.join(fixture.out, 'sitemap.xml'), 'utf8'); assert(!sitemap.includes('/labs/'));
});

test('preview is refused for main and production environments', async () => {
  for (const [key, value] of [['CF_PAGES_BRANCH', 'main'], ['GITHUB_REF_NAME', 'main'], ['LABS_ENV', 'production']]) {
    const fixture = await setup(); const old = process.env[key]; process.env[key] = value;
    try { await assert.rejects(buildLabs({ ...fixture.options, preview: true }), /refused/); } finally { if (old === undefined) delete process.env[key]; else process.env[key] = old; }
  }
});

test('unsafe HTML, schemes and missing image alt text are rejected with locations', () => {
  const context = { file: 'unsafe.md', links: [], registerImage: () => ({ url: '/labs/media/x.svg' }) };
  assert.throws(() => renderMarkdown('<script>alert(1)</script>', context), /unsafe\.md:1.*raw HTML/);
  assert.throws(() => renderMarkdown('[bad](javascript:alert(1))', context), /disallowed URL scheme/);
  assert.throws(() => renderMarkdown('![](media/x.svg)', context), /image alt/);
});

test('inline emphasis preserves technical markers and renders valid delimiters safely', () => {
  const context = { file: 'inline.md', links: [], registerImage: () => ({ url: '/labs/media/x.svg' }) };
  const source = [
    'snake_case_name and a_b and c_d stay literal &unsafe;',
    '',
    '*.exe and a lone * stay literal; so do _unfinished and **unfinished; then _x_ and **x** work.',
    '',
    '_x_ and *x* and **x** are emphasis.',
    '',
    '[**strong and *emphasis***](https://example.com/?a=1&b=2)',
  ].join('\n');
  const { html } = renderMarkdown(source, context);

  assert.match(html, /<p>snake_case_name and a_b and c_d stay literal &amp;unsafe;<\/p>/);
  assert.match(html, /<p>\*\.exe and a lone \* stay literal; so do _unfinished and \*\*unfinished; then <em>x<\/em> and <strong>x<\/strong> work\.<\/p>/);
  assert.match(html, /<p><em>x<\/em> and <em>x<\/em> and <strong>x<\/strong> are emphasis\.<\/p>/);
  assert.match(html, /<a href="https:\/\/example\.com\/\?a=1&amp;b=2" rel="noopener noreferrer"><strong>strong and <em>emphasis<\/em><\/strong><\/a>/);
  assert(!html.includes('&unsafe;'));
  assert(!html.includes('href="https://example.com/?a=1&b=2"'));
});

test('front matter rejects invalid slugs, dates, categories, statuses and unknown fields', () => {
  const base = { title: 'T', slug: 'valid-note', description: 'D', date: '2026-02-01', category: 'Security', tags: [], status: 'draft' };
  const cases = [
    [{ ...base, slug: 'Bad Slug' }, /slug/], [{ ...base, date: '2026-02-30' }, /date/],
    [{ ...base, category: 'Other' }, /category/], [{ ...base, status: 'ready' }, /status/],
  ];
  for (const [value, expected] of cases) assert.throws(() => validateFrontMatter(value, 'case.md', `${value.slug}.md`), expected);
  assert.throws(() => parseFrontMatter('---\ntitle: T\nsurprise: no\n---\n'), /unknown field/);
});

test('invalid fixture files fail through the full build boundary', async () => {
  for (const [name, expected] of [['unsafe-html.md', /raw HTML/], ['bad-date.md', /valid YYYY-MM-DD/]]) {
    const fixture = await setup(); await cp(path.join(fixture.content, 'invalid', name), path.join(fixture.content, name));
    await assert.rejects(buildLabs(fixture.options), expected);
  }
});

test('broken internal links, including links to drafts, fail the build', async () => {
  for (const target of ['draft-note', 'missing-note']) {
    const fixture = await setup(); const file = path.join(fixture.content, 'published-note.md');
    await writeFile(file, `${await readFile(file, 'utf8')}\n[broken](/labs/${target}/)\n`);
    await assert.rejects(buildLabs(fixture.options), /does not resolve to a published article/);
  }
});

test('missing media and slug URL collisions are rejected', async () => {
  const fixture = await setup(); const file = path.join(fixture.content, 'published-note.md');
  await writeFile(file, (await readFile(file, 'utf8')).replace('media/test.svg', 'media/missing.svg'));
  await assert.rejects(buildLabs(fixture.options), /file does not exist/);
  assert.throws(() => validateFrontMatter({ title: 'T', slug: 'admin', description: 'D', date: '2026-01-01', category: 'AI', tags: [], status: 'draft' }, 'admin.md', 'admin.md'), /reserved/);
});

test('schema and CMS field names, categories, statuses and slug pattern stay in sync', async () => {
  const config = await readFile(path.join(ROOT, 'labs/admin/config.yml'), 'utf8');
  const names = [...config.matchAll(/^\s*-\s*\{name:\s*([a-z_]+)/gm)].map((match) => match[1]);
  assert.deepEqual(names, CMS_FIELD_NAMES);
  assert(config.includes(`pattern: ['${LABS_SCHEMA.slugPattern}'`));
  assert(config.includes(`options: [${LABS_SCHEMA.categories.join(', ')}]`));
  assert(config.includes(`options: [${LABS_SCHEMA.statuses.join(', ')}]`));
  assert.match(config, /slug: "\{\{fields\.slug\}\}"/);
  assert.match(config, /identifier_field: title/);
  assert.match(config, /omit_empty_optional_fields: true/);
});

test('two builds are byte-identical and Labs output has no stray source files', async () => {
  const fixture = await setup(); await buildLabs(fixture.options); const first = await manifest(fixture.out);
  await buildLabs(fixture.options); const second = await manifest(fixture.out); assert.equal(first, second);
  const names = await files(path.join(fixture.out, 'labs'));
  assert.deepEqual(names, ['admin/config.yml', 'admin/index.html', 'assets/labs.css', 'feed.xml', 'index.html', 'long-form-stress/index.html', 'media/test.svg', 'published-note/index.html']);
  assert(!names.some((name) => /(^|\/)(content|scripts|tests|docs)(\/|$)|\.mjs$|\.md$/.test(name)));
});

test('generator leaves non-Labs files byte-identical apart from the copied sitemap', async () => {
  const fixture = await setup();
  await writeFile(path.join(fixture.out, 'index.html'), 'homepage sentinel\n');
  await mkdir(path.join(fixture.out, 'assets')); await writeFile(path.join(fixture.out, 'assets/site.js'), 'asset sentinel\n');
  const before = await manifest(fixture.out); await buildLabs(fixture.options); const afterFiles = await files(fixture.out);
  assert.equal(await readFile(path.join(fixture.out, 'index.html'), 'utf8'), 'homepage sentinel\n');
  assert.equal(await readFile(path.join(fixture.out, 'assets/site.js'), 'utf8'), 'asset sentinel\n');
  assert(before.includes('index.html')); assert(afterFiles.includes('index.html'));
});

test('generated HTML has balanced structural tags and public articles have only JSON-LD scripts', async () => {
  const fixture = await setup(); await buildLabs(fixture.options);
  for (const name of (await files(path.join(fixture.out, 'labs'))).filter((item) => item.endsWith('.html') && !item.startsWith('admin/'))) {
    const html = await readFile(path.join(fixture.out, 'labs', name), 'utf8');
    for (const tag of ['html', 'head', 'body', 'main', 'article']) {
      const opens = (html.match(new RegExp(`<${tag}(?:\\s|>)`, 'g')) || []).length; const closes = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      if (tag === 'article' && name === 'index.html') continue;
      assert.equal(opens, closes, `${name}: ${tag}`);
    }
    for (const match of html.replace(ANALYTICS_HTML, '').matchAll(/<script(?:\s+[^>]*)?>/g)) assert.match(match[0], /type="application\/ld\+json"/);
  }
});
