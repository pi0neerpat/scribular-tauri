# UI polish W0a: foundation tokens and window chrome — Tauri spec
Status: draft for cwf; Date: 2026-11-28

## Summary
- **What:** one set of colors, type sizes and corner shapes the whole app draws from, plus a clean main window with the developer leftovers removed.
- **Why:** every later polish task builds on these. Without them each screen invents its own colors, and Scribular V1 and Sage can't color the sidebar, page or headings the way their designs show.
- **User-visible change:** the "Scribular" strip, the version heading, "Loading…" and "Heartbeat" disappear from the main window. Text moves to the Mac's 13-point system font. The window frame leaves room for a full-height sidebar.
- **Size / risk:** M, one PR. Risk: removing the frame wrappers hides an alert someone relies on.
- **Needs from Patrick:** none (covered by the approved UI polish design).

## User workflow
```mermaid
flowchart LR
  A[Open Scribular] --> B[Main window: no dev strip, version or heartbeat]:::changed
  B --> C[Pick a theme in Settings ▸ Appearance]
  C --> D[Sidebar, page, headings and selection use the theme's colors]:::changed
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:** nothing new to learn. The window looks less like a developer build. The version stays in Settings ▸ General.

---

## Intent (why users need it; who)
Parent design: `plans/2026-11-28-ui-polish-design.md` (approved by Patrick, 2026-11-28; read its Decisions section). It is task W0a, the first of 11 polish tasks. W0b (shared parts) and all screen tasks build on the tokens defined here. Gap source: `plans/ui-polish/visual-gaps-shell-shortcuts-theme.md` ("Token layer status", theme rows 02–04 and 09, app-shell row "01 Main window shell", "Window background", and the notes on vibrancy and traffic lights).

## Tauri state today (what exists, what is missing, with file refs)
- `src/theme.css` (36 lines, imported in `main.ts`): `color-scheme light dark`, `system-ui` font, `--system-scheme`, `.theme-window`, `.theme-paper`, `.theme-settings`, accent focus ring (`--focus-ink`), an inset underline on every `button[aria-pressed|aria-selected=true]` and `[aria-current]`, and dialogs forced to the system scheme.
- `src/lib/appearance.ts:49` `resolveAppearance()` returns only `dark`, `modeEditable`, `accent`, `tint`, `text`, `record` and the background fields. V1 uses tint `#000000`, text `#e8eef1` and accent `#057dcd`; Sage uses accent `#467c63` (light) or `#59a682` (dark) with the sage tint.
- `src/App.svelte:376-379` puts `--theme-text`, `--theme-surface`, `--theme-accent`, `--theme-record` and `color-scheme` on `.theme-window`. `Settings.svelte:231` sets `--theme-accent` only (correct per theme spec R9).
- Dev scaffolding in `App.svelte`:
  - `<header data-tauri-drag-region>` "Scribular", 30px (`:392`, style `:453`)
  - `<h1>{version.name} {version}</h1>` with `data-testid="version"` (`:404`)
  - "Loading…" (`:408`)
  - `<p>Heartbeat: {beats}</p>` (`:433`)
  - the `.theme-paper` bars wrapping the update alert, the FileVault notice and errors (`:394`, `:430`)
  - No uitest scenario or unit test asserts on any of these; `expect-status-item "Scribular"` targets the menu bar item, not the header.
- `src-tauri/tauri.conf.json` main window: 670×552 min, `titleBarStyle: Overlay`, `hiddenTitle`, `trafficLightPosition {9, 8}`. No transparency or vibrancy (keep it that way).
- Hard-coded colors outside the token layer exist in many components (`#8884` hairlines and so on). Screen tasks replace them; this task only provides the tokens.

**Missing:**
- Per-surface tokens.
- A type scale with the SF 13px base.
- Radii and shadows.
- `:root` fallbacks so Settings and dialogs see defaults.
- A clean main-window frame.
- A traffic-light position that fits a full-height sidebar.

## Goals / Non-goals / Anti-goals
**Goals:**
- Every color a screen needs comes from a token, and every preset or mode sets every token.
- The main window frame is ready for W1's full-height sidebar and toolbar.

**Non-goals:**
- Restyling any component's own markup. That is W0b (shared parts) and the screen tasks W1–W7.
- Building the content toolbar (W1).
- Making the sidebar full height (W1 owns `SessionHistory.svelte`).
- Real NSVisualEffect vibrancy.

**Anti-goals:**
- Changing accessible names or roles.
- Letting a theme restyle the Settings window beyond the accent (theme spec R9).
- Removing an alert, notice or error from the main window instead of just unwrapping it.
- Adding a dependency.

## Requirements (numbered R1..)
### Tokens
- **R1** `resolveAppearance()` also returns these per-surface values:
  - `sidebar`
  - `page`, `pageBorder`
  - `secondaryText`, `heading`
  - `selectedBg`, `selectedBorder`
  - `separator`
  - `card`
  - `onAccent` (text on accent)

  Each is a CSS color string, for every combination of preset and mode: Default light and dark, Scribular V1 (dark only), Sage light and dark, and My Theme in either mode.
- **R2** Scribular V1 values match the design:
  - sidebar `#1a1a1a`
  - page `#0d0d0d`, page border `#2a2a2a`
  - secondary text `#999`, heading `#bfdff1`
  - selected row `rgba(5,125,205,.25)` with a 1px `#057dcd` border

  Sage light uses sidebar `#f1efe9`. Default light and dark follow macOS system colors (window, sidebar, separator, secondary label). My Theme derives from its tint and accent: the selected row is the accent at low alpha, with the accent as its border.
- **R3** `App.svelte` sets each R1 value as a CSS custom property on `.theme-window` (for example `--theme-sidebar`). `theme.css` declares a `:root` fallback for every token, in light and dark (`prefers-color-scheme`), so the Settings window and dialogs get system defaults.
- **R4** `theme.css` defines a type scale: font stack `-apple-system, BlinkMacSystemFont, system-ui, sans-serif`; 13px body base; and named sizes for caption (11), body (13), headline (13 semibold), title (17) and page title (22). It also defines radii (control, card, sheet), control height, and shadows (popover, sheet) as custom properties.
- **R5** The `aria-pressed`, `aria-selected` and `aria-current` underline in `theme.css` stays the default. It is wrapped in `:where()` so a component can override it at specificity 0 (W0b's segmented control and tabs depend on this).

### Main window frame
- **R6** `App.svelte` no longer renders the "Scribular" header strip, the version `<h1>`, "Loading…", or the Heartbeat line and its listener. The `onHeartbeat` API wrapper and the Rust emitter stay. The version stays visible in Settings ▸ General.
- **R7** The update alert, the FileVault notice, the tip-load failure, the picture-unavailable alert and the error paragraphs still render, with their roles (`status`/`alert`) and buttons unchanged. They sit in one alert region at the top of the content area, using token colors, not `.theme-paper` bars. W1 restyles them as callouts later.
- **R8** `<main>` fills the window height, with no page scroll on the body. A 52px top region over the content is a drag region (`data-tauri-drag-region`) with an empty slot that W1 fills with the toolbar. Clicks on controls in that region still work.
- **R9** `trafficLightPosition` is retuned so the traffic lights sit vertically centred in the 52px top region, over where W1's full-height sidebar will start (match app-shell 01's PNG). The window minimum size stays the same.

## Acceptance scenarios (numbered AS1..; Given/When/Then; tagged automated or manual with evidence method)
- **AS1** (automated, `log/db/state`) A vitest test in `src/lib/appearance.test.ts` calls `resolveAppearance()` for the six combinations in R1 and checks:
  - every R1 key is a non-empty color;
  - Scribular V1 matches the R2 values exactly;
  - Sage light's sidebar is `#f1efe9`.

  Covers R1 and R2.
- **AS2** (automated, `log/db/state`) A vitest test reads `src/theme.css` and asserts a `:root` fallback for every `--theme-*` token that `App.svelte` sets, plus the type-scale, radius and shadow properties of R4. It also asserts that the underline rule uses `:where(`. Covers R3, R4 and R5.
- **AS3** (automated, `ui-script`) Given a debug bundle launched with `SCRIBULAR_SKIP_LICENSE=1`, when the main window opens, then `labels` shows no "Heartbeat", no "Loading…" and no version heading, and "Start recording" is reachable. Covers R6.
- **AS4** (automated, `ui-script`) Open Settings ▸ General; "Current version:" shows a version. Covers R6.
- **AS5** (automated, `ui-script`) Capture main-window screenshots in Default Light, Default Dark and Scribular V1 (switched through Settings ▸ Appearance), with `cwf screenshot`, and place them next to `Scribular/docs/design/app-shell/screens/01-*.png` in the task evidence. The screenshots must show:
  - traffic lights centred in the top region, not overlapping content;
  - no dev strip;
  - body text in the system font.

  Covers R8 and R9.
- **AS6** (automated, `ui-script`) Given an update notice or error is present (use an existing uitest path that raises one, such as an existing error-path scenario, or the closest honest stand-in), then it is still shown with its role and button. Label it simulated if no scenario can raise it. Covers R7.
- **AS7** (automated, `log/db/state`) `npm test`, `npm run check`, `cargo test` and the existing uitest scenarios pass.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Modules:**
  - `src/lib/appearance.ts` (extend `resolveAppearance` and its return type)
  - `src/lib/appearance.test.ts`
  - `src/theme.css`
  - `src/App.svelte` (frame only)
  - `src-tauri/tauri.conf.json` (`trafficLightPosition` only)
- **Commands & events:** none. No ts-rs type changes: the resolved appearance is frontend-only.
- **Migration:** none.
- **UI components:** none new. Shared parts are W0b.
- **Spec author's calls:**
  - Token names follow `--theme-<surface>` to match the existing `--theme-text` / `--theme-surface`.
  - Default dark uses macOS dark system colors, so dark mode is supported everywhere (approved design decision).
  - The version is removed from the main window, not moved, because Settings ▸ General already shows it.
  - Keep the Heartbeat backend: removing the Rust emitter is behavior, not polish.

## Dependencies and security check
**New dependencies: none.**

## Out of scope
- Shared parts: W0b.
- The toolbar, the full-height sidebar and restyling the alert region: W1.
- Restyling the Settings window: W0b and W7.
- Recoloring the starfield for V1: W7b.
- Per-component hard-coded colors: the screen task that owns each file.

## Depends on / interacts with (other specs by slug)
- **2026-11-28-ui-polish-design:** the parent design. W0a lands first; every other polish task branches from `main` after it merges.
- **theme p1–p3** (merged): the token layer extends their `resolveAppearance()`; preset logic is unchanged.

## Decisions for Patrick (with recommended default)
None. Every call follows the approved parent design.

## Size (S/M/L, rough days) and suggested PR split if > ~1 PR
**M, about 1–2 days, one PR.**

## Execution notes (optional)
- 2026-11-28:
  - Reviewer: Cubic. Harness: hermes for build, verify and review.
  - For uitest, build a debug bundle and run with `SCRIBULAR_SKIP_LICENSE=1` (see `watcher-config.json` `operator_note`).
  - Touch only the files listed under Modules. Every other file is owned by a later task.
