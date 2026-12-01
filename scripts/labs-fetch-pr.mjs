#!/usr/bin/env node
// Fetch the CURRENT state of a pull request from the GitHub REST API with a read-only token.
//
//   --meta-only   write only the live PR metadata (used by the unprivileged labs-checks workflow
//                 to defeat replayed events)
//   (default)     also write changed files, the merge base and every Labs article at both sides
//                 (used by the trusted labs-policy workflow, which never checks out PR code)
//
// All API responses are untrusted data: nothing from them is used as a filesystem path, a shell
// word or an expression. Output is one JSON file whose path is chosen by the caller.
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const HEX40 = /^[0-9a-f]{40}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ARTICLE = /^content\/labs\/[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const MAX_FILE_PAGES = 30; // GitHub lists at most 3000 files of a PR
const MAX_ARTICLES = 200;
const MAX_WORKFLOWS = 20; // beyond this the policy cannot read a changed reviewed workflow and fails closed

class ApiError extends Error {}

function repoPath(repo) { return repo.split('/').map(encodeURIComponent).join('/'); }

export function createClient({ token, apiRoot = 'https://api.github.com', fetchImpl = globalThis.fetch }) {
  if (!token) throw new ApiError('a read-only GITHUB_TOKEN is required');
  async function request(pathname, { raw = false } = {}) {
    const response = await fetchImpl(`${apiRoot}${pathname}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ncrypt-labs-ci' },
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new ApiError(`GitHub API ${pathname.split('?')[0]} returned ${response.status}`);
    return raw ? response.text() : response.json();
  }
  return { request };
}

function requireString(value, what) { if (typeof value !== 'string' || !value) throw new ApiError(`API response lacks ${what}`); return value; }

export async function fetchPullMeta(client, repo, number) {
  const pr = await client.request(`/repos/${repoPath(repo)}/pulls/${number}`);
  if (!pr) throw new ApiError('pull request not found');
  if (!Number.isInteger(pr.number) || pr.number !== number) throw new ApiError('API returned a different pull request');
  if (typeof pr.draft !== 'boolean') throw new ApiError('API response lacks draft flag');
  if (!Array.isArray(pr.labels)) throw new ApiError('API response lacks labels');
  const headSha = requireString(pr.head?.sha, 'head.sha');
  if (!HEX40.test(headSha)) throw new ApiError('head.sha is not a commit id');
  return {
    number: pr.number, state: requireString(pr.state, 'state'), draft: pr.draft,
    labels: pr.labels.map((label) => ({ name: requireString(label?.name, 'label name') })),
    head: { sha: headSha, ref: requireString(pr.head?.ref, 'head.ref'), repo: { full_name: requireString(pr.head?.repo?.full_name ?? repo, 'head.repo') } },
    base: { ref: requireString(pr.base?.ref, 'base.ref'), repo: { full_name: requireString(pr.base?.repo?.full_name, 'base.repo') } },
  };
}

async function fetchFiles(client, repo, number) {
  const files = [];
  for (let page = 1; page <= MAX_FILE_PAGES; page += 1) {
    const batch = await client.request(`/repos/${repoPath(repo)}/pulls/${number}/files?per_page=100&page=${page}`);
    if (!Array.isArray(batch)) throw new ApiError('file list is not an array');
    files.push(...batch);
    if (batch.length < 100) return files;
  }
  throw new ApiError('pull request has too many changed files to verify');
}

async function listArticles(client, repo, sha) {
  const listing = await client.request(`/repos/${repoPath(repo)}/contents/content/labs?ref=${sha}`);
  if (listing === null) return [];
  if (!Array.isArray(listing)) throw new ApiError('content/labs is not a directory');
  if (listing.length >= 1000) throw new ApiError('content/labs listing may be truncated');
  const names = listing.filter((item) => item?.type === 'file' && typeof item.path === 'string' && ARTICLE.test(item.path)).map((item) => item.path);
  if (names.length > MAX_ARTICLES) throw new ApiError('too many Labs articles to verify');
  return names;
}

async function readArticles(client, repo, sha, names) {
  const out = {};
  for (const name of names) {
    const text = await client.request(`/repos/${repoPath(repo)}/contents/${name.split('/').map(encodeURIComponent).join('/')}?ref=${sha}`, { raw: true });
    if (text !== null) out[name] = text;
  }
  return out;
}

export async function fetchSnapshot({ client, repo, number }) {
  const meta = await fetchPullMeta(client, repo, number);
  const compare = await client.request(`/repos/${repoPath(repo)}/compare/${encodeURIComponent(meta.base.ref)}...${meta.head.sha}`);
  const mergeBase = compare?.merge_base_commit?.sha;
  if (!HEX40.test(mergeBase || '')) throw new ApiError('cannot determine the merge base');
  const files = await fetchFiles(client, repo, number);
  const changes = [];
  for (const file of files) {
    const filename = requireString(file?.filename, 'filename');
    if (file.status === 'renamed') { changes.push({ path: requireString(file.previous_filename, 'previous_filename'), status: 'D', type: 'file' }, { path: filename, status: 'A', type: 'file' }); continue; }
    const status = { added: 'A', modified: 'M', changed: 'M', removed: 'D' }[file.status];
    if (!status) throw new ApiError(`unsupported file status: ${String(file.status).slice(0, 20)}`);
    changes.push({ path: filename, status, type: 'file' });
  }
  // The files API has no object type; Labs-owned paths are checked individually so that a symlink or
  // submodule cannot masquerade as an article or image.
  const headRepo = meta.head.repo.full_name;
  for (const change of changes) {
    if (change.status === 'D' || !change.path.startsWith('content/labs/')) continue;
    const info = await client.request(`/repos/${repoPath(headRepo)}/contents/${change.path.split('/').map(encodeURIComponent).join('/')}?ref=${meta.head.sha}`);
    change.type = info && !Array.isArray(info) && typeof info.type === 'string' ? info.type : 'other';
  }
  // Changed workflow files are read as DATA only (never executed) so the trusted policy can reject job-name collisions.
  const workflows = {};
  for (const change of changes.filter((item) => item.status !== 'D' && /^\.github\/workflows\//i.test(item.path)).slice(0, MAX_WORKFLOWS)) {
    workflows[change.path] = await client.request(`/repos/${repoPath(headRepo)}/contents/${change.path.split('/').map(encodeURIComponent).join('/')}?ref=${meta.head.sha}`, { raw: true });
  }
  const baseNames = await listArticles(client, meta.base.repo.full_name, mergeBase);
  const headNames = await listArticles(client, headRepo, meta.head.sha);
  return {
    schema: 1, mergeBase,
    pr: { number: meta.number, state: meta.state, draft: meta.draft, labels: meta.labels.map((label) => label.name), headSha: meta.head.sha, headRef: meta.head.ref, baseRef: meta.base.ref, headRepo, baseRepo: meta.base.repo.full_name },
    changes, workflows,
    articles: { base: await readArticles(client, meta.base.repo.full_name, mergeBase, baseNames), head: await readArticles(client, headRepo, meta.head.sha, headNames) },
  };
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--meta-only') { options.metaOnly = true; continue; }
    // No --api-root flag on purpose: the token must only ever be sent to https://api.github.com.
    if (!['--repo', '--pr', '--out'].includes(key) || !argv[i + 1]) throw new Error(`unknown or incomplete argument: ${key}`);
    options[key.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = argv[++i];
  }
  return options;
}

async function main(argv) {
  const options = parseArgs(argv);
  if (!REPO.test(options.repo || '')) throw new Error('--repo must be owner/name');
  if (!/^[1-9][0-9]{0,8}$/.test(options.pr || '')) throw new Error('--pr must be a positive integer');
  if (!options.out) throw new Error('--out is required');
  const client = createClient({ token: process.env.GITHUB_TOKEN });
  const number = Number(options.pr);
  const result = options.metaOnly ? await fetchPullMeta(client, options.repo, number) : await fetchSnapshot({ client, repo: options.repo, number });
  await writeFile(options.out, `${JSON.stringify(result)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => { process.stderr.write(`labs-fetch-pr: ${String(error.message).replace(/[\r\n]+/g, ' ').slice(0, 500)}\n`); process.exitCode = 1; });
}
