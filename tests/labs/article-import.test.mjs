import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLabs, parseFrontMatter } from '../../scripts/build-labs.mjs';
import { checkArtifact } from '../../scripts/labs-ci-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-labs');
const SLUG = 'sandbox-windows-games-linux';
await mkdir(SCRATCH, { recursive: true });

function options(contentDir, outDir) {
  return { contentDir, outDir, sitemap: path.join(ROOT, 'sitemap.xml'), adminDir: path.join(ROOT, 'labs/admin'), cssFile: path.join(ROOT, 'labs/labs.css') };
}

function cleanEnv(extra = {}) {
  return { ...process.env, CF_PAGES_BRANCH: '', GITHUB_REF_NAME: '', BRANCH: '', HEAD_BRANCH: '', LABS_PREVIEW: '', LABS_ENV: '', ...extra };
}

function decodeHtml(value) {
  return value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&').replaceAll('&nbsp;', '\u00a0');
}

function words(value) {
  return value.normalize('NFKC').match(/[\p{L}\p{N}]+(?:[._'-][\p{L}\p{N}]+)*/gu) || [];
}

function markdownVisibleText(body) {
  let fenced = false;
  return body.split('\n').map((line) => {
    if (/^(```|~~~)/.test(line)) { fenced = !fenced; return ''; }
    if (fenced) return line;
    if (!fenced && /^\s*\|?\s*:?-{3,}:?(?:\s*\|\s*:?-{3,}:?)+\s*\|?\s*$/.test(line)) return '';
    if (!fenced && /^\s*(?:---+|\*\*\*+)\s*$/.test(line)) return '';
    if (!fenced) line = line.replace(/^#{2,4}\s+/, '').replace(/^\s*(?:[-+*]|\d+\.)\s+/, '');
    return line.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/ {2}$|\\$/g, '');
  }).join('\n');
}

test('committed published article renders in production with current-source fidelity and metadata', async () => {
  const root = await mkdtemp(path.join(SCRATCH, 'real-published-')); const out = path.join(root, 'public'); await mkdir(out);
  const content = path.join(ROOT, 'content/labs'); const articleFile = path.join(content, `${SLUG}.md`); const source = await readFile(articleFile, 'utf8');
  const parsed = parseFrontMatter(source, articleFile);
  const result = await buildLabs({ ...options(content, out), env: cleanEnv(), expectPublished: [SLUG] });
  assert.equal(result.articles.length, 1); assert.equal(result.articles[0].status, 'published'); assert.equal(result.published.length, 1);
  const article = result.published.find((item) => item.slug === SLUG); assert(article);
  assert(article.readingTime >= 8 && article.readingTime <= 20, `reading time ${article.readingTime}`);

  const html = await readFile(path.join(out, `labs/${SLUG}/index.html`), 'utf8');
  assert.equal((html.match(/<h1(?:\s|>)/g) || []).length, 1); assert.match(html, /<nav class="toc"/);
  for (const label of [...parsed.body.matchAll(/^(?:```|~~~)([A-Za-z0-9_-]+)/gm)].map((match) => match[1])) assert.match(html, new RegExp(`<div class="code-label">${label}</div>`));
  const tableCount = (parsed.body.match(/^\|.*\|\n\|\s*:?-{3,}/gm) || []).length;
  assert.equal((html.match(/class="table-scroll"/g) || []).length, tableCount);
  const proseForLinks = html.match(/<div class="prose">([\s\S]*?)<\/div><\/article>/)?.[1] || '';
  for (const match of proseForLinks.matchAll(/<a href="(https?:[^"#]+)"([^>]*)>/g)) assert.match(match[2], /rel="noopener noreferrer"/);
  for (const url of new Set(parsed.body.match(/https?:\/\/[^)\s]+/g) || [])) assert(html.includes(url.replaceAll('&', '&amp;')), `missing URL ${url}`);
  assert.match(html, /<link rel="canonical" href="https:\/\/ncrypt\.nz\/labs\/sandbox-windows-games-linux\/">/);
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.match(html, /<meta property="article:published_time" content="2026-12-02">/);
  assert.doesNotMatch(html, /noindex|PREVIEW – not published/);
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 2); assert(scripts.every((script) => /type="application\/ld\+json"/.test(script[0])));
  const jsonLd = scripts.map((script) => JSON.parse(script[1]));
  assert.deepEqual(jsonLd.map((value) => value['@type']).sort(), ['BreadcrumbList', 'TechArticle']);
  assert.deepEqual(jsonLd.find((value) => value['@type'] === 'TechArticle')?.author, { '@type': 'Organization', name: 'nCrypt Labs' });
  // Related-article selection is covered by build-labs.test.mjs; one published article has no related block.
  assert.doesNotMatch(html, /class="related"|Related field notes/);

  const landing = await readFile(path.join(out, 'labs/index.html'), 'utf8');
  assert.match(landing, new RegExp(`<a href="/labs/${SLUG}/">How to Sandbox Windows Games on Linux`));
  assert.match(landing, /<p class="eyebrow">Gaming · \d+ min read<\/p>/); assert.doesNotMatch(landing, /Field notes are being prepared/);
  const sitemap = await readFile(path.join(out, 'sitemap.xml'), 'utf8'); const feed = await readFile(path.join(out, 'labs/feed.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/ncrypt\.nz\/labs\/<\/loc>/);
  assert.match(sitemap, new RegExp(`<loc>https://ncrypt.nz/labs/${SLUG}/</loc>\\s*<lastmod>2026-12-02</lastmod>`));
  assert.equal((feed.match(/<entry>/g) || []).length, 1); assert.match(feed, new RegExp(`<id>https://ncrypt.nz/labs/${SLUG}/</id>`));
  assert.match(feed, /<published>2026-12-02T00:00:00Z<\/published>/);

  const prose = html.match(/<div class="prose">([\s\S]*?)<\/div><\/article>/)?.[1]; assert(prose);
  assert(!/<script\b|<img\s+onerror|<svg\s+onload/i.test(prose));
  const withoutLabels = prose.replace(/<div class="code-label">[\s\S]*?<\/div>/g, '');
  const renderedWords = words(decodeHtml(withoutLabels.replace(/<[^>]+>/g, ' ')));
  const sourceWords = words(markdownVisibleText(parsed.body));
  assert.deepEqual(renderedWords, sourceWords);

  const cliOut = path.join(root, 'cli-public');
  const cli = spawnSync(process.execPath, ['scripts/build-labs.mjs', '--content-dir', content, '--out-dir', cliOut, '--expect-published', SLUG], { cwd: ROOT, env: cleanEnv(), encoding: 'utf8' });
  if (cli.error?.code === 'EPERM') await buildLabs({ ...options(content, cliOut), expectPublished: [SLUG] });
  else assert.equal(cli.status, 0, cli.stderr);
  assert((await readdir(path.join(cliOut, 'labs'))).includes(SLUG));
});

test('temporary non-published copies stay private in production and explicit in preview', async (t) => {
  const labels = {
    draft: 'Draft – not yet published; working date 2 December 2026',
    review: 'In review · working date 2 December 2026',
    unpublished: 'Unpublished · originally published 2 December 2026',
  };
  for (const [status, label] of Object.entries(labels)) await t.test(status, async () => {
    const root = await mkdtemp(path.join(SCRATCH, `real-${status}-`)); const content = path.join(root, 'content'); const out = path.join(root, 'public');
    await cp(path.join(ROOT, 'content/labs'), content, { recursive: true }); await mkdir(out);
    for (const name of ['index.html', '404.html', 'robots.txt']) await writeFile(path.join(out, name), `${name}\n`);
    const articleFile = path.join(content, `${SLUG}.md`); const source = await readFile(articleFile, 'utf8');
    await writeFile(articleFile, source.replace('status: published', `status: ${status}`));
    const result = await buildLabs({ ...options(content, out), env: cleanEnv() });
    assert.equal(result.published.length, 0); assert.equal(result.articles[0].status, status);
    const landing = await readFile(path.join(out, 'labs/index.html'), 'utf8'); const sitemap = await readFile(path.join(out, 'sitemap.xml'), 'utf8'); const feed = await readFile(path.join(out, 'labs/feed.xml'), 'utf8');
    assert.match(landing, /Field notes are being prepared/); assert(!landing.includes(SLUG)); assert(!sitemap.includes(SLUG)); assert(!feed.includes(SLUG));
    assert.doesNotMatch(`${landing}\n${sitemap}\n${feed}`, /class="related"|Related field notes/);
    await assert.rejects(readFile(path.join(out, `labs/${SLUG}/index.html`), 'utf8'), /ENOENT/);
    assert.deepEqual(await checkArtifact({ publicDir: out, contentDir: content }), []);

    const cliOut = path.join(root, 'cli-public');
    const cli = spawnSync(process.execPath, ['scripts/build-labs.mjs', '--content-dir', content, '--out-dir', cliOut, '--expect-published', SLUG], { cwd: ROOT, env: cleanEnv(), encoding: 'utf8' });
    if (cli.error?.code === 'EPERM') await assert.rejects(buildLabs({ ...options(content, cliOut), expectPublished: [SLUG] }), /expected published article is not rendered/);
    else { assert.notEqual(cli.status, 0); assert.match(cli.stderr, /expected published article is not rendered/); }

    const previewOut = path.join(root, 'preview'); await mkdir(previewOut);
    await buildLabs({ ...options(content, previewOut), env: cleanEnv(), preview: true });
    const previewLanding = await readFile(path.join(previewOut, 'labs/index.html'), 'utf8');
    const previewArticle = await readFile(path.join(previewOut, `labs/${SLUG}/index.html`), 'utf8');
    assert.match(previewLanding, new RegExp(`class="status">${status}<`));
    assert.match(previewArticle, /PREVIEW – not published/); assert.match(previewArticle, /<meta name="robots" content="noindex">/);
    assert(previewArticle.includes(label), `${status}: missing status label`); assert.doesNotMatch(previewArticle, />Published(?:\s|<)/);
  });
});

test('empty-state page is exercised with an actually empty temporary content directory', async () => {
  const root = await mkdtemp(path.join(SCRATCH, 'empty-')); const content = path.join(root, 'content'); const out = path.join(root, 'public');
  await mkdir(path.join(content, 'media'), { recursive: true }); await mkdir(out);
  await buildLabs(options(content, out));
  const html = await readFile(path.join(out, 'labs/index.html'), 'utf8'); assert.match(html, /No Labs articles have been published yet/);
});
