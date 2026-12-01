import './_env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontMatter, renderMarkdown } from '../../scripts/build-labs.mjs';

function context(file = 'qualification.md') {
  return { file, links: [], registerImage: () => ({ url: '/labs/media/test.svg', width: 32, height: 32 }) };
}

test('Sveltia-style YAML scalars, empty values, CRLF, lists and literal descriptions parse', () => {
  const sample = [
    '---', 'title: Plain title', 'slug: sample-note', "description: 'Single quoted ''value'''",
    'date: "2026-11-28"', 'updated:', 'author: nCrypt Labs', 'category: Gaming',
    'tags:', '  - "Linux"', "  - 'Security'", 'status: draft', 'cover_image:', 'cover_alt:', '---', '', 'Body', '',
  ].join('\r\n');
  const parsed = parseFrontMatter(sample, 'sveltia.md');
  assert.equal(parsed.data.description, "Single quoted 'value'");
  assert.deepEqual(parsed.data.tags, ['Linux', 'Security']);
  assert.equal(parsed.data.updated, '');
  assert.equal(parsed.body, 'Body\n');

  const literal = parseFrontMatter('---\ntitle: T\nslug: t\ndescription: |\n  First line\n  second line\ndate: 2026-01-01\ncategory: AI\ntags: []\nstatus: draft\n---\nBody\n', 'literal.md');
  assert.equal(literal.data.description, 'First line\nsecond line\n');
  assert.throws(() => parseFrontMatter('---\ntitle: |\n  no\n---\n', 'bad-block.md'), /supported only for description/);
  assert.throws(() => parseFrontMatter('---\ntitle: T\ntags:\n   - bad\n---\n', 'bad-indent.md'), /unexpected indentation/);
});

test('CommonMark escapes, hard and soft breaks, autolinks and Unicode round-trip', () => {
  const source = [
    'Escaped \\_ \\* \\# \\[ \\] \\( \\) \\| \\\\ \\` \\- \\. are literal.',
    'soft line',
    'hard spaces  ',
    'hard slash\\',
    'after break',
    '',
    '<https://example.com/a?x=1&y=2> and <mailto:hello@example.com>.',
    '',
    'Emoji 🧪, 中文, curly “quotes”, em dash —, and non-breaking space.',
    '',
    '## 中文', '## 中文',
  ].join('\n');
  const result = renderMarkdown(source, context());
  assert.match(result.html, /Escaped _ \* # \[ \] \( \) \| \\ ` - \. are literal/);
  assert.match(result.html, /soft line hard spaces<br>hard slash<br>after break/);
  assert.match(result.html, /href="https:\/\/example\.com\/a\?x=1&amp;y=2" rel="noopener noreferrer"/);
  assert.match(result.html, /Emoji 🧪, 中文, curly “quotes”, em dash —, and non-breaking space/);
  assert.match(result.html, /id="中文"/); assert.match(result.html, /id="中文-2"/);
});

test('nested mixed lists, ordered starts, robust tables and flexible fences render', () => {
  const source = [
    '3. Third',
    '  - child',
    '    1. nested ordered',
    '4. Fourth',
    '',
    '| Left | Centre | Code |',
    '| :--- | :---: | ---: |',
    '| a \\| b | middle | `x|y` |',
    '',
    '~~~powershell title="demo"',
    'Write-Output "<safe>"',
    '~~~~',
    '',
    '```unknown extra words',
    '<script>alert(1)</script>',
    '```',
  ].join('\n');
  const result = renderMarkdown(source, context());
  assert.match(result.html, /<ol start="3"><li>Third<ul><li>child<ol><li>nested ordered<\/li><\/ol><\/li><\/ul><\/li><li>Fourth<\/li><\/ol>/);
  assert.match(result.html, /a \| b/); assert.match(result.html, /<code>x\|y<\/code>/);
  assert.match(result.html, /text-align:center/); assert.match(result.html, /text-align:right/);
  assert.match(result.html, /class="language-powershell"/); assert.match(result.html, /class="language-unknown"/);
  assert.match(result.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('unsupported structures fail with file and line instead of being silently changed', () => {
  assert.throws(() => renderMarkdown('[label][ref]\n\n[ref]: https://example.com', context('refs.md')), /refs\.md:1.*reference-style/);
  assert.throws(() => renderMarkdown('- item\n\n  second paragraph', context('list.md')), /list\.md:3.*multi-paragraph/);
  assert.throws(() => renderMarkdown('- item\n  ```bash\n  true\n  ```', context('list-fence.md')), /list-fence\.md:2.*indented fenced/);
  assert.throws(() => renderMarkdown('```\nno label\n```', context('fence.md')), /fence\.md:1.*language label/);
  assert.throws(() => renderMarkdown('##### Too deep', context('heading.md')), /heading\.md:1.*h2–h4/);
});

test('fuzzed markup either renders safely or fails with a located error', () => {
  let seed = 0x51f15e;
  const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed; };
  const alphabet = '<>&"\'`[]()_*\\|# abcdefghijklmnopqrstuvwxyz0123456789';
  for (let sample = 0; sample < 400; sample += 1) {
    let input = ''; const length = 12 + (next() % 100);
    for (let i = 0; i < length; i += 1) input += alphabet[next() % alphabet.length];
    try {
      const { html } = renderMarkdown(input, context(`fuzz-${sample}.md`));
      assert(!/<script\b/i.test(html)); assert(!/\bonerror\s*=/i.test(html)); assert(!/href="\s*(?:javascript|data):/i.test(html));
    } catch (error) {
      assert.match(error.message, new RegExp(`fuzz-${sample}\\.md:\\d+`));
    }
  }
});
