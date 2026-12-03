# UI polish W0a: foundation tokens and window chrome

Shipped in PR #78 (merge `a61b769`). Spec: `plans/2026-11-28-ui-polish-w0a-foundation-spec.md`; parent design: `plans/2026-11-28-ui-polish-design.md`.

## What it does
- The main window no longer shows the "Scribular" strip, the version heading, "Loading…" or the Heartbeat line. A 52px drag region replaces the strip. The version stays in Settings ▸ General.
- Alerts, notices and errors render in one region at the top of the content area, with their roles and buttons unchanged. The region uses the system palette, not the app preset.
- `src/theme.css` provides a type scale (13px system base), radii, shadows, `:root` system fallbacks and a zero-specificity selection underline, so later controls can override it.
- `resolveAppearance()` (`src/lib/appearance.ts`) returns per-surface colors for every preset and mode. My Theme surfaces derive from its base tint and accent.
- `src-tauri/tauri.conf.json`: traffic-light position retuned for a full-height sidebar.
- uitest: new `expect-alert` command matches text inside a native accessibility alert (`tools/uitest/Sources/UITestCore/Script.swift`, `AXDriver.swift`).

## Config and data
No new settings or stored data. Appearance choices still come from Settings ▸ Appearance.

## How to test
- `npm test`, `npm run check`, `npm run build`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, `swift test --package-path tools/uitest`.
- Appearance unit tests: `src/lib/appearance.test.ts`.
- UI: build a debug bundle (see `tools/uitest/README.md`) and run the uitest scenarios with `SCRIBULAR_SKIP_LICENSE=1`.

## Known limits
- Components still use hard-coded colors; the W0b and W1–W7 tasks replace them with these tokens.
- No real vibrancy; the sidebar is not yet full height (W1).
