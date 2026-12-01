# Repository migration (2 December 2026)

This repository (`Abpor/ncrypt.nz`) was created with a single clean initial commit. The previous repository, which held the original history, was made private and renamed; no history, pull requests, branches, tags or Actions artifacts were imported.

## Initial commit and production source

Clean initial commit `e65e181` has Git tree `175c6e183b22e0847809f694ab214a5cfc2f3564`. That tree is identical to the tree of legacy production commit `a494071c14e0d616ad71e6b9871089797cc01340`, deployed as Cloudflare deployment `90c0a386-6cde-4c51-97ba-2b275030aef5`. The legacy commit is provenance, not an object that tests or release tooling in this clean-history repository may assume is reachable.

The clean-history audit found these historical references and handled them as follows:

- `tests/labs/bootstrap-inert.test.mjs` depended on legacy commit `a789603`. Only its fourth check (byte-identical build of `a789603` plus the five bootstrap files) needed that commit and was removed in M2. The other three checks (PR #0 file list matches the activation checklist, the policy scripts' import closure stays inside the five files, the five-file tree runs policy standalone) do not need legacy history and were restored.
- The “committed D1 comparison” in `tests/labs/ci-check.test.mjs` depended on legacy commit `3cef8d5`. It was removed in M2. Its still-relevant property—an unlabelled developer path cannot publish—is covered by the fixture-backed policy cases and the current-article publication-gate test in that file.
- `docs/labs/ACTIVATION-CHECKLIST.md`, `docs/labs/CI-TRUSTED-POLICY.md`, `docs/labs/INFRA-EVIDENCE.md`, `docs/labs/OPERATOR-ACTIONS-C2.md`, and `docs/labs/STAGE-A.md` refer to `a789603` as evidence or instructions for the completed legacy bootstrap. They are retained as historical records and are not current clean-repository procedures.
- `docs/labs/FIRST-ARTICLE-RELEASE.md` refers to `3cef8d5` as the base of the completed D1 release. It is retained as a historical release record, not a current base requirement.
- `docs/labs/release/smoke-first-article.sh` refers to `a789603` and `db6078f` to explain deployed response hashes. Its behaviour and hash expectations are unchanged because they describe the deployed artifact.
- `docs/typography/T1-QA.md` and `docs/typography/screenshots/before/README.md` refer to `db6078f` as the historical typography comparison baseline. They remain provenance only.
- No current test, build script or Labs document references `027a4fd` or `7cdda45`; no migration action was required for those names.

All release and rollback references to legacy SHAs are historical only. Current tests use in-repository fixtures or the current tree; current release work must identify reachable commits in this repository and must not use a legacy SHA as a Git base or rollback instruction.

## Known limitations

- **Deployed CMS configuration is stale.** The live `/labs/admin/config.yml` still names the previous repository in `backend.repo`. Do not write content through the live CMS until a build containing the corrected `backend.repo: Abpor/ncrypt.nz` (see the config-port branch) is deployed.
- **Cloudflare Pages Git integration** still references the previous repository's ID. Production deploys remain manual (`wrangler pages deploy public --project-name ncrypt-nz --branch main --commit-hash <sha>`). A separately approved migration is needed to connect this repository.
- **GitHub Pages is disabled** here and must stay disabled; the root `CNAME` file is kept because removal needs a separate review (the `ncrypt.co.nz` domain is redirected by Cloudflare, not GitHub Pages).
- Domain references to `ncrypt.co.nz` in documentation refer to the DNS/redirect domain, not the repository.
- Branch protection / rulesets are not yet configured on this repository.
