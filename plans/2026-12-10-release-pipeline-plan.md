# Release pipeline plan (2026-12-10)

Goal: ship the app as it is on origin/main (420e052): signed, notarized, updater working. No feature work.

## Audit (current state)
- CI exists: `.github/workflows/release-mac.yml` (workflow_dispatch: bump, publish, notes; arm64; codesign/spctl/stapler/minisign checks; publishes to `pi0neerpat/scribular-tauri-releases`).
- Runbook already exists: `docs/RELEASING.md`. Scripts: `scripts/bump-version.mjs`, `scripts/make-latest-json.mjs` (darwin-aarch64 only).
- Updater endpoint: `https://github.com/pi0neerpat/scribular-tauri-releases/releases/latest/download/latest.json` (tauri.conf.json:71). Updater driven from Rust (`src-tauri/src/update/mod.rs`).
- AS12-AS17 defined in `plans/parity/05-auto-update.md:159-169` (only full listing); evidence in `plans/evidence/update.md`, all pending.

## Status
- Updater key configured in `tauri.conf.json`. The private key is at `~/.tauri/scribular-updater.key` with mode 600, the password is in Keychain under `scribular-tauri-updater`, and both updater GitHub Actions secrets are set.
- Release CI is pinned to Rust 1.99.1 to preserve the llama-cpp-sys dylib build layout.
- Dry run [48638443042](https://github.com/pi0neerpat/scribular-tauri/actions/runs/48638443042) compiled the app, ran Developer ID signing, then stopped at Apple notarization with HTTP 403 because a required agreement was missing or expired. The release verification step did not run.
- The Mac host only has the Scribular Local Dev signing identity. Use CI for production signing.
- The separate Tauri feed repository returned HTTP 404 and `RELEASES_REPO_TOKEN` is absent. The runbook is in `docs/RELEASING.md`; the workflow targets macOS arm64.

## Remaining steps
1. Have the Apple Developer Account Holder accept the pending agreement, then rerun with `publish=false` to verify the build, signing, notarization, stapling and signed updater artifacts.
2. Verify a signed old-to-new update using the isolated macOS test user and record applicable AS12–AS17 results.
3. After publication authorization, provision the public feed repository and put its scoped write token in the source repository's GitHub Actions secret `RELEASES_REPO_TOKEN`.
