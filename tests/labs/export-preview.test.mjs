import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLabs } from '../../scripts/build-labs.mjs';
import { copyCommittedArticle } from './_article-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('write a complete browser-ready Labs preview export', { skip: !process.env.LABS_EXPORT_DIR }, async () => {
  const exportDir = path.resolve(process.env.LABS_EXPORT_DIR); const scratchRoot = path.join(ROOT, 'tests/.tmp-labs'); let scratch;
  try {
    await mkdir(scratchRoot, { recursive: true }); scratch = await mkdtemp(path.join(scratchRoot, 'export-')); const content = path.join(scratch, 'content');
    await copyCommittedArticle(content);
    const fixtureNames = (await readdir(path.join(ROOT, 'tests/fixtures/labs'))).filter((name) => name.endsWith('.md'));
    for (const name of fixtureNames) await cp(path.join(ROOT, 'tests/fixtures/labs', name), path.join(content, name));
    await cp(path.join(ROOT, 'tests/fixtures/labs/media'), path.join(content, 'media'), { recursive: true, force: true });
    await mkdir(exportDir, { recursive: true }); await cp(path.join(ROOT, 'index.html'), path.join(exportDir, 'index.html')); await cp(path.join(ROOT, 'assets'), path.join(exportDir, 'assets'), { recursive: true });
    const old = Object.fromEntries(['CF_PAGES_BRANCH', 'GITHUB_REF_NAME', 'BRANCH', 'HEAD_BRANCH', 'LABS_ENV'].map((name) => [name, process.env[name]]));
    for (const name of Object.keys(old)) delete process.env[name];
    try {
      await buildLabs({ contentDir: content, outDir: exportDir, sitemap: path.join(ROOT, 'sitemap.xml'), adminDir: path.join(ROOT, 'labs/admin'), cssFile: path.join(ROOT, 'labs/labs.css'), preview: true });
    } finally {
      for (const [name, value] of Object.entries(old)) if (value !== undefined) process.env[name] = value;
    }
    for (const relative of ['index.html', 'assets/site.js', 'labs/index.html', 'labs/assets/labs.css', 'labs/sandbox-windows-games-linux/index.html', 'labs/long-form-stress/index.html']) assert(await readFile(path.join(exportDir, relative)));
    const real = await readFile(path.join(exportDir, 'labs/sandbox-windows-games-linux/index.html'), 'utf8'); assert.match(real, /PREVIEW – not published/); assert.match(real, /How to Sandbox Windows Games/);
  } finally {
    if (scratch) await rm(scratch, { recursive: true, force: true });
  }
});
