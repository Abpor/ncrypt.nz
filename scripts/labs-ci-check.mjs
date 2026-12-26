#!/usr/bin/env node
// Labs publication-policy and artifact checks (zero dependencies).
//
//   pr        --event <file> [--live-pr <file>] [--repo <dir>]   full PR check (git source + production build)
//   policy    --snapshot <file>                                  metadata-only policy check from API data
//   artifact  --public <dir> [--content <dir>]                   public-artifact guard
//
// `policy` is designed for the trusted pull_request_target workflow: it reads ONLY a JSON snapshot
// fetched from the GitHub API, never runs PR code and never builds PR content.
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, lstat, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildLabs, mediaRefKeys, parseFrontMatter, renderMarkdown } from './build-labs.mjs';

const ARTICLE = /^content\/labs\/([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const CMS_BRANCH = /^cms\/labs\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const TOP_LEVEL = new Set(['404.html', 'apple-touch-icon.png', 'assets', 'creatorops', 'crossborder', 'favicon.ico', 'guides', 'index.html', 'it-ownership-register', 'labs', 'law-firm-ai-it-makeover', 'lithotraq', 'llm.txt', 'policyproof', 'privacy', 'restore-toolkit', 'robots.txt', 'shop', 'sitemap.xml', 'studio-toolkit', 'tools']);
const REQUIRED = ['index.html', '404.html', 'robots.txt', 'sitemap.xml', 'labs/index.html', 'labs/assets/labs.css', 'labs/admin/index.html', 'labs/admin/config.yml'];
const SECRET_PATTERNS = [
  /ghp_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /AKIA[0-9A-Z]{16}/,
  /xox[baprs]-/, /sk-[A-Za-z0-9]{20,}/,
  /CLOUDFLARE_(?:API_)?TOKEN\b/, /CF_API_TOKEN\b/,
];
// Files whose modification changes how publication is decided. CMS PRs may never touch them
// (R2); developer PRs get a warning so a maintainer reviews them deliberately.
const GATE_FILES = new Set([
  '.github/workflows/labs-checks.yml', '.github/workflows/labs-policy.yml',
  'scripts/labs-ci-check.mjs', 'scripts/labs-fetch-pr.mjs', 'scripts/build-labs.mjs', 'scripts/labs-schema.mjs',
  'labs/admin/config.yml',
  // Media-safety gate, its pre-upload helper and the hash-pinned dependency it runs in labs-checks.
  'scripts/labs-media-check.mjs', 'scripts/labs-prepare-image.py', 'scripts/requirements-labs-media.txt',
]);
// Workflow protection. Branch rulesets match required checks by NAME, so no pull request may introduce
// another workflow, or edit a reviewed one so that it emits a check called like another reviewed job.
// The list lives in trusted base-branch code: adding a workflow takes a separate, deliberate PR to this file.
const WORKFLOW_DIR = /^\.github\/workflows\//i;
const REVIEWED_WORKFLOWS = new Map([['.github/workflows/labs-policy.yml', 'labs-policy'], ['.github/workflows/labs-checks.yml', 'labs-checks']]);
const MAX_WORKFLOW_BYTES = 200000;
const codeLines = (text) => text.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');

// D2B.3A privilege guard for the two reviewed workflows. This is a line-oriented TEXT scan, not a YAML
// parser: it fails closed on what it recognises and on what it cannot read, but a determined editor of a
// reviewed workflow could still find a spelling it does not know. The structural controls are (1) the
// read-only permission block, enforced here, (2) the repository default of read-only tokens, and (3) the
// maintainer review that WORKFLOW_CHANGED and GATE_FILES_CHANGED demand.
const EXPECTED_TRIGGER = new Map([['.github/workflows/labs-policy.yml', 'pull_request_target'], ['.github/workflows/labs-checks.yml', 'pull_request']]);
const ALLOWED_EXPRESSIONS = new Set(['github.event.pull_request.number', 'github.token']);
const ALLOWED_USES = /^actions\/(?:checkout|setup-node)@[0-9a-f]{40}$/;
const POLICY_RUN_LINES = new Set([
  'node scripts/labs-fetch-pr.mjs --repo "$GITHUB_REPOSITORY" --pr "$PR_NUMBER" --out "$RUNNER_TEMP/labs-snapshot.json"',
  'node scripts/labs-ci-check.mjs policy --snapshot "$RUNNER_TEMP/labs-snapshot.json" --label-prefix "$LABS_LABEL_PREFIX"',
]);
const PERMISSION_KEY = /^\s+(actions|attestations|checks|contents|deployments|discussions|id-token|issues|models|packages|pages|pull-requests|repository-projects|security-events|statuses):[ \t]*(\S*)/gm;

function privilegeFindings(file, code) {
  const out = []; const add = (codeName, message) => out.push(err(codeName, message, file));
  const lines = code.split('\n');
  const isPolicy = file.endsWith('/labs-policy.yml');
  // Permissions: an explicit top-level read-only block, nothing broader anywhere in the file.
  if (!/^permissions:\s*$/m.test(code) || !/^  contents:\s*read\b/m.test(code) || !/^  pull-requests:\s*read\b/m.test(code)) add('WORKFLOW_PERMISSIONS', 'The workflow must declare a top-level permissions block with contents: read and pull-requests: read.');
  if (/^[ \t]*permissions:[ \t]*\S/m.test(code)) add('WORKFLOW_PERMISSIONS', 'Inline or flow permissions (including read-all/write-all) are refused; use a plain block.');
  for (const [, key, value] of code.matchAll(PERMISSION_KEY)) {
    if (value !== 'read' && value !== 'none') add('WORKFLOW_PERMISSIONS', `Token permission ${key}: ${value} is not allowed; reviewed workflows are read-only.`);
    else if (key !== 'contents' && key !== 'pull-requests') add('WORKFLOW_PERMISSIONS', `Token permission ${key} is outside the reviewed read-only set (contents, pull-requests).`);
  }
  // Secrets and environments.
  if (/\bsecrets\b/i.test(code) || /^\s*environment:/m.test(code)) add('WORKFLOW_SECRETS', 'Reviewed workflows may not reference secrets or deployment environments.');
  // Triggers: exactly one, the reviewed one.
  const onIndex = lines.findIndex((line) => /^on:\s*$/.test(line));
  const triggers = [];
  if (onIndex >= 0) for (const line of lines.slice(onIndex + 1)) { if (/^\S/.test(line)) break; const m = line.match(/^ {2}([A-Za-z_]+):/); if (m) triggers.push(m[1]); }
  if (onIndex < 0 || triggers.length !== 1 || triggers[0] !== EXPECTED_TRIGGER.get(file)) add('WORKFLOW_TRIGGER', `The only allowed trigger is ${EXPECTED_TRIGGER.get(file)} (found: ${triggers.join(', ') || 'unreadable on: block'}). Adding pull_request_target, workflow_run, push, schedule or dispatch triggers needs a prior change to the trusted list.`);
  // Expressions: only the two reviewed ones, and never inside a run command.
  for (const m of code.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) if (!ALLOWED_EXPRESSIONS.has(m[1].trim())) add('WORKFLOW_EXPRESSION', `Expression \${{ ${m[1].slice(0, 60)} }} is not in the reviewed set (github.event.pull_request.number, github.token).`);
  for (let i = 0; i < lines.length; i += 1) {
    const run = lines[i].match(/^(\s*)(?:- )?run:\s*(.*)$/); if (!run) continue;
    const indent = run[1].length; const block = /^[|>]/.test(run[2]);
    if (!block && run[2].includes('${{')) add('WORKFLOW_EXPRESSION', 'An expression inside a run command is a script-injection vector.');
    if (block) for (let j = i + 1; j < lines.length && (lines[j].trim() === '' || lines[j].search(/\S/) > indent); j += 1) if (lines[j].includes('${{')) add('WORKFLOW_EXPRESSION', 'An expression inside a run block is a script-injection vector.');
  }
  // Actions: pinned, from the two reviewed publishers only.
  for (const m of code.matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)) if (!ALLOWED_USES.test(m[1])) add('WORKFLOW_UNREVIEWED_ACTION', `Action ${m[1].slice(0, 80)} is not a SHA-pinned actions/checkout or actions/setup-node.`);
  // Forged check or status creation.
  if (/check[-_]?runs?\b|\/statuses\b|github-script|\bgh\s+api\b|createCommitStatus|checks\.(?:create|update)|repos\/[^\s"']*\/check/i.test(code)) add('WORKFLOW_CHECK_FORGERY', 'The workflow references the Checks or Statuses API; reviewed workflows must not create or update checks.');
  if (isPolicy) {
    // The trusted policy workflow executes exactly two known commands and never touches PR-controlled refs or code.
    if (/^\s*ref:/m.test(code) || /^\s*repository:/m.test(code) || /allow-unsafe-pr-checkout|head_ref|\.head\b|refs\/pull|pull\/\d|working-directory|^\s*path:/m.test(code)) add('WORKFLOW_PR_CODE_EXECUTION', 'labs-policy.yml must check out only the default branch: ref, repository, path, working-directory and any pull-request head reference are refused.');
    const runs = [...code.matchAll(/^\s*(?:- )?run:\s*(.*)$/gm)].map((m) => m[1].trim());
    if (runs.length !== POLICY_RUN_LINES.size || runs.some((command) => !POLICY_RUN_LINES.has(command))) add('WORKFLOW_PR_CODE_EXECUTION', 'labs-policy.yml may run only the two reviewed node commands (fetch the PR as data, evaluate policy); any other or multi-line run is refused.');
    if (/^\s*uses:/m.test(code) && (code.match(/^\s*(?:- )?uses:/gm) || []).length !== 2) add('WORKFLOW_PR_CODE_EXECUTION', 'labs-policy.yml must use exactly the reviewed checkout and setup-node steps.');
  }
  return out;
}

function workflowFindings(changes, source) {
  const findings = [];
  for (const change of changes) {
    if (!WORKFLOW_DIR.test(change.path)) continue;
    findings.push(finding('WORKFLOW_CHANGED', 'warn', 'WORKFLOW CHANGE: this pull request adds, modifies or deletes a GitHub Actions workflow. Review it deliberately; required checks are matched by job name.', change.path));
    const reviewed = REVIEWED_WORKFLOWS.has(change.path);
    if (change.status === 'D') { if (reviewed) findings.push(err('WORKFLOW_GATE_REMOVED', 'A reviewed publication-gate workflow may not be deleted by a pull request.', change.path)); continue; }
    if (!reviewed) { findings.push(err('WORKFLOW_NOT_REVIEWED', 'Only the two reviewed workflows (labs-policy.yml, labs-checks.yml) may be changed; a new or other workflow needs a prior change to the trusted list in scripts/labs-ci-check.mjs.', change.path)); continue; }
    const text = source.workflowText?.(change.path);
    if (typeof text !== 'string' || text.length > MAX_WORKFLOW_BYTES) { findings.push(err('WORKFLOW_UNREADABLE', 'The changed workflow could not be read within limits, so its job names cannot be verified.', change.path)); continue; }
    const code = codeLines(text);
    // Whitespace, quotes and backslashes are stripped first so a name split across lines cannot hide.
    const collapsed = code.replace(/[\s\\"']/g, '').toLowerCase();
    for (const [file, name] of REVIEWED_WORKFLOWS) if (file !== change.path && collapsed.includes(name)) findings.push(err('WORKFLOW_CHECK_NAME_COLLISION', `This workflow mentions "${name}", which belongs to ${file}; a second source of that check name could satisfy a required check.`, change.path));
    if (/^\s*name:.*\$\{\{/m.test(code)) findings.push(err('WORKFLOW_DYNAMIC_JOB_NAME', 'Names must be literal; an expression could construct another job\'s check name.', change.path));
    // The reviewed workflows use plain block YAML. Constructs that can spell a name indirectly are refused (fail closed).
    if (/\\[ux]/.test(code) || /\\[ \t]*$/m.test(code) ||/^\s*["'][^"']*["']\s*:/m.test(code) || /:\s+[&*][\w-]+/.test(code) || /^\s*jobs:\s*[{[]/m.test(code) || /^\s+[\w-]+:\s*\{/m.test(code)) findings.push(err('WORKFLOW_OBFUSCATED_NAME', 'The workflow uses escapes, quoted keys, anchors or flow mappings that could hide a job name; keep it plain block YAML.', change.path));
    findings.push(...privilegeFindings(change.path, code));
  }
  return findings;
}

const MIN_LEAK_LENGTH = 12;
export const DEFAULT_BASE_REF = 'main';
export const DEFAULT_LABEL_PREFIX = 'sveltia-cms';

export function finding(code, level, message, filePath) {
  return { code, level, ...(filePath ? { path: filePath } : {}), message };
}

export function sanitiseAnnotation(value) {
  return String(value).replace(/[\r\n]+/g, ' ').replaceAll('::', ':').slice(0, 4000);
}

function git(repo, args, encoding = 'utf8') {
  return execFileSync('git', ['-C', repo, ...args], { encoding, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function modeType(mode) {
  if (mode === '100644') return 'file';
  if (mode === '100755') return 'executable';
  if (mode === '120000') return 'symlink';
  if (mode === '160000') return 'submodule';
  return 'other';
}

export function parseRawDiff(buffer) {
  const fields = buffer.toString('utf8').split('\0');
  const changes = [];
  for (let i = 0; i < fields.length && fields[i];) {
    const header = fields[i++];
    const match = header.match(/^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z])\d*$/);
    if (!match || !fields[i]) throw new Error('unexpected git raw diff output');
    const status = match[3];
    changes.push({ status, type: modeType(status === 'D' ? match[1] : match[2]), path: fields[i++] });
  }
  return changes;
}

function safePath(name) {
  return typeof name === 'string' && name === name.normalize('NFC') && !name.split('/').includes('..') && !name.startsWith('/') && !name.includes('\0');
}

function parseArticle(source, name) {
  if (source === null || source === undefined) return { status: 'none', source: null, data: null };
  try {
    const parsed = parseFrontMatter(source, name);
    return { status: parsed.data.status || 'invalid', source, data: parsed.data, body: parsed.body };
  } catch (error) {
    return { status: 'invalid', source, data: null, error };
  }
}

// ---- data sources: the policy is identical whether data comes from git or from the API ----

export class GitSource {
  constructor(repo, baseSha, headSha) { this.repo = repo; this.baseSha = baseSha; this.headSha = headSha; }
  sha(side) { return side === 'base' ? this.baseSha : this.headSha; }
  changes() { return parseRawDiff(git(this.repo, ['diff', '--raw', '-z', '--no-renames', `${this.baseSha}...${this.headSha}`], null)); }
  article(side, name) {
    let text = null;
    try { text = git(this.repo, ['show', `${this.sha(side)}:${name}`]); } catch { text = null; }
    return parseArticle(text, name);
  }
  workflowText(name) { try { return git(this.repo, ['show', `${this.headSha}:${name}`]); } catch { return null; } }
  articlePaths() {
    const names = new Set();
    for (const sha of [this.baseSha, this.headSha]) {
      for (const record of git(this.repo, ['ls-tree', '-r', '--name-only', '-z', sha, '--', 'content/labs']).split('\0')) if (ARTICLE.test(record)) names.add(record);
    }
    return [...names];
  }
}

export class SnapshotSource {
  constructor(snapshot) { this.snapshot = snapshot; }
  changes() { return this.snapshot.changes; }
  workflowText(name) { const map = this.snapshot.workflows; return map && Object.hasOwn(map, name) ? map[name] : null; }
  article(side, name) { return parseArticle(Object.hasOwn(this.snapshot.articles[side], name) ? this.snapshot.articles[side][name] : null, name); }
  articlePaths() { return [...new Set([...Object.keys(this.snapshot.articles.base), ...Object.keys(this.snapshot.articles.head)])].filter((name) => ARTICLE.test(name)); }
}

export function validateSnapshot(snapshot) {
  const bad = (message) => { throw new Error(`invalid PR snapshot: ${message}`); };
  if (!snapshot || snapshot.schema !== 1) bad('schema');
  const pr = snapshot.pr;
  if (!pr || !Number.isInteger(pr.number) || typeof pr.draft !== 'boolean' || pr.state !== 'open') bad('pr (must be open, with number and draft flag)');
  for (const key of ['baseRef', 'headRef', 'baseRepo', 'headRepo']) if (typeof pr[key] !== 'string' || !pr[key]) bad(`pr.${key}`);
  if (!/^[0-9a-f]{40}$/.test(pr.headSha || '') || !/^[0-9a-f]{40}$/.test(snapshot.mergeBase || '')) bad('shas');
  if (!Array.isArray(pr.labels) || pr.labels.some((name) => typeof name !== 'string')) bad('pr.labels');
  if (!Array.isArray(snapshot.changes)) bad('changes');
  for (const change of snapshot.changes) if (!change || typeof change.path !== 'string' || !['A', 'M', 'D'].includes(change.status) || typeof change.type !== 'string') bad('change entry');
  if (snapshot.workflows !== undefined) {
    if (!snapshot.workflows || typeof snapshot.workflows !== 'object' || Array.isArray(snapshot.workflows)) bad('workflows');
    for (const [name, text] of Object.entries(snapshot.workflows)) if (!WORKFLOW_DIR.test(name) || (text !== null && typeof text !== 'string')) bad('workflows entry');
  }
  for (const side of ['base', 'head']) {
    const articles = snapshot.articles?.[side];
    if (!articles || typeof articles !== 'object' || Array.isArray(articles)) bad(`articles.${side}`);
    for (const [name, text] of Object.entries(articles)) if (!ARTICLE.test(name) || typeof text !== 'string') bad(`articles.${side} entry`);
  }
  return snapshot;
}

// ---- media references (shared canonical normalisation lives in build-labs.mjs) ----

function mediaKeysFor(article) {
  const keys = new Set();
  if (!article?.source) return keys;
  const add = (raw) => { for (const key of mediaRefKeys(raw)) keys.add(key); };
  if (article.data?.cover_image) add(article.data.cover_image);
  if (article.body !== undefined) {
    try { renderMarkdown(article.body, { file: 'gate', links: [], registerImage: (raw) => { add(raw); return { url: '/labs/media/gate' }; } }); } catch { /* the conservative scan below still applies */ }
  }
  // Conservative superset: any token that ends in an image extension, incl. ?query, #hash and %-encoded names.
  for (const match of article.source.matchAll(/[^\s()<>"'[\]]+?\.(?:png|jpe?g|webp|gif|svg)(?=[\s)>"'\]?#]|$)/gi)) add(match[0]);
  return keys;
}

function publicationFailures({ cmsSlug, articleSlugs, labelNames, draft, slug }) {
  const failures = [];
  if (cmsSlug !== slug) failures.push(`head branch must be cms/labs/${slug} in the base repository`);
  if (!labelNames.has('pending_publish')) failures.push('pending_publish label is missing');
  if (labelNames.has('draft')) failures.push('draft label is still present');
  if (draft) failures.push('pull request is still a draft');
  if (labelNames.has('pending_review')) failures.push('pending_review label is still present');
  if (articleSlugs.length !== 1 || articleSlugs[0] !== slug) failures.push('exactly this one article may change');
  return failures;
}

// ---- normalising PR metadata ----

const err = (code, message, filePath) => finding(code, 'error', message, filePath);

function normaliseEventPr(event) {
  const pr = event?.pull_request;
  if (!pr || !Number.isInteger(pr.number) || typeof pr.draft !== 'boolean' || !pr.base?.sha || !pr.head?.sha || !pr.base?.ref || !pr.head?.ref || !pr.base?.repo?.full_name || !pr.head?.repo?.full_name || !Array.isArray(pr.labels) || pr.labels.some((label) => typeof label?.name !== 'string')) return null;
  return { number: pr.number, draft: pr.draft, baseSha: pr.base.sha, headSha: pr.head.sha, baseRef: pr.base.ref, headRef: pr.head.ref, baseRepo: pr.base.repo.full_name, headRepo: pr.head.repo.full_name, labels: pr.labels.map((label) => label.name), state: pr.state || 'open' };
}

// The workflow event is a snapshot taken when the run was queued; "Re-run jobs" replays it unchanged.
// A live GET /pulls/{n} result (fetched at job time) overrides labels, draft flag, refs and state, and
// must still describe the very commit that is checked out.
export function applyLivePr(base, live) {
  const findings = [];
  const ok = live && live.number === base.number && live.head?.sha && live.head?.ref && live.head?.repo?.full_name && live.base?.ref && live.base?.repo?.full_name && typeof live.draft === 'boolean' && Array.isArray(live.labels) && live.labels.every((label) => typeof label?.name === 'string') && typeof live.state === 'string';
  if (!ok) return { pr: base, findings: [err('INPUT_INVALID', 'Live pull request state is missing or malformed; refusing to trust the replayed event.')] };
  if (live.head.sha !== base.headSha) findings.push(err('STALE_EVENT', `This run checked out ${base.headSha.slice(0, 12)} but the pull request head is now ${String(live.head.sha).slice(0, 12)}; a newer run must decide.`));
  if (live.state !== 'open') findings.push(err('PR_NOT_OPEN', `Pull request is ${live.state}, not open.`));
  return { pr: { ...base, draft: live.draft, headRef: live.head.ref, baseRef: live.base.ref, baseRepo: live.base.repo.full_name, headRepo: live.head.repo.full_name, labels: live.labels.map((label) => label.name), state: live.state }, findings };
}

// ---- the policy: rules R1-R5 plus branch/base/gate-file guards ----

export function evaluatePolicy({ pr, source, labelPrefix = DEFAULT_LABEL_PREFIX, baseRef = DEFAULT_BASE_REF }) {
  const findings = []; const expected = [];
  if (pr.baseRef !== baseRef) findings.push(err('BASE_BRANCH_UNSUPPORTED', `Labs publication controls only support pull requests into ${baseRef}; this one targets ${pr.baseRef}.`));
  let changes;
  try { changes = source.changes(); } catch (error) { return { findings: [...findings, err('INPUT_INVALID', `Cannot determine the changed files: ${error.message}`)], expected, changes: [], cmsSlug: null, states: new Map() }; }
  const sameRepo = pr.headRepo === pr.baseRepo;
  const branchMatch = sameRepo ? pr.headRef.match(CMS_BRANCH) : null;
  const cmsSlug = branchMatch?.[1] || null;
  if (sameRepo && pr.headRef.startsWith('cms/') && !branchMatch) findings.push(err('CMS_BRANCH_INVALID', `Branch ${sanitiseAnnotation(pr.headRef).slice(0, 120)} is in the cms/ namespace but is not cms/labs/<slug> with a lowercase-kebab slug.`));
  const labels = new Set(pr.labels.filter((name) => name.startsWith(`${labelPrefix}/`)).map((name) => name.slice(labelPrefix.length + 1)));
  const articleChanges = changes.filter((change) => ARTICLE.test(change.path));
  const articleSlugs = articleChanges.map((change) => change.path.match(ARTICLE)[1]);

  if (cmsSlug) {
    let count = 0;
    for (const change of changes) {
      const articleAllowed = change.path === `content/labs/${cmsSlug}.md`;
      const mediaName = change.path.startsWith('content/labs/media/') ? change.path.slice('content/labs/media/'.length) : null;
      const mediaAllowed = mediaName && mediaName === path.basename(mediaName) && IMAGE_EXTENSIONS.has(path.extname(mediaName).toLowerCase());
      if (articleAllowed) count += 1;
      if (!safePath(change.path) || (!articleAllowed && !mediaAllowed) || change.type !== 'file' || (articleAllowed && change.status === 'D')) {
        findings.push(err('CMS_UNRELATED_CHANGE', WORKFLOW_DIR.test(change.path) ? 'CMS pull requests may never add, modify or delete files under .github/workflows/.' : `CMS pull requests may change only content/labs/${cmsSlug}.md and direct image files for that article.`, change.path));
      }
    }
    if (count !== 1) findings.push(err('CMS_UNRELATED_CHANGE', 'A CMS pull request must change exactly one article file.', `content/labs/${cmsSlug}.md`));
  } else {
    for (const change of changes) if (GATE_FILES.has(change.path)) findings.push(finding('GATE_FILES_CHANGED', 'warn', 'This pull request changes publication-gate code or configuration; a maintainer must review it deliberately.', change.path));
    findings.push(...workflowFindings(changes, source));
  }

  const states = new Map();
  for (const change of articleChanges) {
    const base = source.article('base', change.path); const head = source.article('head', change.path);
    states.set(change.path, { base, head });
    if (base.status === 'published' || head.status === 'published') {
      const slug = change.path.match(ARTICLE)[1]; const failures = publicationFailures({ cmsSlug, articleSlugs, labelNames: labels, draft: pr.draft, slug });
      if (failures.length) findings.push(err('PUBLICATION_NOT_AUTHORISED', `Live-affecting article change is not authorised: ${failures.join('; ')}.`, change.path));
    }
  }

  const changedMedia = changes.filter((change) => change.path.startsWith('content/labs/media/'));
  if (changedMedia.length) {
    let articlePaths = [];
    try { articlePaths = source.articlePaths(); } catch (error) { findings.push(err('INPUT_INVALID', `Cannot inspect Labs articles: ${error.message}`)); }
    const refs = new Map();
    for (const articlePath of articlePaths) for (const side of ['base', 'head']) {
      const article = source.article(side, articlePath);
      if (article.status === 'published') for (const key of mediaKeysFor(article)) { if (!refs.has(key)) refs.set(key, new Set()); refs.get(key).add(articlePath.match(ARTICLE)[1]); }
    }
    for (const media of changedMedia) {
      const key = media.path.slice('content/labs/media/'.length).normalize('NFC').toLowerCase();
      for (const slug of refs.get(key) || []) {
        const failures = publicationFailures({ cmsSlug, articleSlugs, labelNames: labels, draft: pr.draft, slug });
        if (failures.length) findings.push(err('PUBLICATION_NOT_AUTHORISED', `Media used by published article ${slug} is live-affecting and not authorised: ${failures.join('; ')}.`, media.path));
      }
    }
  }

  if (labels.has('pending_publish')) {
    if (articleChanges.length === 0) findings.push(err('PUBLISH_LABEL_WITHOUT_ARTICLE', 'pending_publish requires a changed content/labs article.'));
    if (cmsSlug && articleChanges.length > 0) {
      const transition = states.get(`content/labs/${cmsSlug}.md`);
      const target = transition?.head || source.article('head', `content/labs/${cmsSlug}.md`);
      // A published -> unpublished transition is a deliberate withdrawal, not the "Ready but omitted" case.
      if (target.status !== 'published' && transition?.base.status !== 'published') findings.push(err('APPROVED_BUT_NOT_PUBLISHED', 'Ready to publish was selected, but the article status is not published. Set Status = published in the PR.', `content/labs/${cmsSlug}.md`));
      if (target.status === 'published') expected.push(cmsSlug);
    }
  }
  return { findings, expected: [...new Set(expected)].sort(), changes, cmsSlug, states };
}

// ---- unprivileged full check (git source + production-shaped build of the PR head content) ----

async function materialiseHeadContent(repo, sha, destination) {
  await mkdir(destination, { recursive: true });
  const listing = git(repo, ['ls-tree', '-r', '-z', sha, '--', 'content/labs']).split('\0').filter(Boolean);
  for (const record of listing) {
    const match = record.match(/^(\d{6}) blob [0-9a-f]+\t(.+)$/s);
    if (!match || match[1] !== '100644' || !safePath(match[2])) throw new Error(`unsafe Labs tree entry: ${record}`);
    const relative = match[2].slice('content/labs/'.length);
    const target = path.join(destination, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, git(repo, ['show', `${sha}:${match[2]}`], null));
  }
}

export async function checkPullRequest({ event, repo = process.cwd(), labelPrefix = DEFAULT_LABEL_PREFIX, baseRef = DEFAULT_BASE_REF, live = null, tempRoot = process.env.RUNNER_TEMP || os.tmpdir() }) {
  let pr = normaliseEventPr(event);
  if (!pr) return { findings: [err('INPUT_INVALID', 'Pull request event is missing required, trusted fields.')], expected: [] };
  const findings = [];
  if (live) { const applied = applyLivePr(pr, live); pr = applied.pr; findings.push(...applied.findings); if (applied.findings.some((item) => item.code === 'INPUT_INVALID')) return { findings, expected: [] }; }
  const source = new GitSource(repo, pr.baseSha, pr.headSha);
  const result = evaluatePolicy({ pr, source, labelPrefix, baseRef });
  findings.push(...result.findings);
  if (result.changes.some((change) => ARTICLE.test(change.path) && change.status !== 'D') && !findings.some((item) => item.code === 'INPUT_INVALID')) {
    const temp = await mkdtemp(path.join(tempRoot, 'labs-ci-head-'));
    try {
      const contentDir = path.join(temp, 'content/labs'); const outDir = path.join(temp, 'public');
      await materialiseHeadContent(repo, pr.headSha, contentDir); await mkdir(outDir, { recursive: true });
      await buildLabs({ contentDir, outDir, sitemap: path.join(repo, 'sitemap.xml'), adminDir: path.join(repo, 'labs/admin'), cssFile: path.join(repo, 'labs/labs.css'), env: { ...process.env, LABS_BUILD_ROLE: '', LABS_PREVIEW: '', LABS_ENV: '', GITHUB_REF_NAME: '', CF_PAGES_BRANCH: '', BRANCH: '', HEAD_BRANCH: '' } });
    } catch (error) { findings.push(err('CONTENT_INVALID', `Head Labs content does not pass the production build: ${error.message}`)); }
    finally { await rm(temp, { recursive: true, force: true }); }
  }
  return { findings, expected: result.expected, changes: result.changes, cmsSlug: result.cmsSlug };
}

// ---- trusted metadata-only check (API snapshot, no PR code, no build) ----

export function checkSnapshot({ snapshot, labelPrefix = DEFAULT_LABEL_PREFIX, baseRef = DEFAULT_BASE_REF }) {
  let valid;
  try { valid = validateSnapshot(snapshot); } catch (error) { return { findings: [err('INPUT_INVALID', error.message)], expected: [] }; }
  const pr = { number: valid.pr.number, draft: valid.pr.draft, headSha: valid.pr.headSha, baseRef: valid.pr.baseRef, headRef: valid.pr.headRef, baseRepo: valid.pr.baseRepo, headRepo: valid.pr.headRepo, labels: valid.pr.labels, state: valid.pr.state };
  return evaluatePolicy({ pr, source: new SnapshotSource(valid), labelPrefix, baseRef });
}

// ---- artifact guard ----

async function walk(root, relative = '') {
  const output = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const name = path.posix.join(relative.replaceAll(path.sep, '/'), entry.name); const full = path.join(root, name);
    const stat = await lstat(full); output.push({ name, full, stat });
    if (stat.isDirectory() && !stat.isSymbolicLink()) output.push(...await walk(root, name));
  }
  return output;
}

function isText(buffer) { return !buffer.subarray(0, 8192).includes(0); }

export function isForbiddenArtifactFile(name) {
  if (name === 'labs/admin/config.yml') return false;
  return /\.(?:md|mjs|py|sh|ya?ml|pem)$/i.test(name) || /(?:^|\/)package(?:-lock)?\.json$/i.test(name) || /(?:^|\/)\.env(?:\.[^/]*)?$/i.test(name) || /(?:^|\/)id_rsa[^/]*$/i.test(name);
}

export async function checkArtifact({ publicDir, contentDir }) {
  const findings = [];
  let entries;
  try { entries = await walk(publicDir); } catch (error) { return [finding('ARTIFACT_UNREADABLE', 'error', error.message, publicDir)]; }
  for (const entry of await readdir(publicDir, { withFileTypes: true })) if (!TOP_LEVEL.has(entry.name)) findings.push(finding('ARTIFACT_TOP_LEVEL', 'error', `Unexpected top-level artifact entry: ${entry.name}`, entry.name));
  for (const required of REQUIRED) if (!existsSync(path.join(publicDir, required))) findings.push(finding('ARTIFACT_REQUIRED_MISSING', 'error', `Required artifact file is missing: ${required}`, required));
  const forbiddenDir = new Set(['node_modules', 'tests', 'scripts', 'docs', 'content']);
  const texts = [];
  for (const entry of entries) {
    if (entry.stat.isSymbolicLink()) { findings.push(finding('ARTIFACT_SYMLINK', 'error', 'Symlinks are forbidden in the public artifact.', entry.name)); continue; }
    const parts = entry.name.split('/');
    if (entry.stat.isDirectory() && parts.some((part) => forbiddenDir.has(part))) findings.push(finding('ARTIFACT_FORBIDDEN_PATH', 'error', 'Source or dependency directory is forbidden in the public artifact.', entry.name));
    if (entry.stat.isFile()) {
      if (isForbiddenArtifactFile(entry.name) || parts.some((part) => part.startsWith('.git')) || parts.at(-1) === 'premium-audit.json') findings.push(finding('ARTIFACT_FORBIDDEN_FILE', 'error', 'Source, configuration, credential, or audit file is forbidden in the public artifact.', entry.name));
      const data = await readFile(entry.full); if (isText(data)) texts.push({ name: entry.name, text: data.toString('utf8') });
    }
  }
  for (const file of texts) for (const pattern of SECRET_PATTERNS) if (pattern.test(file.text)) { findings.push(finding('ARTIFACT_SECRET', 'error', `Secret-like value detected (${pattern.source}).`, file.name)); break; }
  let nonPublished = []; let published = [];
  try {
    for (const entry of await readdir(contentDir, { withFileTypes: true })) if (entry.isFile() && entry.name.endsWith('.md')) {
      const parsed = parseFrontMatter(await readFile(path.join(contentDir, entry.name), 'utf8'), entry.name);
      (parsed.data.status === 'published' ? published : nonPublished).push(parsed.data);
    }
  } catch (error) { findings.push(finding('ARTIFACT_CONTENT_INVALID', 'error', `Cannot inspect source content: ${error.message}`, contentDir)); }
  if (published.length && !existsSync(path.join(publicDir, 'labs/feed.xml'))) findings.push(finding('ARTIFACT_REQUIRED_MISSING', 'error', 'labs/feed.xml is required when an article is published.', 'labs/feed.xml'));
  const allText = texts.map((file) => `${file.name}\n${file.text}`).join('\n');
  for (const item of nonPublished) {
    // The slug path is always checked; free text only when long enough to be distinctive.
    const distinctive = [item.title, item.description].filter((value) => typeof value === 'string' && value.length >= MIN_LEAK_LENGTH);
    const leaks = [`labs/${item.slug}/`, ...distinctive];
    if (existsSync(path.join(publicDir, 'labs', item.slug)) || leaks.some((value) => allText.includes(value))) findings.push(finding('ARTIFACT_DRAFT_LEAK', 'error', `Non-published article leaked into the public artifact: ${item.slug}`, `labs/${item.slug}`));
  }
  for (const file of texts.filter((item) => item.name.startsWith('labs/') && !item.name.startsWith('labs/admin/'))) if (/PREVIEW – not published|noindex/.test(file.text)) findings.push(finding('ARTIFACT_PREVIEW_MARKER', 'error', 'Preview banner/noindex marker is forbidden in a production-shaped Labs artifact.', file.name));
  const discovery = texts.filter((item) => item.name === 'sitemap.xml' || item.name === 'labs/feed.xml').map((item) => item.text).join('\n');
  for (const item of nonPublished) if (discovery.includes(`/labs/${item.slug}/`)) findings.push(finding('ARTIFACT_DISCOVERY_LEAK', 'error', `Discovery file contains non-published slug: ${item.slug}`));
  return findings;
}

export function printReport(findings, expected = []) {
  for (const item of findings) {
    process.stdout.write(`${JSON.stringify(item)}\n`);
    const level = item.level === 'error' ? 'error' : 'warning';
    process.stdout.write(`::${level}${item.path ? ` file=${sanitiseAnnotation(item.path)}` : ''}::${sanitiseAnnotation(`${item.code}: ${item.message}`)}\n`);
  }
  for (const slug of expected) process.stdout.write(`--print-expected ${slug}\n`);
  const errors = findings.filter((item) => item.level === 'error').length;
  process.stdout.write(`labs-ci-check: ${errors ? 'FAIL' : 'PASS'} (${errors} errors, ${findings.length - errors} warnings)\n`);
  return errors === 0;
}

function parseCli(argv) {
  const command = argv.shift(); const options = {};
  while (argv.length) {
    const key = argv.shift(); if (!key.startsWith('--') || !argv.length) throw new Error(`unknown or incomplete argument: ${key}`);
    options[key.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = argv.shift();
  }
  return { command, options };
}

async function readJson(file, what) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch (error) { throw new Error(`cannot read ${what}: ${error.message}`); }
}

async function main(argv) {
  const { command, options } = parseCli([...argv]);
  const labelPrefix = options.labelPrefix || DEFAULT_LABEL_PREFIX; const baseRef = options.baseRef || DEFAULT_BASE_REF;
  if (command === 'pr') {
    if (!options.event) throw new Error('pr requires --event <path>');
    const event = await readJson(options.event, 'event');
    let live = null;
    if (options.livePr) { try { live = await readJson(options.livePr, 'live PR state'); } catch { live = { invalid: true }; } }
    const result = await checkPullRequest({ event, repo: path.resolve(options.repo || '.'), labelPrefix, baseRef, live });
    if (options.expectedFile) await writeFile(options.expectedFile, result.expected.map((slug) => `${slug}\n`).join(''));
    if (!printReport(result.findings, result.expected)) process.exitCode = 1;
  } else if (command === 'policy') {
    if (!options.snapshot) throw new Error('policy requires --snapshot <path>');
    let snapshot; try { snapshot = await readJson(options.snapshot, 'snapshot'); } catch (error) { snapshot = null; process.stderr.write(`${sanitiseAnnotation(error.message)}\n`); }
    const result = checkSnapshot({ snapshot, labelPrefix, baseRef });
    if (!printReport(result.findings, result.expected)) process.exitCode = 1;
  } else if (command === 'artifact') {
    if (!options.public) throw new Error('artifact requires --public <dir>');
    const findings = await checkArtifact({ publicDir: path.resolve(options.public), contentDir: path.resolve(options.content || 'content/labs') });
    if (!printReport(findings)) process.exitCode = 1;
  } else throw new Error('usage: labs-ci-check.mjs pr|policy|artifact ...');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main(process.argv.slice(2)).catch((error) => { process.stderr.write(`${sanitiseAnnotation(error.message)}\n`); process.exitCode = 1; });
