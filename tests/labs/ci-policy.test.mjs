import './_env.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyLivePr, checkArtifact, checkSnapshot, isForbiddenArtifactFile, validateSnapshot } from '../../scripts/labs-ci-check.mjs';
import { mediaRefKeys, normaliseMediaRef } from '../../scripts/build-labs.mjs';
import { runNodeCli } from './_child-process.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-ci-policy');
await mkdir(SCRATCH, { recursive: true });
after(() => rm(SCRATCH, { recursive: true, force: true }));

const BASE_SHA = 'a'.repeat(40); const HEAD_SHA = 'b'.repeat(40);
const realWorkflow = (name) => readFileSync(path.join(ROOT, '.github/workflows', name), 'utf8');

function art(slug, status = 'draft', { title = `Article ${slug}`, body = 'Text.', cover } = {}) {
  return `---\ntitle: ${title}\nslug: ${slug}\ndescription: Distinct description for ${slug} policy tests.\ndate: 2026-01-01\nauthor: Test Author\ncategory: Security\ntags: [ci-test]\nstatus: ${status}\n${cover ? `cover_image: ${cover}\ncover_alt: Alt text\n` : ''}---\n\n${body}\n`;
}

// Build a snapshot exactly as scripts/labs-fetch-pr.mjs would for the trusted workflow.
function snapshot({ branch = 'cms/labs/x', labels = [], draft = false, baseRef = 'main', repos = ['o/r', 'o/r'], changes, base = {}, head = {}, state = 'open' }) {
  const keyed = (map) => Object.fromEntries(Object.entries(map).map(([slug, text]) => [`content/labs/${slug}.md`, text]));
  return {
    schema: 1, mergeBase: BASE_SHA,
    pr: { number: 5, state, draft, labels: labels.map((name) => (name.includes('/') ? name : `sveltia-cms/${name}`)), headSha: HEAD_SHA, headRef: branch, baseRef, baseRepo: repos[0], headRepo: repos[1] },
    changes: changes || Object.keys(head).map((slug) => ({ path: `content/labs/${slug}.md`, status: base[slug] === undefined ? 'A' : 'M', type: 'file' })),
    articles: { base: keyed(base), head: keyed(head) },
  };
}
const codes = (result) => [...new Set(result.findings.filter((item) => item.level === 'error').map((item) => item.code))].sort();
const expectCodes = (result, expected) => assert.deepEqual(codes(result), [...expected].sort(), result.findings.map((item) => `${item.code}: ${item.message}`).join('\n'));
const run = (options, extra) => checkSnapshot({ snapshot: snapshot(options), ...extra });

test('trusted metadata-only policy: publication transitions', async (t) => {
  const publish = { base: { x: art('x', 'draft') }, head: { x: art('x', 'published') } };
  for (const [name, options, expected] of [
    ['new draft article', { head: { x: art('x') } }, []],
    ['draft to review', { base: { x: art('x') }, head: { x: art('x', 'review') } }, []],
    ['draft to published with Ready on the matching CMS branch', { ...publish, labels: ['pending_publish'] }, []],
    ['published without Ready', { ...publish }, ['PUBLICATION_NOT_AUTHORISED']],
    ['published with Ready but also the draft label', { ...publish, labels: ['pending_publish', 'draft'] }, ['PUBLICATION_NOT_AUTHORISED']],
    ['published with Ready and pending_review', { ...publish, labels: ['pending_publish', 'pending_review'] }, ['PUBLICATION_NOT_AUTHORISED']],
    ['published with Ready while the PR is still a draft', { ...publish, labels: ['pending_publish'], draft: true }, ['PUBLICATION_NOT_AUTHORISED']],
    ['Ready but status omitted', { base: { x: art('x') }, head: { x: art('x', 'draft', { title: 'Edited draft' }) }, labels: ['pending_publish'] }, ['APPROVED_BUT_NOT_PUBLISHED']],
    ['developer branch cannot publish even with the label', { ...publish, branch: 'feature/publish', labels: ['pending_publish'] }, ['PUBLICATION_NOT_AUTHORISED']],
    ['fork PR using a cms-looking branch cannot publish', { ...publish, repos: ['o/r', 'fork/r'], labels: ['pending_publish'] }, ['PUBLICATION_NOT_AUTHORISED']],
    ['wrong slug branch', { ...publish, branch: 'cms/labs/y', labels: ['pending_publish'] }, ['APPROVED_BUT_NOT_PUBLISHED', 'CMS_UNRELATED_CHANGE', 'PUBLICATION_NOT_AUTHORISED']],
    ['edit of a published article needs Ready', { base: { x: art('x', 'published') }, head: { x: art('x', 'published', { title: 'Corrected' }) } }, ['PUBLICATION_NOT_AUTHORISED']],
    ['edit of a published article with Ready', { base: { x: art('x', 'published') }, head: { x: art('x', 'published', { title: 'Corrected' }) }, labels: ['pending_publish'] }, []],
    ['unpublish needs Ready', { base: { x: art('x', 'published') }, head: { x: art('x', 'unpublished') } }, ['PUBLICATION_NOT_AUTHORISED']],
    ['unpublish with Ready', { base: { x: art('x', 'published') }, head: { x: art('x', 'unpublished') }, labels: ['pending_publish'] }, []],
    ['Ready label on a PR with no article change', { branch: 'feature/tool', labels: ['pending_publish'], changes: [{ path: 'scripts/other.sh', status: 'M', type: 'file' }] }, ['PUBLISH_LABEL_WITHOUT_ARTICLE']],
  ]) await t.test(name, () => expectCodes(run(options), expected));
});

test('trusted policy: CMS PR scope, workflow self-modification, branch names and base branch', async (t) => {
  const draftHead = { x: art('x') };
  for (const extra of ['.github/workflows/labs-checks.yml', '.github/workflows/labs-policy.yml', 'scripts/labs-ci-check.mjs', 'scripts/labs-fetch-pr.mjs', 'scripts/build-labs.mjs', 'labs/admin/config.yml', 'index.html', 'content/labs/y.md']) {
    await t.test(`CMS PR also changing ${extra}`, () => {
      const options = { head: draftHead }; const state = snapshot(options); state.changes.push({ path: extra, status: 'M', type: 'file' });
      expectCodes(checkSnapshot({ snapshot: state }), ['CMS_UNRELATED_CHANGE']);
    });
  }
  await t.test('self-modifying PR cannot publish: the CMS branch fails the path guard, a developer branch fails the publication gate', () => {
    const state = snapshot({ base: { x: art('x') }, head: { x: art('x', 'published') }, labels: ['pending_publish'] }); state.changes.push({ path: '.github/workflows/labs-policy.yml', status: 'M', type: 'file' }); state.workflows = { '.github/workflows/labs-policy.yml': realWorkflow('labs-policy.yml') };
    expectCodes(checkSnapshot({ snapshot: state }), ['CMS_UNRELATED_CHANGE']);
    state.pr.headRef = 'feature/x'; expectCodes(checkSnapshot({ snapshot: state }), ['PUBLICATION_NOT_AUTHORISED']);
  });
  await t.test('developer PR touching gate files passes with a warning, never silently', () => {
    const state = snapshot({ branch: 'feature/gate', changes: [{ path: '.github/workflows/labs-policy.yml', status: 'M', type: 'file' }] }); state.workflows = { '.github/workflows/labs-policy.yml': realWorkflow('labs-policy.yml') };
    const result = checkSnapshot({ snapshot: state }); expectCodes(result, []); assert(result.findings.some((item) => item.code === 'GATE_FILES_CHANGED' && item.level === 'warn'));
    assert(result.findings.some((item) => item.code === 'WORKFLOW_CHANGED' && item.level === 'warn' && /WORKFLOW CHANGE/.test(item.message)));
  });
  // D2B.2: workflow creation, modification, deletion and renames. Required checks match job NAMES, so a PR
  // must not be able to add a workflow (or edit a reviewed one) that emits another job's check name.
  const WF = '.github/workflows/';
  for (const [label, change] of [['creation', { path: `${WF}evil.yml`, status: 'A' }], ['modification of a reviewed workflow', { path: `${WF}labs-checks.yml`, status: 'M' }], ['deletion of a reviewed workflow', { path: `${WF}labs-policy.yml`, status: 'D' }], ['deletion of another workflow', { path: `${WF}other.yml`, status: 'D' }], ['rename (D + A)', { path: `${WF}renamed.yml`, status: 'A' }], ['mixed-case directory', { path: '.GitHub/Workflows/evil.yml', status: 'A' }]]) {
    await t.test(`CMS PR with workflow ${label} is rejected with the workflow message`, () => {
      const state = snapshot({ head: draftHead }); state.changes.push({ ...change, type: 'file' });
      const result = checkSnapshot({ snapshot: state }); expectCodes(result, ['CMS_UNRELATED_CHANGE']);
      assert(result.findings.some((item) => item.path === change.path && /never add, modify or delete files under \.github\/workflows/.test(item.message)));
    });
  }
  await t.test('developer PR: new or other workflow is an error even with benign content', () => {
    for (const status of ['A', 'M']) {
      const state = snapshot({ branch: 'feature/wf', changes: [{ path: `${WF}new.yml`, status, type: 'file' }] }); state.workflows = { [`${WF}new.yml`]: 'name: harmless\non: pull_request\njobs:\n  build:\n    runs-on: ubuntu-24.04\n    steps: []\n' };
      const result = checkSnapshot({ snapshot: state }); expectCodes(result, ['WORKFLOW_NOT_REVIEWED']);
      assert(result.findings.some((item) => item.code === 'WORKFLOW_CHANGED' && item.level === 'warn'));
    }
  });
  await t.test('developer PR: renaming a reviewed workflow away is an error (D + A)', () => {
    const state = snapshot({ branch: 'feature/wf', changes: [{ path: `${WF}labs-policy.yml`, status: 'D', type: 'file' }, { path: `${WF}policy.yml`, status: 'A', type: 'file' }] }); state.workflows = { [`${WF}policy.yml`]: realWorkflow('labs-policy.yml') };
    expectCodes(checkSnapshot({ snapshot: state }), ['WORKFLOW_GATE_REMOVED', 'WORKFLOW_NOT_REVIEWED']);
  });
  await t.test('developer PR: deleting a reviewed workflow is an error; deleting another is only a warning', () => {
    expectCodes(checkSnapshot({ snapshot: snapshot({ branch: 'feature/wf', changes: [{ path: `${WF}labs-checks.yml`, status: 'D', type: 'file' }] }) }), ['WORKFLOW_GATE_REMOVED']);
    const other = checkSnapshot({ snapshot: snapshot({ branch: 'feature/wf', changes: [{ path: `${WF}other.yml`, status: 'D', type: 'file' }] }) });
    expectCodes(other, []); assert(other.findings.some((item) => item.code === 'WORKFLOW_CHANGED'));
  });
  await t.test('developer PR: editing a reviewed workflow to emit another reviewed check name is rejected', () => {
    const spoof = (file, extra) => { const state = snapshot({ branch: 'feature/wf', changes: [{ path: `${WF}${file}`, status: 'M', type: 'file' }] }); state.workflows = { [`${WF}${file}`]: `${realWorkflow(file)}${extra}` }; return checkSnapshot({ snapshot: state }); };
    expectCodes(spoof('labs-checks.yml', '  labs-policy:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: "true"\n'), ['WORKFLOW_CHECK_NAME_COLLISION']);
    expectCodes(spoof('labs-checks.yml', '  other:\n    name: LABS-Policy\n    runs-on: ubuntu-24.04\n'), ['WORKFLOW_CHECK_NAME_COLLISION']);
    expectCodes(spoof('labs-policy.yml', '  labs-checks:\n    runs-on: ubuntu-24.04\n'), ['WORKFLOW_CHECK_NAME_COLLISION']);
    expectCodes(spoof('labs-checks.yml', "  other:\n    name: ${{ format('labs-{0}', 'policy') }}\n"), ['WORKFLOW_DYNAMIC_JOB_NAME', 'WORKFLOW_EXPRESSION']);
    // a comment may mention the other workflow (the real files do) without tripping the guard
    expectCodes(spoof('labs-checks.yml', '# see labs-policy.yml\n'), []);
    // indirect spellings of the name (YAML double-quoted line folding, escapes, quoted keys, anchors, flow style)
    expectCodes(spoof('labs-checks.yml', '  other:\n    name: "labs-\\\n      policy"\n'), ['WORKFLOW_CHECK_NAME_COLLISION', 'WORKFLOW_OBFUSCATED_NAME']);
    expectCodes(spoof('labs-checks.yml', '  other:\n    name: "\\x6cabs-policy"\n'), ['WORKFLOW_OBFUSCATED_NAME']);
    expectCodes(spoof('labs-checks.yml', '  "other":\n    runs-on: ubuntu-24.04\n'), ['WORKFLOW_OBFUSCATED_NAME']);
    expectCodes(spoof('labs-checks.yml', '  other: &anchor\n    runs-on: ubuntu-24.04\n  again: *anchor\n'), ['WORKFLOW_OBFUSCATED_NAME']);
    expectCodes(spoof('labs-checks.yml', '  other: { runs-on: ubuntu-24.04 }\n'), ['WORKFLOW_OBFUSCATED_NAME']);
    expectCodes(spoof('labs-checks.yml', '        name: ${{ matrix.n }}\n'), ['WORKFLOW_DYNAMIC_JOB_NAME', 'WORKFLOW_EXPRESSION']);
  });
  // D2B.3A: privilege guard. Every case edits the REAL reviewed workflow text, so the baseline stays accepted.
  const edit = (file, mutate) => { const state = snapshot({ branch: 'feature/wf', changes: [{ path: `${WF}${file}`, status: 'M', type: 'file' }] }); state.workflows = { [`${WF}${file}`]: mutate(realWorkflow(file)) }; return checkSnapshot({ snapshot: state }); };
  const must = (file, mutate, expected) => { const result = edit(file, mutate); const found = new Set(result.findings.filter((item) => item.level === 'error').map((item) => item.code)); for (const code of expected) assert(found.has(code), `${file}: expected ${code}, got ${[...found].join(',') || 'nothing'}`); };
  await t.test('privilege guard: real workflows and benign edits stay accepted', () => {
    for (const file of ['labs-policy.yml', 'labs-checks.yml']) expectCodes(edit(file, (text) => text), []);
    expectCodes(edit('labs-policy.yml', (text) => text.replace('node-version: 24', 'node-version: 25').replace('timeout-minutes: 5', 'timeout-minutes: 6')), []);
    expectCodes(edit('labs-checks.yml', (text) => text.replace('timeout-minutes: 10', 'timeout-minutes: 12').replace('node scripts/labs-media-check.mjs content/labs/media', 'node scripts/labs-media-check.mjs content/labs/media\n      - run: node --version')), []);
  });
  await t.test('privilege guard: write-capable or broadened token permissions', () => {
    for (const file of ['labs-policy.yml', 'labs-checks.yml']) {
      must(file, (text) => text.replace('contents: read', 'contents: write'), ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => text.replace('pull-requests: read', 'pull-requests: write'), ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => text.replace('pull-requests: read\n', 'pull-requests: read\n  checks: write\n'), ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => text.replace('pull-requests: read\n', 'pull-requests: read\n  statuses: write\n'), ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => text.replace('pull-requests: read\n', 'pull-requests: read\n  checks: read\n'), ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => `${text}    permissions:\n      id-token: write\n`, ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => text.replace(/^permissions:\n  contents: read\n  pull-requests: read\n/m, 'permissions: write-all\n'), ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => text.replace(/^permissions:\n  contents: read\n  pull-requests: read\n/m, 'permissions: read-all\n'), ['WORKFLOW_PERMISSIONS']);
      must(file, (text) => text.replace(/^permissions:\n  contents: read\n  pull-requests: read\n/m, ''), ['WORKFLOW_PERMISSIONS']);
    }
  });
  await t.test('privilege guard: secrets and environments', () => {
    for (const file of ['labs-policy.yml', 'labs-checks.yml']) {
      must(file, (text) => text.replace('env:\n', 'env:\n  TOKEN: ${{ secrets.NPM_TOKEN }}\n'), ['WORKFLOW_SECRETS', 'WORKFLOW_EXPRESSION']);
      must(file, (text) => `${text}      - uses: ./x\n        secrets: inherit\n`, ['WORKFLOW_SECRETS']);
      must(file, (text) => text.replace('    runs-on:', '    environment: production\n    runs-on:'), ['WORKFLOW_SECRETS']);
    }
  });
  await t.test('privilege guard: only the reviewed trigger is allowed', () => {
    must('labs-checks.yml', (text) => text.replace(/^  pull_request:/m, '  pull_request_target:'), ['WORKFLOW_TRIGGER']);
    must('labs-checks.yml', (text) => text.replace('on:\n', 'on:\n  workflow_run:\n    workflows: [x]\n'), ['WORKFLOW_TRIGGER']);
    must('labs-checks.yml', (text) => text.replace('on:\n', 'on:\n  schedule:\n    - cron: "0 * * * *"\n'), ['WORKFLOW_TRIGGER']);
    must('labs-checks.yml', (text) => text.replace('on:\n', 'on:\n  issue_comment:\n'), ['WORKFLOW_TRIGGER']);
    must('labs-checks.yml', (text) => text.replace('on:\n', 'on:\n  workflow_dispatch:\n'), ['WORKFLOW_TRIGGER']);
    must('labs-policy.yml', (text) => text.replace(/^  pull_request_target:/m, '  pull_request:'), ['WORKFLOW_TRIGGER']);
    must('labs-policy.yml', (text) => text.replace('on:\n', 'on:\n  workflow_run:\n    workflows: [x]\n'), ['WORKFLOW_TRIGGER']);
    must('labs-policy.yml', (text) => text.replace('on:\n', 'on:\n  push:\n'), ['WORKFLOW_TRIGGER']);
    for (const file of ['labs-policy.yml', 'labs-checks.yml']) must(file, (text) => text.replace(/^on:\n(?:  .*\n|\n)+/m, 'on: push\n'), ['WORKFLOW_TRIGGER']);
  });
  await t.test('privilege guard: labs-policy never runs or checks out PR-controlled code', () => {
    const file = 'labs-policy.yml';
    must(file, (text) => text.replace('          fetch-depth: 1\n', '          fetch-depth: 1\n          ref: ${{ github.event.pull_request.head.sha }}\n'), ['WORKFLOW_PR_CODE_EXECUTION', 'WORKFLOW_EXPRESSION']);
    must(file, (text) => text.replace('          fetch-depth: 1\n', '          fetch-depth: 1\n          ref: refs/pull/5/merge\n'), ['WORKFLOW_PR_CODE_EXECUTION']);
    must(file, (text) => text.replace('          fetch-depth: 1\n', '          fetch-depth: 1\n          repository: fork/ncrypt.nz\n'), ['WORKFLOW_PR_CODE_EXECUTION']);
    must(file, (text) => text.replace('          fetch-depth: 1\n', '          fetch-depth: 1\n          allow-unsafe-pr-checkout: true\n'), ['WORKFLOW_PR_CODE_EXECUTION']);
    must(file, (text) => `${text}      - name: Build the PR\n        run: npm test\n`, ['WORKFLOW_PR_CODE_EXECUTION']);
    must(file, (text) => `${text}      - name: Build the PR\n        run: |\n          sh scripts/build-public.sh\n`, ['WORKFLOW_PR_CODE_EXECUTION']);
    must(file, (text) => text.replace('node scripts/labs-ci-check.mjs policy', 'node tests/labs/evil.mjs policy'), ['WORKFLOW_PR_CODE_EXECUTION']);
    must(file, (text) => text.replace('--label-prefix "$LABS_LABEL_PREFIX"', '--label-prefix "$LABS_LABEL_PREFIX" ; sh x.sh'), ['WORKFLOW_PR_CODE_EXECUTION']);
    must(file, (text) => `${text}        working-directory: pr\n`, ['WORKFLOW_PR_CODE_EXECUTION']);
  });
  await t.test('privilege guard: actions are SHA-pinned and from the reviewed set', () => {
    for (const file of ['labs-policy.yml', 'labs-checks.yml']) {
      must(file, (text) => text.replace(/actions\/checkout@[0-9a-f]{40}/, 'actions/checkout@v4'), ['WORKFLOW_UNREVIEWED_ACTION']);
      must(file, (text) => `${text}      - uses: some-org/some-action@${'a'.repeat(40)}\n`, ['WORKFLOW_UNREVIEWED_ACTION']);
      must(file, (text) => `${text}      - uses: ./.github/actions/local\n`, ['WORKFLOW_UNREVIEWED_ACTION']);
    }
  });
  await t.test('privilege guard: expressions are limited and never inside run commands', () => {
    for (const file of ['labs-policy.yml', 'labs-checks.yml']) {
      must(file, (text) => `${text}      - run: echo \${{ github.event.pull_request.title }}\n`, ['WORKFLOW_EXPRESSION']);
      must(file, (text) => `${text}      - run: |\n          echo \${{ github.event.pull_request.number }}\n`, ['WORKFLOW_EXPRESSION']);
      must(file, (text) => text.replace('github.event.pull_request.number }}', 'github.head_ref }}'), ['WORKFLOW_EXPRESSION']);
    }
  });
  await t.test('privilege guard: forged check or status creation', () => {
    must('labs-checks.yml', (text) => `${text}      - run: gh api repos/o/r/check-runs -f name=x\n`, ['WORKFLOW_CHECK_FORGERY']);
    must('labs-checks.yml', (text) => `${text}      - run: curl -X POST https://api.github.com/repos/o/r/statuses/abc\n`, ['WORKFLOW_CHECK_FORGERY']);
    must('labs-checks.yml', (text) => `${text}      - uses: actions/github-script@${'b'.repeat(40)}\n`, ['WORKFLOW_CHECK_FORGERY', 'WORKFLOW_UNREVIEWED_ACTION']);
    must('labs-policy.yml', (text) => `${text}      - run: node -e "octokit.rest.checks.create({})"\n`, ['WORKFLOW_CHECK_FORGERY']);
    // KNOWN LIMIT (documented, not a test of safety): a name assembled at run time in shell is not recognised by text matching;
    // the write-permission ban above is what actually stops such a call from succeeding.
    expectCodes(edit('labs-checks.yml', (text) => `${text}      - run: node -e "console.log('labs-' + 'pol' + 'icy')"\n`), []);
  });
  await t.test('developer PR: unreadable or oversized changed reviewed workflow fails closed', () => {
    const base = { branch: 'feature/wf', changes: [{ path: `${WF}labs-checks.yml`, status: 'M', type: 'file' }] };
    expectCodes(checkSnapshot({ snapshot: snapshot(base) }), ['WORKFLOW_UNREADABLE']);
    const nul = snapshot(base); nul.workflows = { [`${WF}labs-checks.yml`]: null }; expectCodes(checkSnapshot({ snapshot: nul }), ['WORKFLOW_UNREADABLE']);
    const big = snapshot(base); big.workflows = { [`${WF}labs-checks.yml`]: 'x'.repeat(200001) }; expectCodes(checkSnapshot({ snapshot: big }), ['WORKFLOW_UNREADABLE']);
  });
  await t.test('the real reviewed workflows pass their own collision guard', () => {
    for (const file of ['labs-policy.yml', 'labs-checks.yml']) {
      const state = snapshot({ branch: 'feature/wf', changes: [{ path: `${WF}${file}`, status: 'M', type: 'file' }] }); state.workflows = { [`${WF}${file}`]: realWorkflow(file) };
      expectCodes(checkSnapshot({ snapshot: state }), []);
    }
  });
  await t.test('snapshot validation rejects malformed workflows maps', () => {
    for (const workflows of [[], 'x', { 'scripts/x.yml': 'a' }, { [`${WF}a.yml`]: 5 }]) { const state = snapshot({ head: draftHead }); state.workflows = workflows; assert.throws(() => validateSnapshot(state), /invalid PR snapshot/); }
  });
  for (const gate of ['scripts/labs-media-check.mjs', 'scripts/labs-prepare-image.py', 'scripts/requirements-labs-media.txt']) {
    await t.test(`media gate file ${gate}: developer PR warns, CMS PR is rejected`, () => {
      const dev = snapshot({ branch: 'feature/media-gate', changes: [{ path: gate, status: 'M', type: 'file' }] });
      const result = checkSnapshot({ snapshot: dev }); expectCodes(result, []);
      assert(result.findings.some((item) => item.code === 'GATE_FILES_CHANGED' && item.level === 'warn' && item.path === gate));
      const cms = snapshot({ base: { x: art('x') }, head: { x: art('x', 'draft') } }); cms.changes.push({ path: gate, status: 'M', type: 'file' });
      assert(checkSnapshot({ snapshot: cms }).findings.some((item) => item.code === 'CMS_UNRELATED_CHANGE' && item.path === gate));
    });
  }
  for (const bad of ['cms/labs/My_Post','cms/labs/Upper', 'cms/other/x', 'cms/labs/x/y', 'cms/labs/', 'cms/labs/-x', 'cms/x', 'cms/labs/x..y']) {
    await t.test(`unexpected CMS branch name ${bad}`, () => expectCodes(run({ branch: bad, head: draftHead }), ['CMS_BRANCH_INVALID']));
  }
  await t.test('fork branch named cms/... is not a CMS branch and not an invalid-name error', () => expectCodes(run({ branch: 'cms/other/x', repos: ['o/r', 'fork/r'], head: draftHead }), []));
  await t.test('non-main base branch', () => expectCodes(run({ baseRef: 'release', head: draftHead }), ['BASE_BRANCH_UNSUPPORTED']));
  await t.test('symlink, submodule and other object types are rejected in CMS PRs', () => {
    for (const type of ['symlink', 'submodule', 'executable', 'other']) {
      const state = snapshot({ head: draftHead }); state.changes[0].type = type; expectCodes(checkSnapshot({ snapshot: state }), ['CMS_UNRELATED_CHANGE']);
    }
  });
  await t.test('traversal and non-NFC paths are rejected', () => {
    for (const bad of ['content/labs/media/../../index.html', 'content/labs/media/é.png']) {
      const state = snapshot({ head: draftHead }); state.changes.push({ path: bad, status: 'A', type: 'file' }); expectCodes(checkSnapshot({ snapshot: state }), ['CMS_UNRELATED_CHANGE']);
    }
  });
  await t.test('deleting the article from a CMS PR is rejected', () => {
    const state = snapshot({ base: { x: art('x', 'published') }, head: {}, changes: [{ path: 'content/labs/x.md', status: 'D', type: 'file' }] });
    expectCodes(checkSnapshot({ snapshot: state }), ['CMS_UNRELATED_CHANGE', 'PUBLICATION_NOT_AUTHORISED']);
  });
});

test('label prefix is configurable and must match', async (t) => {
  const base = { base: { x: art('x') }, head: { x: art('x', 'published') } };
  await t.test('custom prefix honoured', () => expectCodes(run({ ...base, labels: ['my-cms/pending_publish'] }, { labelPrefix: 'my-cms' }), []));
  await t.test('default-prefix labels ignored under a custom prefix', () => expectCodes(run({ ...base, labels: ['pending_publish'] }, { labelPrefix: 'my-cms' }), ['PUBLICATION_NOT_AUTHORISED']));
  await t.test('unrelated labels never count', () => expectCodes(run({ ...base, labels: ['other/pending_publish', 'pending_publish-extra'] }), ['PUBLICATION_NOT_AUTHORISED']));
});

test('media references use the renderer normalisation: bare, relative, query, encoded and case variants', async (t) => {
  assert.equal(normaliseMediaRef('./media/a.png?v=1#x'), 'a.png'); assert.equal(normaliseMediaRef('/labs/media/a.png'), 'a.png'); assert.equal(normaliseMediaRef('a.png'), 'a.png');
  assert([...mediaRefKeys('My%20Pic.PNG')].includes('my pic.png'));
  const forms = [
    ['bare filename', 'pic.png', '![alt](pic.png)'], ['relative media path', 'pic.png', '![alt](media/pic.png)'], ['dot-relative media path', 'pic.png', '![alt](./media/pic.png)'],
    ['public path', 'pic.png', '![alt](/labs/media/pic.png)'], ['query string', 'pic.png', '![alt](media/pic.png?v=2)'], ['hash', 'pic.png', '![alt](pic.png#top)'],
    ['title text', 'pic.png', '![alt](media/pic.png "caption")'], ['percent-encoded name', 'my pic.png', '![alt](my%20pic.png)'], ['case difference', 'Pic.PNG', '![alt](pic.png)'],
    ['unicode normalisation', 'café.png', '![alt](café.png)'],
  ];
  for (const [name, mediaFile, markdown] of forms) await t.test(`published article body: ${name}`, () => {
    const changes = [{ path: `content/labs/media/${mediaFile}`, status: 'M', type: 'file' }];
    const published = { y: art('y', 'published', { body: markdown }) };
    expectCodes(run({ branch: 'feature/media', base: published, head: published, changes }), ['PUBLICATION_NOT_AUTHORISED']);
  });
  for (const cover of ['pic.png', 'media/pic.png', './media/pic.png', '/labs/media/pic.png']) await t.test(`published cover_image ${cover}`, () => {
    const published = { y: art('y', 'published', { cover }) };
    expectCodes(run({ branch: 'feature/media', base: published, head: published, changes: [{ path: 'content/labs/media/pic.png', status: 'M', type: 'file' }] }), ['PUBLICATION_NOT_AUTHORISED']);
  });
  await t.test('media referenced only by a draft article is not live-affecting', () => {
    const draft = { y: art('y', 'draft', { body: '![alt](pic.png)' }) };
    expectCodes(run({ branch: 'feature/media', base: draft, head: draft, changes: [{ path: 'content/labs/media/pic.png', status: 'M', type: 'file' }] }), []);
  });
  await t.test('unreferenced media is not live-affecting', () => {
    const published = { y: art('y', 'published', { body: '![alt](other.png)' }) };
    expectCodes(run({ branch: 'feature/media', base: published, head: published, changes: [{ path: 'content/labs/media/pic.png', status: 'M', type: 'file' }] }), []);
  });
  await t.test('media change goes through once the matching CMS PR is Ready', () => {
    const published = { y: art('y', 'published', { body: '![alt](pic.png)' }) }; const edited = { y: art('y', 'published', { body: '![alt](pic.png)\n\nNew sentence.' }) };
    const changes = [{ path: 'content/labs/media/pic.png', status: 'M', type: 'file' }, { path: 'content/labs/y.md', status: 'M', type: 'file' }];
    expectCodes(run({ branch: 'cms/labs/y', base: published, head: edited, changes, labels: ['pending_publish'] }), []);
    expectCodes(run({ branch: 'cms/labs/y', base: published, head: edited, changes }), ['PUBLICATION_NOT_AUTHORISED']);
  });
});

test('snapshot validation fails closed', async (t) => {
  const good = snapshot({ head: { x: art('x') } });
  assert.doesNotThrow(() => validateSnapshot(good));
  for (const [name, mutate] of [
    ['wrong schema', (s) => { s.schema = 2; }], ['closed PR', (s) => { s.pr.state = 'closed'; }], ['missing draft flag', (s) => { delete s.pr.draft; }],
    ['short head sha', (s) => { s.pr.headSha = 'abc'; }], ['bad merge base', (s) => { s.mergeBase = 'zz'; }], ['labels not strings', (s) => { s.pr.labels = [1]; }],
    ['unknown change status', (s) => { s.changes[0].status = 'R'; }], ['article key outside content/labs', (s) => { s.articles.head['scripts/x.md'] = 'x'; }], ['article text not string', (s) => { s.articles.head['content/labs/z.md'] = 5; }],
  ]) await t.test(name, () => { const copy = structuredClone(good); mutate(copy); expectCodes(checkSnapshot({ snapshot: copy }), ['INPUT_INVALID']); });
  await t.test('null snapshot', () => expectCodes(checkSnapshot({ snapshot: null }), ['INPUT_INVALID']));
});

test('live PR state overrides a replayed event and detects superseded commits', async (t) => {
  const event = { number: 5, draft: false, baseSha: BASE_SHA, headSha: HEAD_SHA, baseRef: 'main', headRef: 'cms/labs/x', baseRepo: 'o/r', headRepo: 'o/r', labels: ['sveltia-cms/pending_publish'], state: 'open' };
  const live = (over = {}) => ({ number: 5, state: 'open', draft: false, labels: [{ name: 'sveltia-cms/pending_publish' }], head: { sha: HEAD_SHA, ref: 'cms/labs/x', repo: { full_name: 'o/r' } }, base: { ref: 'main', repo: { full_name: 'o/r' } }, ...over });
  await t.test('unchanged state passes through', () => { const r = applyLivePr(event, live()); assert.deepEqual(r.findings, []); assert.deepEqual(r.pr.labels, ['sveltia-cms/pending_publish']); });
  await t.test('label removed after the event was queued', () => { const r = applyLivePr(event, live({ labels: [] })); assert.deepEqual(r.pr.labels, []); });
  await t.test('PR converted back to draft', () => assert.equal(applyLivePr(event, live({ draft: true })).pr.draft, true));
  await t.test('head moved ⇒ STALE_EVENT', () => assert.deepEqual(applyLivePr(event, live({ head: { sha: 'c'.repeat(40), ref: 'cms/labs/x', repo: { full_name: 'o/r' } } })).findings.map((f) => f.code), ['STALE_EVENT']));
  await t.test('closed PR ⇒ PR_NOT_OPEN', () => assert.deepEqual(applyLivePr(event, live({ state: 'closed' })).findings.map((f) => f.code), ['PR_NOT_OPEN']));
  await t.test('different PR number or malformed live data ⇒ INPUT_INVALID', () => {
    for (const bad of [live({ number: 6 }), { invalid: true }, null, live({ labels: 'x' }), live({ draft: 'no' })]) assert.deepEqual(applyLivePr(event, bad).findings.map((f) => f.code), ['INPUT_INVALID']);
  });
  await t.test('live base branch change is honoured', () => assert.equal(applyLivePr(event, live({ base: { ref: 'release', repo: { full_name: 'o/r' } } })).pr.baseRef, 'release'));
});

async function artifactDir({ title = 'Hi', description = 'Short', publicText = '' } = {}) {
  const root = await mkdtemp(path.join(SCRATCH, 'artifact-')); const publicDir = path.join(root, 'public'); const contentDir = path.join(root, 'content');
  for (const name of ['index.html', '404.html', 'robots.txt', 'sitemap.xml', 'labs/index.html', 'labs/assets/labs.css', 'labs/admin/index.html', 'labs/admin/config.yml']) { await mkdir(path.dirname(path.join(publicDir, name)), { recursive: true }); await writeFile(path.join(publicDir, name), name === 'index.html' ? publicText : 'x\n'); }
  await mkdir(contentDir, { recursive: true }); await writeFile(path.join(contentDir, 'draft-note.md'), art('draft-note', 'draft', { title }).replace(/description: .*/, `description: ${description}`));
  return { publicDir, contentDir, root };
}

test('artifact guard: .env matching and draft-text leak thresholds', async (t) => {
  for (const [name, expected] of [['x.envelope.png', false], ['labs/environment.html', false], ['venv/readme.txt', false], ['.env', true], ['.env.local', true], ['sub/.env', true], ['sub/.env.production', true], ['key.pem', true], ['id_rsa', true], ['id_rsa.pub', true], ['package.json', true], ['labs/admin/config.yml', false], ['other.yml', true], ['notes.md', true]]) {
    await t.test(`${name} => ${expected ? 'forbidden' : 'allowed'}`, () => assert.equal(isForbiddenArtifactFile(name), expected));
  }
  await t.test('short generic draft title/description appearing elsewhere is not a leak', async () => {
    const fixture = await artifactDir({ title: 'Hi', description: 'Short', publicText: 'Hi there. Short and sweet.' }); assert.deepEqual(await checkArtifact(fixture), []);
  });
  await t.test('a distinctive draft title is still a leak', async () => {
    const fixture = await artifactDir({ title: 'A distinctive draft headline', publicText: 'A distinctive draft headline' }); assert((await checkArtifact(fixture)).some((item) => item.code === 'ARTIFACT_DRAFT_LEAK'));
  });
  await t.test('the draft slug path is always a leak, however short the title', async () => {
    const fixture = await artifactDir({ publicText: 'see /labs/draft-note/ now' }); assert((await checkArtifact(fixture)).some((item) => item.code === 'ARTIFACT_DRAFT_LEAK'));
  });
  await t.test('a preview-shaped artifact (what a GitHub PR build produces by default) fails the guard', async () => {
    const fixture = await artifactDir(); await writeFile(path.join(fixture.publicDir, 'labs/index.html'), '<meta name="robots" content="noindex"><div>PREVIEW – not published</div>');
    assert((await checkArtifact(fixture)).some((item) => item.code === 'ARTIFACT_PREVIEW_MARKER'));
  });
});

test('policy CLI: exit status, annotations and fail-closed input handling', async (t) => {
  const cli = (args) => runNodeCli(path.join(ROOT, 'scripts/labs-ci-check.mjs'), args, { env: { PATH: process.env.PATH } });
  const write = async (data) => { const file = path.join(await mkdtemp(path.join(SCRATCH, 'cli-')), 'snapshot.json'); await writeFile(file, typeof data === 'string' ? data : JSON.stringify(data)); return file; };
  await t.test('authorised publication passes', async () => {
    const file = await write(snapshot({ base: { x: art('x') }, head: { x: art('x', 'published') }, labels: ['pending_publish'] }));
    const result = cli(['policy', '--snapshot', file, '--label-prefix', 'sveltia-cms']); assert.equal(result.status, 0, result.stdout); assert.match(result.stdout, /labs-ci-check: PASS/); assert.match(result.stdout, /--print-expected x/);
  });
  await t.test('unauthorised publication fails with a sanitised GitHub annotation', async () => {
    const file = await write(snapshot({ base: { x: art('x') }, head: { x: art('x', 'published') } }));
    const result = cli(['policy', '--snapshot', file]); assert.equal(result.status, 1); assert.match(result.stdout, /^::error file=content\/labs\/x\.md::PUBLICATION_NOT_AUTHORISED:/m); assert.match(result.stdout, /labs-ci-check: FAIL/);
  });
  await t.test('gate-file warnings are annotations, not failures', async () => {
    const result = cli(['policy', '--snapshot', await write(snapshot({ branch: 'feature/gate', changes: [{ path: 'scripts/labs-ci-check.mjs', status: 'M', type: 'file' }] }))]);
    assert.equal(result.status, 0); assert.match(result.stdout, /^::warning file=scripts\/labs-ci-check\.mjs::GATE_FILES_CHANGED:/m);
  });
  for (const [name, content] of [['unparseable snapshot', '{not json'], ['empty object', '{}'], ['closed PR', snapshot({ head: { x: art('x') }, state: 'closed' })]]) await t.test(name, async () => {
    const result = cli(['policy', '--snapshot', await write(content)]); assert.equal(result.status, 1); assert.match(result.stdout, /INPUT_INVALID/);
  });
  await t.test('missing snapshot file fails closed', () => { const result = cli(['policy', '--snapshot', path.join(SCRATCH, 'missing.json')]); assert.equal(result.status, 1); assert.match(result.stdout, /INPUT_INVALID/); });
  await t.test('missing arguments and unknown commands fail', () => {
    assert.notEqual(cli(['policy']).status, 0); assert.notEqual(cli(['nope']).status, 0); assert.notEqual(cli(['policy', '--snapshot']).status, 0);
  });
});
