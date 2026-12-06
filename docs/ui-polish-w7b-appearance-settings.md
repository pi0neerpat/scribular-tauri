# UI polish W7b: Appearance settings

Shipped in PR #93 ("Polish Appearance settings"). Spec: `plans/ui-polish/w7b-appearance-settings.md`. Builds on the shared parts in `src/lib/ui/` (see `docs/ui-polish-w0b-shared-parts.md`) and the persisted state in `docs/theme-appearance-state.md`.

## What it does

- Redraws the Settings Appearance pane to the approved design, with no new commands, events, data or migrations.
- Theme card: four preview tiles (Default, Scribular V1, Sage, My Theme) with a mini window (surface, sidebar, accent bar, record disc). My Theme shows "from <origin>" or a dashed "+" tile when none is saved. A "Light or dark" row uses a `SegmentedControl` (Automatic, Light, Dark) with a caption ("Follows your Mac.", or "Scribular V1 is always dark, like the original app."). "Customize…" copies the selected theme into My Theme.
- Replace: customizing when My Theme already exists opens a "Replace My Theme?" `Sheet` (Cancel, Replace). Cancel leaves the saved state alone.
- Colors card: round accent swatches (Same as your Mac, Blue, Purple, Pink, Red, Orange, Yellow, Green, Graphite, plus a custom color well) with the chosen name as a caption (V1 shows "Scribular V1 blue"), and tint swatches (None, Warm, Cool, Sage, Rose).
- Background picture card: tiles for None, Stars ("Can move"), Dawn, Sea Glass and Linen, "Your picture" for an imported one, and "Choose…". "or drop a picture here" stays. Stars shows an "Animated motion" `Switch`; other pictures show Blur and Brightness (Darker to Lighter) sliders.
- Footer: "Reset to <origin>" and "Shows right away. Pictures stay on this Mac."
- Built-in themes keep Colors and Background read-only (dimmed) until Customize, as before.

## How it works

- Files: `src/lib/components/AppearancePane.svelte` and `appearance-pane.svelte.test.ts`. No other source files changed.
- Preview tiles are drawn from `resolveAppearance` for both light and dark and switch with `prefers-color-scheme`, so they show the real preset colors, sidebar and picture. An unavailable owned picture is not drawn in the tile.
- Selecting, customizing, resetting and edits go through the same `saveAppearance` updaters, `selectPreset`, `customize` and `resetMyTheme` as before. The mode control and sliders still restore the committed value if a save fails.
- Accessible names are kept or made explicit: tiles are buttons named by theme or picture with `aria-pressed`; swatches are named ("Blue", "Warm", "Custom accent"); sliders are "Blur" and "Brightness"; groups are "Accent" and "Tint"; the mode control is "Appearance mode".
- Changed wording and roles: "Customize" is now "Customize…", the mode is radios instead of a select, the picture is tiles instead of a select, the replace dialog is a `Sheet`.
- V1 stays dark-only: the mode control is disabled while V1 is selected, and it follows the resolved mode after Customize.
- Swatch and preview colors that are fixed art (Stars dots, accent hues) are literals; surfaces and text use theme tokens, so Settings' own palette is unaffected apart from the accent.

## Config and data

None. Theme storage is unchanged: `appearance_v1` in the `settings` table, the `appearance://changed` event and the owned `Backgrounds/` folder behave as in `docs/theme-appearance-state.md` and `docs/theme-background-pictures.md`.

## How to test it

- Unit: `npm test`, including `src/lib/components/appearance-pane.svelte.test.ts` (mode control, built-in read-only state, Customize, Stars with motion then Dawn sliders, Reset to the source preset, Replace cancel versus confirm); `npm run check`; `cargo test`.
- Native checks require a signed debug build. See `CLAUDE.md` and `tools/uitest/README.md`. From the repository root, run `SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest tools/uitest/scenarios/w7a-settings-palette-radio.uitest --app "/path/to/Scribular.app"` for the Settings palette check. The scenarios under `tools/uitest/scenarios/` also include `theme-pr3-as9-surfaces`, `theme-pr3-as10-live-updates`, `theme-pr3-as10-save-failure`, `theme-pr3-as11-picture-import`, `theme-pr3-as12-fallback-and-gates`, `theme-pr3-as12-missing-picture`, and `theme-pr3-as12-read-only-fallback`.

## Known limits

- The pane is a single scrolling column; the preview tiles are fixed-size art, not live renders of the window.
- Swatch colors are fixed design values; "Same as your Mac" is a rainbow swatch, not the current system accent.
