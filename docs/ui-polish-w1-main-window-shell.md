# UI polish W1: main window shell

Shipped in PR 85 (merge `384e358`). Spec: `plans/2026-11-30-ui-polish-w1-main-window-shell-spec.md`.

## What it does
- Full-height Mac-style sidebar with a Search field, "New Recording" and "Note Styles" buttons, and date-grouped session history. Rows show status badges and a live recording timer.
- Content toolbar in the main window with the trial pill. The sidebar Settings button is gone. Settings opens with ⌘, or from the trial pill (License category).
- The per-row "•••" menu is now a right-click context menu. Delete follows the same eligibility rules as native delete.
- License, locked, quit and update surfaces use the shared `Alert` and `Sheet` components.

## How it works
- `src/lib/components/SessionHistory.svelte`: sidebar, rows, context menu, recording row, interrupted-recovery page, delete confirm. Progress messages stay in row accessible names, and the scroll region is keyboard focusable.
- `src/App.svelte`: main-window toolbar and notice/error/tip markup only.
- `TrialBadge`, `SampleBadge`, `LockedScreen`, `LicenseGate`, `UpdateAlert` and `QuitConfirm` (all in `src/lib/components/`) were restyled on the shared UI parts.
- Accessible names kept stable for uitest: `aria-label="Sidebar"`, `nav "Main navigation"`, `Search sessions`, "New Recording", "Note Styles", "Recover recording".

## Config and data
No settings, schema or migration changes.

## Testing
- `npm test`, `npm run check`, `cargo test`, `swift test --package-path tools/uitest`.
- Native scenarios use a debug bundle: build with `APPLE_SIGNING_IDENTITY="Scribular Local Dev" npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json`, then `SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest <scenario> --app <Scribular.app>`. Release builds ignore `SCRIBULAR_SKIP_LICENSE`.
- New uitest pieces: scoped `expect-within` / `expect-not-within` assertions, `launch-with-license-checks [timeout]` (see `tools/uitest/README.md`), and `tools/uitest/scenarios/w1-as9-trial-ended.uitest` for the trial-ended screens on a Mac with an expired trial.
- Existing scenarios open Settings with ⌘, instead of clicking the sidebar button.

## Known limits
- Design mismatches against the PNGs (font weights, sidebar padding/margins, "Today" header, trial pill, date format, status badges) are tracked in `plans/ui-polish/2026-12-02-w1-w2-design-followups.md`.
- Several legacy native scenarios fail on `main` too (Settings category, app picker label, Dock/status-item lookup, on-device model); see the PR 85 body.
- The CI additive-guard check is red by design (Decision 6).
- Native menus and alerts (AS10) were not machine-verified.
