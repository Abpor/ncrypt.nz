# Article import record

## Status

The D1 release candidate changes `content/labs/sandbox-windows-games-linux.md` to `status: published` with the intended publication date `2026-12-02`. A production candidate build emits its route, landing-page card, feed entry and sitemap entry. This record does not claim that the candidate is live or deployed. An explicit preview export still renders it with `noindex` and the visible preview banner.

## Verified source files

| Source | Task-provided SHA-256 | Locally observed SHA-256 (2026-12-02) |
| --- | --- | --- |
| `original-article-source.md` | `d8298f83ee7edbbbd8c144f04153054342413ee5e20d9bce6cf1489822a16e23` | `d8298f83ee7edbbbd8c144f04153054342413ee5e20d9bce6cf1489822a16e23` |
| `ncrypt-labs-sandbox-windows-games-DRAFT.md` | `03a12ada1c64ee33dfe7837c86124d9166fda1015e4cc0b361956a0fbae31528` | `03a12ada1c64ee33dfe7837c86124d9166fda1015e4cc0b361956a0fbae31528` |
| `IMPORT-NOTES.md` | `e7347d94e3731dc13b9dbbdf045dcc30ebc60dc91bf011529b1fccda7e16f515` | `e7347d94e3731dc13b9dbbdf045dcc30ebc60dc91bf011529b1fccda7e16f515` |

All three locally observed hashes match the verified task-provided hashes. The article was imported from the matching DRAFT, then edited once on 2026-12-02 as recorded below; no supplied source file was modified.

## Exact differences

Compared with the provisional DRAFT:

- Front matter was normalised to the validated schema. The D1 release candidate retains slug `sandbox-windows-games-linux`, category `Gaming`, author `nCrypt Labs`, and the seven supplied tags, while changing the intended publication date from `2026-11-28` to `2026-12-02` and status from `draft` to `published`. Quotes around safe plain scalars and list values were removed; field order follows the schema. The verified source hashes above are unchanged.
- The duplicate body H1 `# How to Sandbox Windows Games on Linux: ClamAV, Proton and Bubblewrap` and its following blank line were removed. The title remains the single generated page H1.
- After the import, the Step 2 settings block was edited once on 2026-12-02 as recorded below. Outside that correction and the duplicate-H1 removal, every other substantive word, link, command, table row, code fence, hard break, and reference is unchanged. The automated import test compares the rendered prose word sequence with the current committed article body.

Compared with the original source, the body differs only by the same duplicate-H1 removal and the Step 2 correction below. Front matter changes are: the original description was replaced with the provisional Labs description; `slug` was retained and reordered; `proposed_path` and `canonical` were removed; author changed from `nCrypt` to `nCrypt Labs`; category changed from `Linux & Security` to `Gaming`; inline tags `[Linux security, Wine, Proton, Bubblewrap, Heronite, ClamAV, XWayland]` became the approved block list `[Linux, Security, Wine, Proton, Bubblewrap, Heronite, ClamAV]`; and status changed from `draft-not-published` to schema value `draft`. The date and title are semantically unchanged.

## D1 editorial correction, 2026-12-02

The Step 2 settings list was made capability-based because the Heronite documentation does not document the exact option labels. The exact imported block was:

```markdown
In Heronite, select the game's settings, open **Sandbox**, and enable **Run in a sandbox**. For an offline single-player game, start with:

- **Internet and local network:** disabled.
- **Write access to the game directory:** disabled.
- **Additional folders exposed to Proton:** disabled.
- **Additional devices:** disabled.
- **Wine prefix:** unique to that game.
```

It was replaced with:

```markdown
In Heronite, open the game's settings, go to **Sandbox**, and enable **Run in a sandbox**. Heronite's documentation says the game then runs through Bubblewrap with no network and no access to your home folder, with exceptions you can grant for the network or for specific folders. The exact options and wording can change between releases, so treat the list below as the capabilities to look for rather than literal menu labels. For an offline single-player game, start with:

- **Network access:** none.
- **Game files:** read-only where possible (our launch log, below, showed a read-only bind for the game directory).
- **Extra host folders:** none.
- **Extra devices:** none beyond what the game genuinely needs.
- **Wine prefix:** unique to that game.
```

## Privacy scan

Local literal scans covered `/home/`, `/root/`, IPv4/IPv6-looking values, credential/token vocabulary, and long token-like strings.

- `/root/`: no occurrence.
- `/home/`: one occurrence, `/path/to/private-sandbox-home /home/user`, inside a generic Bubblewrap example. It is intentionally preserved and requires human review before publication.
- IP/network literals: `127.0.0.1`, `::1`, `0.0.0.0`, and `0.0.0.0:47584`. These are loopback/wildcard examples and an observed example port described in the article; human editorial review is still required.
- Secret tokens or credentials: none found. Shell variables such as `$HOME`, `$LOG`, `$GAME_DIR`, and `$PID` are examples, not values. The words “tokens” and “credentials” occur in explanatory prose only.

The D1 editorial and security review is recorded in `FIRST-ARTICLE-RELEASE.md`. Deployment still requires explicit acceptance of the generic path/IP examples, external references, technical claims, code commands, and intended publication date.
