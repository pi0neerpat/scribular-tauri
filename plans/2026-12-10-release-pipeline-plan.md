# Release pipeline plan (2026-12-10)

Goal: ship the app as it is on origin/main (420e052): signed, notarized, updater working. No feature work.

## Audit (current state)
- CI exists: `.github/workflows/release-mac.yml` (workflow_dispatch: bump, publish, notes; arm64; codesign/spctl/stapler/minisign checks; publishes to `pi0neerpat/scribular-tauri-releases`).
- Runbook already exists: `docs/RELEASING.md`. Scripts: `scripts/bump-version.mjs`, `scripts/make-latest-json.mjs` (darwin-aarch64 only).
- Updater endpoint: `https://github.com/pi0neerpat/scribular-tauri-releases/releases/latest/download/latest.json` (tauri.conf.json:61). Updater driven from Rust (`src-tauri/src/update/mod.rs`).
- No current dated spec defines updater acceptance criteria (plans/2026-11-16-app-shell-spec.md R8, R11 cover only the auto-check setting and ready alert); the updater test checks behavior in src-tauri/src/update/mod.rs and Settings.svelte (manual check, download, signature rejection, restart to new version, offline error). Formal acceptance evidence in `plans/evidence/update.md` remains incomplete.

## Status
- Updater key configured in `tauri.conf.json`. The private key is at `~/.tauri/scribular-updater.key` with mode 600, the password is in Keychain under `scribular-tauri-updater`, and both updater GitHub Actions secrets are set.
- Release CI is pinned to Rust 1.99.1 to preserve the llama-cpp-sys dylib build layout.
- Dry run [48638443042](https://github.com/pi0neerpat/scribular-tauri/actions/runs/48638443042) stopped at notarization HTTP 403. Patrick accepted the Apple Developer agreement. Dry run [48692226875](https://github.com/pi0neerpat/scribular-tauri/actions/runs/48692226875) then confirmed notarization acceptance and app stapling, but failed when minisign rejected Tauri’s base64-encoded updater signature. PR head `dd57753` contains the verifier correction. Corrected dry run [48829508184](https://github.com/pi0neerpat/scribular-tauri/actions/runs/48829508184) passed. The app and DMG passed strict code-signature, Gatekeeper and staple checks. The latest.json signature verified against the configured updater key, and a corrupted updater archive was rejected.
- The Mac host only has the Scribular Local Dev signing identity. Use CI for production signing.
- The separate Tauri feed repository returned HTTP 404 and `RELEASES_REPO_TOKEN` is absent. The runbook is in `docs/RELEASING.md`; the workflow targets macOS arm64.

## Remaining steps
1. Patrick must grant Accessibility permission to the isolated `uitest` login/session to complete the update install and relaunch test. The feed repository currently returns 404 and `RELEASES_REPO_TOKEN` is absent. Patrick must provision the public `pi0neerpat/scribular-tauri-releases` repository and configure the scoped secret before a staging publish.
2. Verify a signed old-to-new update using the isolated macOS test user and record applicable AS12–AS17 results.
3. After publication authorization, provision the public feed repository and put its scoped write token in the source repository's GitHub Actions secret `RELEASES_REPO_TOKEN`.

## Status 2026-12-10 (orchestrator)
- Dry run 48695938593 (fb1fbcc): DMG + extracted app stapled, codesign strict, spctl "Notarized Developer ID"; latest.json 0.1.1 minisign-verified vs tauri.conf.json pubkey; 1-byte-corrupt tarball rejected.
- In-app (old 0.1.0 debug build → local feed 127.0.0.1:8765, launched as `uitest` with SCRIBULAR_UPDATE_ENDPOINT): bad-sig feed downloaded, no Ready, bundle stays 0.1.0; good feed downloaded and reached Ready (update-ready alert shown). Install/relaunch to 0.1.1 UNVERIFIED: needs a click on the alert; uitest blocked by MISSING Accessibility in the uitest session. Scenarios: ../release-verify/updater-test/scen/.
- Feed repo pi0neerpat/scribular-tauri-releases: 404. RELEASES_REPO_TOKEN: not set.
