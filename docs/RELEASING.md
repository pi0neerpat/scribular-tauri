# Tauri releases

`release-mac.yml` builds the Apple signed and notarized arm64 DMG and the Tauri signed updater archive. Run it from `main` with `publish=false` for a verification build. Use `publish=true` only when the DMG and extracted updater bundle pass all signing checks. The workflow creates a draft in `pi0neerpat/scribular-tauri-releases`, uploads the DMG, archive and signature, uploads `latest.json` last, then publishes and commits the version bump and tag to `main`.

## Cutting a release

```sh
gh workflow run release-mac.yml -f bump=patch -f publish=true -f notes="What changed"
```

Use `-f publish=false` for a dry run (builds and verifies, uploads only Actions artifacts). Releases are arm64 only (`darwin-aarch64` in `latest.json`). Releases are CI-only: the host Mac has no Developer ID identity or notary profile, so local builds cannot be notarized.

## Updater signing key

- Private key: `~/.tauri/scribular-updater.key` (mode 600). Its password is in the macOS keychain, generic password service `scribular-tauri-updater` (`security find-generic-password -s scribular-tauri-updater -w`).
- Public key: `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`.
- GitHub Actions secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` hold the same values. Re-set them with:

```sh
gh secret set TAURI_SIGNING_PRIVATE_KEY -R pi0neerpat/scribular-tauri < ~/.tauri/scribular-updater.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD -R pi0neerpat/scribular-tauri
```

Never commit the key or put it in logs. If it is lost, installed copies can never update again (no key rotation in v1): back it up to a password manager. The key is independent from the Apple Developer ID certificate (`APPLE_*` secrets).

Debug and uitest builds use `tools/uitest/tauri-debug-overlay.json`, which sets `bundle.createUpdaterArtifacts=false` so they need no signing key. Any other local `tauri build` needs `TAURI_SIGNING_PRIVATE_KEY` set.

## One-time setup still needed

1. Create the public repo `pi0neerpat/scribular-tauri-releases`.
2. Create a fine-grained token with Contents read/write on that repo only, and set it: `gh secret set RELEASES_REPO_TOKEN -R pi0neerpat/scribular-tauri`.

Keep the Tauri bundle identifier and product name unchanged.

## Publishing and rollback

The feed is public and separate from Electron's `pi0neerpat/scribular-releases`. Never publish Tauri assets to the Electron feed. The first updater-enabled build is the update baseline; older 0.1.0 installs need one manual reinstall.

If a published release is bad, switch that release back to draft in `pi0neerpat/scribular-tauri-releases`. The `/releases/latest/download/latest.json` URL then resolves to the previous published release. Clients already updated do not downgrade; fix forward with a higher version. Never delete the private key to stop updates.

Update installation replaces only the `.app` bundle; data in `app_data_dir` remains in place. SQLite migrations are forward-only, so a rollback binary may encounter a newer database schema. Every release with a database migration must call it out in its release notes and record the compatibility risk here or in its linked migration notes.
