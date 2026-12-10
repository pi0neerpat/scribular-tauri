# Release pipeline plan (2026-12-10)

Goal: ship the app as it is on origin/main (420e052): signed, notarized, updater working. No feature work.

## Audit (current state)
- CI exists: `.github/workflows/release-mac.yml` (workflow_dispatch: bump, publish, notes; arm64; codesign/spctl/stapler/minisign checks; publishes to `pi0neerpat/scribular-tauri-releases`).
- Runbook already exists: `plans/RELEASING.md`. Scripts: `scripts/bump-version.mjs`, `scripts/make-latest-json.mjs` (darwin-aarch64 only).
- Updater endpoint: `https://github.com/pi0neerpat/scribular-tauri-releases/releases/latest/download/latest.json` (tauri.conf.json:71). Updater driven from Rust (`src-tauri/src/update/mod.rs`).
- AS12-AS17 defined in `plans/parity/05-auto-update.md:159-169` (only full listing); evidence in `plans/evidence/update.md`, all pending.

## Gaps
1. Updater pubkey placeholder (tauri.conf.json:70); no keypair; GH secrets TAURI_SIGNING_PRIVATE_KEY(+_PASSWORD) missing.
2. Repo `pi0neerpat/scribular-tauri-releases` does not exist; secret RELEASES_REPO_TOKEN missing. (`scribular-releases` exists = Electron feed, must stay isolated.)
3. Host keychain has no Developer ID identity and no notarytool profile -> local notarized builds impossible; CI has APPLE_* secrets (set 2026-11-03/04, last green run 2026-11-04).
4. Docs live in plans/RELEASING.md, not docs/.
5. arm64 only (by design, document it).

## Steps
1. Generate updater keypair; private key `~/.tauri/scribular-updater.key` (chmod 600), password in macOS keychain (service `scribular-tauri-updater`). Pubkey -> tauri.conf.json. Set GH secrets TAURI_SIGNING_PRIVATE_KEY(_PASSWORD) from those.
2. Dispatch release-mac.yml with publish=false on this branch (AS12): build, sign, notarize, staple, tar.gz+sig, latest.json, minisign verify.
3. Local updater test (old -> new) with a local static server and local dev signing (AS13-style, not notarized).
4. Move/update runbook to docs/RELEASING.md.
5. PR. Stop before creating the releases repo / publishing.
