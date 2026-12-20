import './_env.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkArtifact, checkPullRequest, sanitiseAnnotation } from '../../scripts/labs-ci-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-ci-check');
const CLEAN_ENV = { PATH: process.env.PATH, LANG: 'C', LC_ALL: 'C' };
const REAL_SLUG = 'sandbox-windows-games-linux';
// Second published article: operational guide that legitimately mentions .md/.sh/.env/home paths, so it is exempt from the first article's leak scans.
const GUIDE_SLUG = 'self-host-automated-job-seeker-stack';
const OCTOP_SLUG = 'install-octop-locked-down-proxmox-lxc';
await mkdir(SCRATCH, { recursive: true });
after(() => rm(SCRATCH, { recursive: true, force: true }));

function git(repo, ...args) {
  const result = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  // The managed test sandbox can report EPERM after a successful state-changing
  // git child process. A zero status and normal output are still authoritative.
  if (result.status !== 0) throw result.error || new Error(result.stderr);
  return result.stdout.trim();
}

function article(slug, status = 'draft', values = {}) {
  return `---\ntitle: ${values.title || `Article ${slug}`}\nslug: ${slug}\ndescription: ${values.description || `Distinct description for ${slug} publication controls.`}\ndate: 2026-01-01\nauthor: Test Author\ncategory: Security\ntags: [ci-test]\nstatus: ${status}\n${values.cover ? `cover_image: media/${values.cover}\ncover_alt: Test cover\n` : ''}---\n\nIntroduction.\n\n${values.body || '## First\n\nText.\n\n## Second\n\nText.\n\n## Third\n\nText.'}\n`;
}

async function repository(initial = {}) {
  const repo = await mkdtemp(path.join(SCRATCH, 'repo-'));
  git(repo, 'init', '-b', 'main'); git(repo, 'config', 'user.name', 'CI Test'); git(repo, 'config', 'user.email', 'ci@example.invalid');
  await mkdir(path.join(repo, 'content/labs/media'), { recursive: true });
  await mkdir(path.join(repo, 'labs/admin'), { recursive: true });
  await writeFile(path.join(repo, 'labs/admin/index.html'), '<!doctype html>\n');
  await writeFile(path.join(repo, 'labs/admin/config.yml'), 'backend: {}\n');
  await writeFile(path.join(repo, 'labs/labs.css'), 'body{}\n');
  await writeFile(path.join(repo, 'sitemap.xml'), '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n');
  for (const [slug, status] of Object.entries(initial)) await writeFile(path.join(repo, `content/labs/${slug}.md`), article(slug, status));
  git(repo, 'add', '.'); git(repo, 'commit', '-m', 'base');
  return { repo, base: git(repo, 'rev-parse', 'HEAD') };
}

async function scenario({ initial = {}, branch = 'cms/labs/x', repoNames = ['Abpor/ncrypt.nz', 'Abpor/ncrypt.nz'], labels = [], draft = false, live, edit }) {
  const state = await repository(initial); git(state.repo, 'switch', '-c', branch); await edit(state.repo);
  git(state.repo, 'add', '-A'); git(state.repo, 'commit', '-m', 'head'); const head = git(state.repo, 'rev-parse', 'HEAD');
  const event = { pull_request: { number: 7, draft, base: { sha: state.base, ref: 'main', repo: { full_name: repoNames[0] } }, head: { sha: head, ref: branch, repo: { full_name: repoNames[1] } }, labels: labels.map((name) => ({ name: `sveltia-cms/${name}` })) } };
  const liveState = typeof live === 'function' ? live({ head, branch, repoNames }) : live;
  return { ...state, head, event, result: await checkPullRequest({ event, repo: state.repo, live: liveState, tempRoot: SCRATCH }) };
}

// What GET /pulls/{n} returns at job time (fetched by scripts/labs-fetch-pr.mjs --meta-only).
const livePr = ({ head, branch, repoNames }, over = {}) => ({ number: 7, state: 'open', draft: false, labels: [], head: { sha: head, ref: branch, repo: { full_name: repoNames[1] } }, base: { ref: 'main', repo: { full_name: repoNames[0] } }, ...over });

function codes(result) { return [...new Set(result.findings.filter((item) => item.level === 'error').map((item) => item.code))].sort(); }
function expectCodes(result, expected) { assert.deepEqual(codes(result), [...expected].sort(), result.findings.map((item) => `${item.code}: ${item.message}`).join('\n')); }

test('non-live draft and review transitions pass without publication labels', async (t) => {
  await t.test('new draft', async () => {
    const { result } = await scenario({ edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x')) }); expectCodes(result, []);
  });
  await t.test('draft to review', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'review')) }); expectCodes(result, []);
  });
});

test('publication labels, status and draft state are all required', async (t) => {
  const publish = (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'published'));
  for (const [name, options, expected] of [
    ['ready passes', { labels: ['pending_publish'] }, []],
    ['missing ready', {}, ['PUBLICATION_NOT_AUTHORISED']],
    ['draft label', { labels: ['pending_publish', 'draft'] }, ['PUBLICATION_NOT_AUTHORISED']],
    ['draft PR', { labels: ['pending_publish'], draft: true }, ['PUBLICATION_NOT_AUTHORISED']],
  ]) await t.test(name, async () => { const { result } = await scenario({ initial: { x: 'draft' }, edit: publish, ...options }); expectCodes(result, expected); if (!expected.length) assert.deepEqual(result.expected, ['x']); });
  await t.test('ready but status omitted', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, labels: ['pending_publish'], edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'draft', { title: 'Edited draft' })) });
    expectCodes(result, ['APPROVED_BUT_NOT_PUBLISHED']);
  });
});

test('stray labels and developer or fork publication paths fail closed', async (t) => {
  await t.test('label on scripts only', async () => {
    const { result } = await scenario({ branch: 'feature/tool', labels: ['pending_publish'], edit: async (repo) => { await mkdir(path.join(repo, 'scripts')); await writeFile(path.join(repo, 'scripts/x.sh'), 'true\n'); } });
    expectCodes(result, ['PUBLISH_LABEL_WITHOUT_ARTICLE']);
  });
  for (const [name, options] of [
    ['developer branch', { branch: 'feature/publish' }],
    ['fork cms-looking branch', { repoNames: ['Abpor/ncrypt.nz', 'fork/ncrypt.nz'] }],
    ['developer relabel', { branch: 'feature/publish', labels: ['pending_publish'] }],
  ]) await t.test(name, async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'published')), ...options });
    expectCodes(result, ['PUBLICATION_NOT_AUTHORISED']);
  });
});

test('CMS scope guard rejects slug mismatch and unrelated changes', async (t) => {
  await t.test('slug mismatch', async () => {
    const { result } = await scenario({ branch: 'cms/labs/y', edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x')) }); expectCodes(result, ['CMS_UNRELATED_CHANGE']);
  });
  for (const extra of ['.github/workflows/labs-checks.yml', 'scripts/build-labs.mjs', 'index.html', 'content/labs/y.md']) await t.test(extra, async () => {
    const { result } = await scenario({ edit: async (repo) => { await writeFile(path.join(repo, 'content/labs/x.md'), article('x')); await mkdir(path.dirname(path.join(repo, extra)), { recursive: true }); await writeFile(path.join(repo, extra), extra.endsWith('.md') ? article('y') : 'extra\n'); } });
    expectCodes(result, ['CMS_UNRELATED_CHANGE']);
  });
});

test('git-source workflow protection (the unprivileged labs-checks "pr" path)', async (t) => {
  const put = (name, text) => async (repo) => { await mkdir(path.join(repo, '.github/workflows'), { recursive: true }); await writeFile(path.join(repo, '.github/workflows', name), text); };
  await t.test('developer branch adding a third workflow is rejected', async () => {
    const { result } = await scenario({ branch: 'feature/wf', edit: put('evil.yml', 'name: evil\non: pull_request\njobs:\n  x:\n    runs-on: ubuntu-24.04\n    steps: []\n') });
    expectCodes(result, ['WORKFLOW_NOT_REVIEWED']); assert(result.findings.some((item) => item.code === 'WORKFLOW_CHANGED' && item.level === 'warn'));
  });
  await t.test('developer branch giving labs-checks.yml a labs-policy job is rejected (content read from the PR head commit)', async () => {
    const real = await readFile(path.join(ROOT, '.github/workflows/labs-checks.yml'), 'utf8');
    const { result } = await scenario({ branch: 'feature/wf', edit: put('labs-checks.yml', `${real}  labs-policy:\n    runs-on: ubuntu-24.04\n    steps: []\n`) });
    expectCodes(result, ['WORKFLOW_CHECK_NAME_COLLISION']);
  });
  await t.test('developer branch changing a reviewed workflow benignly passes with a prominent warning', async () => {
    const real = await readFile(path.join(ROOT, '.github/workflows/labs-checks.yml'), 'utf8');
    const { result } = await scenario({ branch: 'feature/wf', edit: put('labs-checks.yml', real.replace('timeout-minutes: 10', 'timeout-minutes: 12')) });
    expectCodes(result, []); assert(result.findings.some((item) => item.code === 'WORKFLOW_CHANGED')); assert(result.findings.some((item) => item.code === 'GATE_FILES_CHANGED'));
  });
  await t.test('developer branch granting labs-checks.yml write permissions, a privileged trigger or secrets is rejected', async () => {
    const real = await readFile(path.join(ROOT, '.github/workflows/labs-checks.yml'), 'utf8');
    for (const [mutate, code] of [[(text) => text.replace('contents: read', 'contents: write'), 'WORKFLOW_PERMISSIONS'], [(text) => text.replace(/^  pull_request:/m, '  pull_request_target:'), 'WORKFLOW_TRIGGER'], [(text) => text.replace('env:\n', 'env:\n  K: ${{ secrets.K }}\n'), 'WORKFLOW_SECRETS']]) {
      const { result } = await scenario({ branch: 'feature/wf', edit: put('labs-checks.yml', mutate(real)) });
      assert(result.findings.some((item) => item.code === code && item.level === 'error'), `${code} missing`);
    }
  });
  await t.test('CMS branch adding any workflow is rejected', async () => {
    const { result } = await scenario({ edit: async (repo) => { await writeFile(path.join(repo, 'content/labs/x.md'), article('x')); await put('labs-policy.yml', 'name: labs-policy\n')(repo); } });
    expectCodes(result, ['CMS_UNRELATED_CHANGE']);
  });
});

test('published edits, unpublishing and deletion are gated',async (t) => {
  for (const [name, labels, expected] of [['edit without Ready', [], ['PUBLICATION_NOT_AUTHORISED']], ['edit with Ready', ['pending_publish'], []]]) await t.test(name, async () => {
    const { result } = await scenario({ initial: { x: 'published' }, labels, edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'published', { title: 'Corrected title' })) }); expectCodes(result, expected);
  });
  for (const [name, labels, expected] of [['unpublish without Ready', [], ['PUBLICATION_NOT_AUTHORISED']], ['unpublish with Ready', ['pending_publish'], []]]) await t.test(name, async () => {
    const { result } = await scenario({ initial: { x: 'published' }, labels, edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'unpublished')) }); expectCodes(result, expected);
  });
  await t.test('delete published article', async () => {
    const { result } = await scenario({ initial: { x: 'published' }, edit: (repo) => rm(path.join(repo, 'content/labs/x.md')) }); expectCodes(result, ['CMS_UNRELATED_CHANGE', 'PUBLICATION_NOT_AUTHORISED']);
  });
});

test('media used by published content is gated; draft-only media is not', async (t) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>\n';
  await t.test('published media without Ready', async () => {
    const state = await repository(); await writeFile(path.join(state.repo, 'content/labs/media/cover.svg'), svg); await writeFile(path.join(state.repo, 'content/labs/x.md'), article('x', 'published', { cover: 'cover.svg' })); git(state.repo, 'add', '.'); git(state.repo, 'commit', '-m', 'published base'); state.base = git(state.repo, 'rev-parse', 'HEAD'); git(state.repo, 'switch', '-c', 'cms/labs/x');
    await writeFile(path.join(state.repo, 'content/labs/media/cover.svg'), svg.replace('/>', '><title>x</title></svg>')); await writeFile(path.join(state.repo, 'content/labs/x.md'), article('x', 'published', { cover: 'cover.svg', title: 'Media edit' })); git(state.repo, 'add', '.'); git(state.repo, 'commit', '-m', 'media');
    const event = { pull_request: { number: 1, draft: false, base: { sha: state.base, ref: 'main', repo: { full_name: 'same/repo' } }, head: { sha: git(state.repo, 'rev-parse', 'HEAD'), ref: 'cms/labs/x', repo: { full_name: 'same/repo' } }, labels: [] } };
    expectCodes(await checkPullRequest({ event, repo: state.repo, tempRoot: SCRATCH }), ['PUBLICATION_NOT_AUTHORISED']);
  });
  await t.test('draft media on developer branch', async () => {
    const state = await repository(); await writeFile(path.join(state.repo, 'content/labs/media/cover.svg'), svg); await writeFile(path.join(state.repo, 'content/labs/x.md'), article('x', 'draft', { cover: 'cover.svg' })); git(state.repo, 'add', '.'); git(state.repo, 'commit', '-m', 'draft base'); state.base = git(state.repo, 'rev-parse', 'HEAD'); git(state.repo, 'switch', '-c', 'feature/media'); await writeFile(path.join(state.repo, 'content/labs/media/cover.svg'), `${svg}\n`); git(state.repo, 'add', '.'); git(state.repo, 'commit', '-m', 'media');
    const event = { pull_request: { number: 2, draft: false, base: { sha: state.base, ref: 'main', repo: { full_name: 'same/repo' } }, head: { sha: git(state.repo, 'rev-parse', 'HEAD'), ref: 'feature/media', repo: { full_name: 'same/repo' } }, labels: [] } };
    expectCodes(await checkPullRequest({ event, repo: state.repo, tempRoot: SCRATCH }), []);
  });
  for (const media of ['content/labs/media/sub/evil.svg', 'content/labs/media/evil.exe']) await t.test(media, async () => {
    const { result } = await scenario({ edit: async (repo) => { await writeFile(path.join(repo, 'content/labs/x.md'), article('x')); await mkdir(path.dirname(path.join(repo, media)), { recursive: true }); await writeFile(path.join(repo, media), 'x'); } }); expectCodes(result, ['CMS_UNRELATED_CHANGE']);
  });
});

test('multiple articles and invalid content are rejected', async (t) => {
  await t.test('two articles', async () => {
    const { result } = await scenario({ edit: async (repo) => { await writeFile(path.join(repo, 'content/labs/x.md'), article('x')); await writeFile(path.join(repo, 'content/labs/y.md'), article('y')); } }); expectCodes(result, ['CMS_UNRELATED_CHANGE']);
  });
  for (const [name, source] of [
    ['invalid front matter', '---\ntitle: bad\n---\n'],
    ['broken link', article('x', 'published', { body: '## A\n\n[bad](/labs/missing/)\n\n## B\n\nText.\n\n## C\n\nText.' })],
    ['missing media', article('x', 'draft', { cover: 'missing.svg' })],
  ]) await t.test(name, async () => {
    const labels = name === 'broken link' ? ['pending_publish'] : [];
    const { result } = await scenario({ labels, edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), source) });
    assert(codes(result).includes('CONTENT_INVALID'), result.findings.map((item) => item.message).join('\n'));
  });
});

test('malformed event inputs fail closed and annotations are sanitised', async () => {
  const state = await repository();
  const missingLabels = { pull_request: { number: 1, draft: false, base: { sha: state.base, ref: 'main', repo: { full_name: 'x/y' } }, head: { sha: state.base, ref: 'x', repo: { full_name: 'x/y' } } } };
  expectCodes(await checkPullRequest({ event: missingLabels, repo: state.repo, tempRoot: SCRATCH }), ['INPUT_INVALID']);
  missingLabels.pull_request.labels = []; delete missingLabels.pull_request.head.sha;
  expectCodes(await checkPullRequest({ event: missingLabels, repo: state.repo, tempRoot: SCRATCH }), ['INPUT_INVALID']);
  assert.equal(sanitiseAnnotation('title\n::warning:: injected'), 'title :warning: injected');
});

async function artifactFixture() {
  const root = await mkdtemp(path.join(SCRATCH, 'artifact-')); const publicDir = path.join(root, 'public'); const contentDir = path.join(root, 'content/labs');
  await mkdir(path.join(publicDir, 'labs/assets'), { recursive: true }); await mkdir(path.join(publicDir, 'labs/admin'), { recursive: true }); await mkdir(contentDir, { recursive: true });
  for (const name of ['index.html', '404.html', 'robots.txt', 'sitemap.xml', 'labs/index.html', 'labs/assets/labs.css', 'labs/admin/index.html']) { await mkdir(path.dirname(path.join(publicDir, name)), { recursive: true }); await writeFile(path.join(publicDir, name), name); }
  await writeFile(path.join(publicDir, 'labs/admin/config.yml'), 'backend: {}\n'); await writeFile(path.join(contentDir, 'draft-note.md'), article('draft-note'));
  return { root, publicDir, contentDir };
}

test('artifact guard accepts clean output and assigns distinct failures', async (t) => {
  let fixture = await artifactFixture(); assert.deepEqual(await checkArtifact(fixture), []);
  const cases = [
    ['markdown', 'ARTIFACT_FORBIDDEN_FILE', async (f) => writeFile(path.join(f.publicDir, 'leak.md'), 'x')],
    ['env', 'ARTIFACT_FORBIDDEN_FILE', async (f) => writeFile(path.join(f.publicDir, '.env'), 'x')],
    ['secret', 'ARTIFACT_SECRET', async (f) => { await mkdir(path.join(f.publicDir, 'assets')); await writeFile(path.join(f.publicDir, 'assets/x.txt'), `ghp_${'a'.repeat(24)}`); }],
    ['scripts dir', 'ARTIFACT_FORBIDDEN_PATH', async (f) => { await mkdir(path.join(f.publicDir, 'scripts')); await writeFile(path.join(f.publicDir, 'scripts/x.txt'), 'x'); }],
    ['extra top level', 'ARTIFACT_TOP_LEVEL', async (f) => { await mkdir(path.join(f.publicDir, 'other')); }],
    ['symlink', 'ARTIFACT_SYMLINK', async (f) => symlink('../index.html', path.join(f.publicDir, 'labs/link'))],
    ['draft leak', 'ARTIFACT_DRAFT_LEAK', async (f) => writeFile(path.join(f.publicDir, 'labs/index.html'), 'Article draft-note')],
    ['missing required', 'ARTIFACT_REQUIRED_MISSING', async (f) => rm(path.join(f.publicDir, '404.html'))],
    ['preview marker', 'ARTIFACT_PREVIEW_MARKER', async (f) => writeFile(path.join(f.publicDir, 'labs/index.html'), 'PREVIEW – not published')],
  ];
  for (const [name, code, mutate] of cases) await t.test(name, async () => { fixture = await artifactFixture(); await mutate(fixture); const actual = await checkArtifact(fixture); assert(actual.some((item) => item.code === code), actual.map((item) => item.code).join(',')); });
});

async function outputFiles(root, relative = '') {
  const files = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const name = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...await outputFiles(root, name));
    else files.push(name);
  }
  return files.sort();
}

// Leak markers apply to every built text file. Filename/dotfile mentions are prose in published articles, so only those pages skip them.
const LEAK_MARKERS = /FIXTURE|template-fixture|long-form-stress|state-fixture|premium-audit|ghp_|github_pat_|\/root\//im;
const FILENAME_PATTERNS = /\.(?:mjs|py|sh)\b|(?:^|[^\w])\.env\b/im;

async function publishedSlugs(contentDir) {
  const slugs = new Set();
  for (const entry of await readdir(contentDir)) {
    if (!entry.endsWith('.md')) continue;
    const front = (await readFile(path.join(contentDir, entry), 'utf8')).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || '';
    if (/^status:\s*["']?published["']?\s*$/m.test(front)) slugs.add(front.match(/^slug:\s*["']?([^"'\r\n]+?)["']?\s*$/m)?.[1] || entry.slice(0, -3));
  }
  return slugs;
}

function leakViolations(file, published) {
  const slug = file.name.match(/^labs\/([^/]+)\/index\.html$/)?.[1];
  const isArticle = slug !== undefined && published.has(slug);
  return [LEAK_MARKERS, ...(isArticle ? [] : [FILENAME_PATTERNS])].filter((pattern) => pattern.test(file.text));
}

test('leak guard still bites outside the filename exemption for published articles', () => {
  const published = new Set(['real-article']);
  const bad = (name, text) => leakViolations({ name, text }, published).length > 0;
  assert(!bad('labs/real-article/index.html', 'run restore.sh, smoke-seo.sh and edit .env'));
  assert(bad('labs/real-article/index.html', `token ghp_${'a'.repeat(24)}`));
  assert(bad('labs/real-article/index.html', 'see /root/secret'));
  assert(bad('labs/draft-article/index.html', 'edit .env'));
  assert(bad('labs/index.html', 'edit .env'));
  assert(bad('labs/index.html', `token ghp_${'a'.repeat(24)}`));
  assert(bad('labs/real-article/other.html', 'run restore.sh'));
});

test('committed production tree is clean and contains only the published article', async () => {
  const root = await mkdtemp(path.join(SCRATCH, 'real-production-')); const publicDir = path.join(root, 'public'); await mkdir(publicDir);
  const allowlist = ['404.html', 'assets', 'creatorops', 'crossborder', 'index.html', 'lithotraq', 'llm.txt', 'policyproof', 'robots.txt', 'sitemap.xml', 'tools'];
  for (const name of allowlist) await cp(path.join(ROOT, name), path.join(publicDir, name), { recursive: true });
  const build = spawnSync(process.execPath, ['scripts/build-labs.mjs', '--out-dir', publicDir, '--expect-published', REAL_SLUG], { cwd: ROOT, env: CLEAN_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(build.status, 0, `${build.stdout}\n${build.stderr}`);
  assert.deepEqual(await checkArtifact({ publicDir, contentDir: path.join(ROOT, 'content/labs') }), []);

  const landing = await readFile(path.join(publicDir, 'labs/index.html'), 'utf8');
  const sitemap = await readFile(path.join(publicDir, 'sitemap.xml'), 'utf8');
  const feed = await readFile(path.join(publicDir, 'labs/feed.xml'), 'utf8');
  for (const value of [landing, sitemap, feed]) { assert(value.includes(REAL_SLUG)); assert(value.includes(GUIDE_SLUG)); }

  const files = await outputFiles(publicDir); const texts = []; const guideTexts = [];
  for (const name of files) {
    assert.doesNotMatch(name, /(?:^|\/)(?:tests|fixtures)(?:\/|$)|\.(?:md|mjs|py|sh)(?:$|\.)|(?:^|\/)\.env(?:\.|$)|premium-audit/i);
    const data = await readFile(path.join(publicDir, name));
    if (!data.subarray(0, 8192).includes(0)) (name === `labs/${GUIDE_SLUG}/index.html` ? guideTexts : texts).push({ name, text: data.toString('utf8') });
  }
  const published = await publishedSlugs(path.join(ROOT, 'content/labs'));
  for (const file of texts) assert.deepEqual(leakViolations(file, published), [], file.name);
  // Every .md mention outside the guide is listed exactly, so a leaked source path or draft filename still fails.
  const markdownMentions = texts.flatMap((file) => [...file.text.matchAll(/[^\s"'<>]*\.md\b/g)].map((match) => `${file.name}: ${match[0]}`));
  assert.deepEqual(markdownMentions, [
    // Prose naming the agent memory files that Octop's migration carries over.
    `labs/${OCTOP_SLUG}/index.html: AGENTS.md`,
    `labs/${OCTOP_SLUG}/index.html: SOUL.md`,
    `labs/${OCTOP_SLUG}/index.html: MEMORY.md`,
    `labs/${REAL_SLUG}/index.html: https://github.com/containers/bubblewrap/blob/main/README.md`,
  ]);
  for (const file of guideTexts) assert.doesNotMatch(file.text, /FIXTURE|template-fixture|long-form-stress|state-fixture|premium-audit|ghp_|github_pat_|PREVIEW – not published|noindex/i, file.name);
  const noindexAllowed = new Set(['labs/admin/index.html', '404.html', 'creatorops/index.html']);
  for (const file of texts) if (!noindexAllowed.has(file.name)) assert.doesNotMatch(file.text, /PREVIEW – not published|noindex/, file.name);

  const homeOccurrences = texts.flatMap((file) => [...file.text.matchAll(/\/home\//g)].map(() => file.name));
  assert.deepEqual(homeOccurrences, [`labs/${REAL_SLUG}/index.html`]);
  const articleHtml = await readFile(path.join(publicDir, `labs/${REAL_SLUG}/index.html`), 'utf8');
  const codeBlocks = [...articleHtml.matchAll(/<code(?:\s[^>]*)?>([\s\S]*?)<\/code>/g)].map((match) => match[1].replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&'));
  assert.equal(codeBlocks.filter((block) => block.includes('--bind /path/to/private-sandbox-home /home/user')).length, 1);
  assert(!files.some((name) => name.startsWith('tests/fixtures/labs/')));
});

test('real-article publication gate authorises only the labelled CMS publication path', async (t) => {
  const published = await readFile(path.join(ROOT, `content/labs/${REAL_SLUG}.md`), 'utf8'); assert.match(published, /^status: published$/m);
  const run = async (branch, labels) => {
    const state = await repository();
    await writeFile(path.join(state.repo, `content/labs/${REAL_SLUG}.md`), published.replace('status: published', 'status: draft'));
    git(state.repo, 'add', '.'); git(state.repo, 'commit', '-m', 'real article draft'); state.base = git(state.repo, 'rev-parse', 'HEAD');
    git(state.repo, 'switch', '-c', branch); await writeFile(path.join(state.repo, `content/labs/${REAL_SLUG}.md`), published);
    git(state.repo, 'add', '.'); git(state.repo, 'commit', '-m', 'publish real article'); const head = git(state.repo, 'rev-parse', 'HEAD');
    const event = { pull_request: { number: 88, draft: false, base: { sha: state.base, ref: 'main', repo: { full_name: 'Abpor/ncrypt.nz' } }, head: { sha: head, ref: branch, repo: { full_name: 'Abpor/ncrypt.nz' } }, labels: labels.map((name) => ({ name: `sveltia-cms/${name}` })) } };
    return checkPullRequest({ event, repo: state.repo, tempRoot: SCRATCH });
  };
  await t.test('CMS branch with pending_publish passes', async () => {
    const result = await run(`cms/labs/${REAL_SLUG}`, ['pending_publish']); expectCodes(result, []); assert.deepEqual(result.expected, [REAL_SLUG]);
  });
  await t.test('developer branch without the label is rejected', async () => {
    expectCodes(await run('codex/labs-d1-first-article', []), ['PUBLICATION_NOT_AUTHORISED']);
  });
  await t.test('CMS branch without the label is rejected', async () => {
    expectCodes(await run(`cms/labs/${REAL_SLUG}`, []), ['PUBLICATION_NOT_AUTHORISED']);
  });
});

test('a replayed event is re-validated against live PR state (git source, full check)', async (t) => {
  const publish = (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'published'));
  await t.test('event says Ready, live state says the label was removed ⇒ not authorised', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, labels: ['pending_publish'], edit: publish, live: (ctx) => livePr(ctx, { labels: [] }) });
    expectCodes(result, ['PUBLICATION_NOT_AUTHORISED']);
  });
  await t.test('event says no label, live state has Ready ⇒ authorised (a labeled run decides)', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, edit: publish, live: (ctx) => livePr(ctx, { labels: [{ name: 'sveltia-cms/pending_publish' }] }) });
    expectCodes(result, []); assert.deepEqual(result.expected, ['x']);
  });
  await t.test('live PR is a draft again ⇒ not authorised', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, labels: ['pending_publish'], edit: publish, live: (ctx) => livePr(ctx, { draft: true, labels: [{ name: 'sveltia-cms/pending_publish' }] }) });
    expectCodes(result, ['PUBLICATION_NOT_AUTHORISED']);
  });
  await t.test('newer commit pushed since this run was queued ⇒ STALE_EVENT', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, labels: ['pending_publish'], edit: publish, live: (ctx) => livePr(ctx, { head: { sha: 'c'.repeat(40), ref: ctx.branch, repo: { full_name: ctx.repoNames[1] } }, labels: [{ name: 'sveltia-cms/pending_publish' }] }) });
    assert(codes(result).includes('STALE_EVENT'), codes(result).join());
  });
  await t.test('PR closed or merged since ⇒ PR_NOT_OPEN', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, edit: publish, live: (ctx) => livePr(ctx, { state: 'closed' }) }); assert(codes(result).includes('PR_NOT_OPEN'));
  });
  await t.test('live base branch moved to another branch ⇒ BASE_BRANCH_UNSUPPORTED', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'review')), live: (ctx) => livePr(ctx, { base: { ref: 'release', repo: { full_name: ctx.repoNames[0] } } }) });
    expectCodes(result, ['BASE_BRANCH_UNSUPPORTED']);
  });
  await t.test('malformed live file ⇒ INPUT_INVALID (fails closed, no fallback to the stale event)', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, labels: ['pending_publish'], edit: publish, live: { invalid: true } }); expectCodes(result, ['INPUT_INVALID']);
  });
  await t.test('live state is what a CMS draft PR looks like ⇒ editing while Draft stays hidden and unblocked', async () => {
    const { result } = await scenario({ initial: { x: 'draft' }, edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'draft', { title: 'Work in progress' })), live: (ctx) => livePr(ctx, { draft: true, labels: [{ name: 'sveltia-cms/draft' }] }) });
    expectCodes(result, []);
  });
});

test('GitHub Actions pull_request environment variables do not change the content-validation build', async () => {
  const saved = { GITHUB_ACTIONS: process.env.GITHUB_ACTIONS, GITHUB_REF_NAME: process.env.GITHUB_REF_NAME };
  process.env.GITHUB_ACTIONS = 'true'; process.env.GITHUB_REF_NAME = '7/merge';
  try {
    const { result } = await scenario({ initial: { x: 'draft' }, labels: ['pending_publish'], edit: (repo) => writeFile(path.join(repo, 'content/labs/x.md'), article('x', 'published')) });
    expectCodes(result, []); assert.deepEqual(result.expected, ['x']);
  } finally { for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } }
});
