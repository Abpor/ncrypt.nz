import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLabs } from '../../scripts/build-labs.mjs';
import { copyCommittedArticle } from './_article-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-labs');

function cssBlocks(css) {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim(), declarations: match[2] }));
}

test('shared typography tokens and heading safety rules agree across the site and Labs', async () => {
  const shared = await readFile(path.join(ROOT, 'assets/typography.css'), 'utf8');
  const labs = await readFile(path.join(ROOT, 'labs/labs.css'), 'utf8');
  const tokenNames = [
    'type-font-display', 'type-font-body', 'type-font-mono',
    'type-size-display', 'type-size-editorial', 'type-size-h2', 'type-size-h3',
    'type-size-h4', 'type-size-h5', 'type-size-h6',
    'type-leading-display', 'type-leading-editorial', 'type-leading-heading',
    'type-leading-body', 'type-tracking-display', 'type-tracking-heading',
    'type-prose-measure',
  ];
  for (const name of tokenNames) {
    const pattern = new RegExp(`--${name}:\\s*([^;]+);`);
    const sharedValue = shared.match(pattern)?.[1].trim();
    const labsValue = labs.match(pattern)?.[1].trim();
    assert(sharedValue, `shared token --${name} is present`);
    assert.equal(labsValue, sharedValue, `Labs agrees on --${name}`);
  }
  for (const name of ['type-leading-display', 'type-leading-editorial', 'type-leading-heading']) {
    const value = Number(shared.match(new RegExp(`--${name}:\\s*([\\d.]+)`))?.[1]);
    assert(value >= 1.1, `--${name} must be at least 1.1, got ${value}`);
  }

  for (const [label, css] of [['shared', shared], ['Labs', labs]]) {
    const headingBlocks = cssBlocks(css).filter(({ selector }) => /(^|[\s,.>+~])h[1-6](?:$|[\s,.#:[>+~])/.test(selector));
    assert(headingBlocks.length > 0, `${label} has heading rules`);
    for (const { selector, declarations } of headingBlocks) {
      assert.doesNotMatch(declarations, /overflow\s*:\s*hidden/i, `${label}: ${selector}`);
      assert.doesNotMatch(declarations, /word-break\s*:\s*break-all/i, `${label}: ${selector}`);
      assert.doesNotMatch(declarations, /overflow-wrap\s*:\s*anywhere/i, `${label}: ${selector}`);
    }
    assert.match(css, /overflow-wrap:\s*break-word/);
    assert.match(css, /word-break:\s*normal/);
    assert.match(css, /text-wrap:\s*balance/);
  }

  const staticPages = [
    'index.html', '404.html', 'creatorops/index.html', 'crossborder/index.html',
    'crossborder/how-it-works/index.html', 'crossborder/security/index.html',
    'lithotraq/index.html', 'policyproof/index.html', 'tools/index.html',
  ];
  for (const page of staticPages) {
    const html = await readFile(path.join(ROOT, page), 'utf8');
    assert.match(html, /<link rel="stylesheet" href="\/assets\/typography\.css"/i, page);
    assert(html.lastIndexOf('/assets/typography.css') > html.lastIndexOf('</style>'), `${page}: shared CSS follows inline CSS`);
    for (const style of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
      const headingBlocks = cssBlocks(style[1]).filter(({ selector }) => /(^|[\s,.>+~])h[1-6](?:$|[\s,.#:[>+~])/.test(selector));
      for (const { selector, declarations } of headingBlocks) {
        assert.doesNotMatch(declarations, /overflow\s*:\s*hidden/i, `${page}: ${selector}`);
        assert.doesNotMatch(declarations, /word-break\s*:\s*break-all/i, `${page}: ${selector}`);
        assert.doesNotMatch(declarations, /overflow-wrap\s*:\s*anywhere/i, `${page}: ${selector}`);
      }
    }
  }

  const measure = Number(labs.match(/--article-title-measure:\s*([\d.]+)rem/)?.[1]);
  assert(measure >= 52, `article title measure must be at least 52rem, got ${measure}`);
  assert.match(labs, /\.article-header\s*\{[^{}]*max-width:\s*var\(--article-title-measure\)/s);
  assert.match(labs, /@media\s*\(max-width:\s*720px\)/);

  await mkdir(SCRATCH, { recursive: true });
  const root = await mkdtemp(path.join(SCRATCH, 'typography-'));
  const content = path.join(root, 'content'); const out = path.join(root, 'public');
  try {
    await copyCommittedArticle(content);
    await cp(path.join(ROOT, 'tests/fixtures/labs/long-form-stress.md'), path.join(content, 'long-form-stress.md'));
    await cp(path.join(ROOT, 'tests/fixtures/labs/published-note.md'), path.join(content, 'published-note.md'));
    await cp(path.join(ROOT, 'tests/fixtures/labs/media/test.svg'), path.join(content, 'media/test.svg'));
    await mkdir(out);
    await buildLabs({ contentDir: content, outDir: out, sitemap: path.join(ROOT, 'sitemap.xml'), adminDir: path.join(ROOT, 'labs/admin'), cssFile: path.join(ROOT, 'labs/labs.css'), preview: true });
    const cases = [
      ['sandbox-windows-games-linux', 'How to Sandbox Windows Games on Linux: ClamAV, Proton and Bubblewrap'],
      ['long-form-stress', '[TEST FIXTURE] Building a Reproducible Offline Release Archive'],
    ];
    for (const [slug, title] of cases) {
      const html = await readFile(path.join(out, `labs/${slug}/index.html`), 'utf8');
      assert.match(html, /<link rel="stylesheet" href="\/labs\/assets\/labs\.css">/);
      const headings = [...html.matchAll(/<h1>([\s\S]*?)<\/h1>/g)];
      assert.equal(headings.length, 1, `${slug}: one generated h1`);
      assert.equal(headings[0][1], title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'));
      assert.doesNotMatch(headings[0][1], /<br\b|&shy;|\u00ad/i);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
