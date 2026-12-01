// Hermetic build environment. GitHub Actions sets GITHUB_REF_NAME=<n>/merge, GITHUB_ACTIONS=true,
// GITHUB_HEAD_REF=... and Cloudflare sets CF_PAGES*; any of them changes the Labs build role.
// Tests that need a role set it explicitly (see tests/labs/build-role.test.mjs).
export const BUILD_ENV_NAMES = [
  'CF_PAGES', 'CF_PAGES_BRANCH', 'CF_PAGES_COMMIT_SHA', 'CF_PAGES_URL',
  'GITHUB_ACTIONS', 'GITHUB_REF_NAME', 'GITHUB_REF', 'GITHUB_HEAD_REF', 'GITHUB_BASE_REF', 'GITHUB_EVENT_NAME',
  'BRANCH', 'HEAD_BRANCH', 'LABS_PREVIEW', 'LABS_ENV', 'LABS_BUILD_ROLE',
];
for (const name of BUILD_ENV_NAMES) delete process.env[name];
