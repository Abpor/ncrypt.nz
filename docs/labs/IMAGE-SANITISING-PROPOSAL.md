# Proposal: sanitise Labs images before they reach a public Git repository

Status: partly implemented in M2 (helper and CI gate, limits 2560 px / 2 MB; see `MEDIA.md`). Publish-time re-encoding is not implemented. Prompted by the D2A rehearsal: an uploaded phone photo (several MB, location EXIF metadata, spaces and a comma in the file name) was committed through Sveltia to a public branch. The Labs builder accepts such a file as-is and would publish the original bytes.

## Key constraint

Sveltia 5.0.3 uploads media from the browser straight to GitHub via the API. Any server-side check (CI, Pages build, a Worker) runs after the object is already in a public repository, and a pull-request ref keeps it reachable even after the branch is deleted. Only controls that act before the browser sends bytes can prevent exposure. Everything else only limits publication.

## Safeguards that can run BEFORE the commit (prevention)

1. **Editor-side rule (works today, no code):** strip metadata and resize before upload (OS "remove properties", or a local `exiftool -all= -P` / `mogrify -strip -resize` step). Procedure only; relies on the editor.
2. **Sanitise-then-upload helper (recommended):** a small local script the editor runs on a file, writing a clean copy to an "outbox" folder: `strip all metadata (including GPS, thumbnails, XMP, ICC optional)`, `auto-orient first, then strip`, resize longest edge to 1920 px, re-encode JPEG q82 / WebP, enforce max 500 KB (fail otherwise), kebab-case the name (`[a-z0-9-]+.ext`, lower case, no spaces). The editor uploads only from the outbox. Needs a documented tool (exiftool or ImageMagick/sharp); no repository change required.
3. **Browser-side processing inside the CMS:** Sveltia 5.x does not strip EXIF itself; a custom preSave hook can in principle re-encode via canvas (which drops EXIF) before upload, but that needs custom CMS code, a hook API check and a different delivery than the pinned CDN script. Evaluate only if editors cannot be trusted to use the helper.
4. **Remove the risky path:** keep `choose_url: false` (done) and use a dedicated media folder only; limit editors to accounts that know the procedure; keep the token's repository scope minimal.
5. **Private staging of media:** for sensitive material, never use the public repo; put media in a private store and publish only the sanitised derivative.

## Safeguards that can only validate AFTERWARDS (detection; cannot prevent exposure)

- **Build gate (recommended, small):** `scripts/build-labs.mjs` / `labs-ci-check.mjs` fail when a referenced image has any EXIF/XMP/IPTC GPS or camera tags, exceeds the size limit (e.g. 500 KB, hard 2 MB), has dimensions above a limit (e.g. 2400 px), has a non-normalised name, or has an extension outside the allow list. This stops publication and fails the PR check, but the bytes are already on GitHub.
- **Publish-time transform:** have the build re-encode and strip every image it copies to `public/labs/media`, so published artifacts are clean even if the source is not. Protects the website; not the repository.
- **Secret/PII scanning:** a CI job that scans every PR for image metadata (GPS tags) and posts a failure. Detects only after upload.
- **Ruleset / CODEOWNERS:** requiring review before merge does not stop a branch push from exposing a blob.

## Recommended minimum

1. Editor procedure + local sanitise helper (item 2), documented in `docs/labs/EDITORIAL.md`.
2. Build gate rejecting GPS/EXIF, oversize images and non-normalised names (post-hoc, but fails closed for publication).
3. Publish-time strip/resize so the website never serves original metadata.
4. Treat any accidental exposure as an incident: close the PR, delete the branch, ask GitHub Support to purge `refs/pull/*` and the blob.

## Open decisions for the owner

- Size and dimension limits (suggested 500 KB / 1920 px, hard cap 2 MB / 2400 px).
- Which tool the helper uses (exiftool + ImageMagick vs a Node `sharp` script) and where it lives.
- Whether a custom CMS pre-upload hook is worth the maintenance.
