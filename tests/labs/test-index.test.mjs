import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));

// CI and docs run `node --test tests/labs/index.js` because directory arguments to `node --test`
// are interpreted differently across Node majors. That is only safe while index.js imports every
// test file, so a forgotten file fails loudly instead of silently not running.
test('tests/labs/index.js imports hermetic env first and every *.test.mjs file', async () => {
  const index = await readFile(path.join(DIR, 'index.js'), 'utf8');
  const imports = [...index.matchAll(/^import '\.\/([^']+)';$/gm)].map((match) => match[1]);
  assert.equal(imports[0], '_env.mjs');
  const files = (await readdir(DIR)).filter((name) => name.endsWith('.test.mjs')).sort();
  assert.deepEqual([...new Set(imports.filter((name) => name.endsWith('.test.mjs')))].sort(), files);
  assert.equal(imports.length, new Set(imports).size, 'duplicate import in index.js');
});

test('every test file that builds Labs content imports the hermetic environment', async () => {
  for (const name of (await readdir(DIR)).filter((file) => file.endsWith('.test.mjs'))) {
    const source = await readFile(path.join(DIR, name), 'utf8');
    if (/buildLabs|build-labs\.mjs|labs-ci-check\.mjs|labs-fetch-pr\.mjs/.test(source)) assert.match(source, /^import (?:\{[^}]*\} from )?'\.\/_env\.mjs';$/m, `${name} must import ./_env.mjs`);
  }
});
