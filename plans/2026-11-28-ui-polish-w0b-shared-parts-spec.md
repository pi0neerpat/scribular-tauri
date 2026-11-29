# UI polish W0b: shared parts and the Settings window — Tauri spec
Status: draft for cwf; Date: 2026-11-28

## Summary
- **What:** one set of Mac-style building blocks (buttons, switch, segmented control, grouped cards, badges, callouts, sheets, popovers, sidebar rows, toolbar, key caps, meters, icons) in `src/lib/ui/`, proven by rebuilding the Settings window frame, its tabs, the General pane and the License pane.
- **Why:** every screen task (W1–W7) assembles these parts instead of restyling native controls one by one. Settings is the smallest real screen that uses most of them.
- **User-visible change:** Settings opens as a small fixed-size window with an icon toolbar (General, Appearance, Recording, Keyboard Shortcuts, License), a pane title, and grouped cards with switches. General and License look like the design. The other panes keep their content until W7a/W7b.
- **Size / risk:** L, one PR (split into two if the diff passes ~1,500 lines: parts first, Settings second). Risk: uitest scenarios click tabs by name; renaming or re-roling them breaks 20+ scenarios.
- **Needs from Patrick:** none (covered by the approved UI polish design).

## User workflow
```mermaid
flowchart LR
  A[Scribular ▸ Settings… ⌘,] --> B[Small window, icon toolbar tabs]:::changed
  B --> C[General: grouped cards with switches]:::changed
  B --> D[License: trial, key, Buy in cards]:::changed
  B --> E[Appearance / Recording / Shortcuts: content unchanged, new frame]:::changed
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:** nothing new to learn. Same panes, same controls, Mac-standard look.

---

## Intent (why users need it; who)
Parent design: `plans/2026-11-28-ui-polish-design.md` (approved by Patrick, 2026-11-28; read Decisions and "W0b parts"). Task W0b, second of 11 polish tasks; it depends on W0a (merged in `a61b769`), whose tokens (`--theme-*`, type scale, radii, shadows in `src/theme.css`) it must use. Gap source: `plans/ui-polish/visual-gaps-shell-shortcuts-theme.md` ("Shared primitives still needed", app-shell row "07 Settings window", "Settings stays standard", "Rust / window config"). Design: `Scribular/docs/design/app-shell/README.md` §7 and `screens/07-settings-window.png`.

## Tauri state today (what exists, what is missing, with file refs)
- No `src/lib/ui/` directory; no shared components. Every screen uses raw `<button>`, `<fieldset>`, checkboxes and radios.
- `src/lib/components/Settings.svelte` (358 lines): `<section class="theme-settings" style:--theme-accent=…>` (`:231`, correct per theme spec R9), `<h2>Settings</h2>`, a `<nav aria-label="Settings categories">` of five `<button aria-pressed>` tabs (`:233-237`), then `<fieldset>`s per pane: Recording (`:246-262`, `:297-318`), General Updates (`:265-284`), General alerts (`:286-296`), General Privacy & diagnostics and the DEV-only Developer fieldset (`:325-340`), and window-level alerts (`:343-357`). Appearance, License and Shortcuts are child components (`:321-323`).
- `src/lib/components/LicenseSettings.svelte` (95 lines): `<fieldset><legend>License` with trial text, key `<input>`, Save, Remove/confirm, purchase link, `role="status"` message.
- `src-tauri/src/shell/menu.rs:171` builds the settings window: title "Scribular Settings", 680×560, default title bar, resizable.
- `src/theme.css` (after W0a): tokens and an underline on pressed/selected buttons wrapped in `:where()` so parts can override it.
- uitest scenarios click tabs by accessible name, e.g. `click "Keyboard Shortcuts"` (15×), `click "Recording" in "Settings categories"` (4×), `click "General"`. Unit tests: `settings-model-progress.svelte.test.ts`, `license-settings.svelte.test.ts`, `appearance-pane.svelte.test.ts`, `shortcuts-settings.svelte.test.ts`.

## Goals / Non-goals / Anti-goals
**Goals:**
- Every part in the parent design's "W0b parts" list exists in `src/lib/ui/`, uses only tokens, works in Light, Dark and V1, and has one component test.
- The Settings window matches screen 07: overlay title bar, centred pane title, icon toolbar tabs with accent-tinted selected tab, grouped cards with switches.

**Non-goals:**
- Restyling the Recording pane block, `ShortcutsSettings.svelte` (W7a) or `AppearancePane.svelte` (W7b). They render inside the new frame unchanged.
- Using the parts in any main-window screen (W1–W6).
- Native NSToolbar or vibrancy.

**Anti-goals:**
- Changing the accessible name or role of any Settings tab, checkbox or button that a scenario or unit test targets. A switch stays `role="switch"` on an `<input type="checkbox">` (or keeps checkbox role) with the same label text.
- Letting a theme restyle Settings beyond the accent (theme spec R9).
- Hard-coded colors in parts (`#8884` and similar); every color is a `--theme-*` token or a system color.
- Adding a dependency.

## Requirements (numbered R1..)
### Shared parts (`src/lib/ui/`)
- **R1** Buttons: one `Button` with variants `pill` (gray), `primary` (accent fill, `--theme-on-accent` text), `destructive` (red text), `link`; plus `IconButton` (round). Native `<button>` underneath; passes through `disabled`, `title`, `aria-*`.
- **R2** `Switch`: green when on (system green), native checkbox semantics so `label` text stays the accessible name and `click "<label>"` still toggles it.
- **R3** `SegmentedControl`: keeps radio or tab semantics (`role="radiogroup"`/`radio` or `tablist`/`tab`, with `aria-checked`/`aria-selected`), overrides the `theme.css` underline.
- **R4** `Card` (grouped inset card), `FormRow` (title, caption, trailing control, hairline between rows), `SectionLabel` (left label, optional right label).
- **R5** `Badge` (capsule, gray or blue) and `Callout` (info / warning(amber) / error), with `role` passed through (`status` or `alert`).
- **R6** `Sheet` and `Alert` with scrim (focus trapped, Escape = Cancel, Cancel default for destructive), `Popover` (arrowed) and `Menu` (`role="menu"`/`menuitem`, keyboard navigable).
- **R7** `SidebarRow`, `SectionHeader`, `SearchField`, and `Toolbar` (52px, `data-tauri-drag-region`, controls stay clickable).
- **R8** `KeyCap` and `RecorderField` (visual only; behavior stays in its owner).
- **R9** `LevelMeter`, `ProgressBar` (wraps `<progress>` so `aria-label` and value stay), `Spinner`, `Ring`.
- **R10** Icon set: inline SVG components in `src/lib/ui/icons/`, drawn to SF Symbols proportions, `currentColor`, `aria-hidden` by default. At least: gear (General), paintbrush (Appearance), mic (Recording), keyboard (Keyboard Shortcuts), license/card (License), record dot, doc, search, chevron down, ellipsis, plus, trash, sparkles (coach).
- **R11** `src/lib/ui/index.ts` exports every part. Each part has one component test (`src/lib/ui/*.svelte.test.ts`) that renders it and checks its role/name and one state (disabled, checked, selected, open).

### Settings window
- **R12** `menu.rs` settings builder: `titleBarStyle(Overlay)`, `hidden_title(true)`, fixed size (not resizable, no maximize), size fitting the design (≈ 640×480; builder's call within the PNG's proportions). Title string stays "Scribular Settings" for the window list.
- **R13** Settings frame: a top drag region with the current pane's name as the centred title, then a toolbar row of icon tabs (icon over label) for General, Appearance, Recording, Keyboard Shortcuts, License, a hairline, then the pane. The `<h2>Settings</h2>` heading goes. The selected tab gets an accent-tinted rounded background and accent icon/label, not the underline.
- **R14** Tabs keep `<nav aria-label="Settings categories">`, `<button>` role, `aria-pressed`, the exact label text, and the `disabled` rule for `navigationLocked`. The pane switch logic and `shell://settings-pane` handling are unchanged.
- **R15** General pane uses `Card` + `FormRow` + `Switch`: "Show summarization complete alert", "Check for updates automatically" with "Current version:" caption, the update status and buttons, "Send usage and error reports" with Copy diagnostics / View logs, the notifications callout, and the DEV-only Developer card. Label texts stay as they are today (copy changes belong to the screen's own design review, not this task) unless app-shell §7 names the exact copy; if it does, update code and tests to match and note it in the PR.
- **R16** License pane (`LicenseSettings.svelte`) uses the same parts: trial status row, key field + Save (`primary`), Remove with its confirm (`destructive`), purchase link (`link`), `role="status"` message as a `Callout`. Names and behavior unchanged.
- **R17** Window-level alerts in Settings (summary availability, permission denied, error) render as `Callout`s with their existing roles and buttons.
- **R18** Recording, Appearance and Keyboard Shortcuts panes render inside the new frame without restyling (their files and the Recording block are owned by W7a/W7b). Only the frame around them changes.

## Acceptance scenarios (numbered AS1..; Given/When/Then; tagged automated or manual with evidence method)
- **AS1** (automated, `log/db/state`) Component tests for every part in R1–R10 pass (`npm test`), each checking role/name and one state. Covers R1–R11.
- **AS2** (automated, `log/db/state`) A vitest test greps `src/lib/ui/**/*.svelte` for hex/rgb color literals and fails if any exist outside `icons/` fill-less SVG. Covers the no-hard-coded-colors anti-goal.
- **AS3** (automated, `log/db/state`) Existing Settings unit tests (`settings-model-progress`, `license-settings`, `appearance-pane`, `shortcuts-settings`) pass unchanged or with only selector updates that keep the same accessible names. Covers R14–R18.
- **AS4** (automated, `ui-script`) Debug bundle with `SCRIBULAR_SKIP_LICENSE=1`: open Settings (⌘,), click each of the five tabs by name in "Settings categories", and `expect` one known label per pane (e.g. "Current version:", "Keyboard Shortcuts" content, "License"). Toggle "Check for updates automatically" by its label and see it flip. Covers R2, R13–R16.
- **AS5** (automated, `ui-script`) `cwf screenshot` of Settings ▸ General, Recording and License in Default Light, plus General in Default Dark and Scribular V1, placed next to `Scribular/docs/design/app-shell/screens/07-settings-window.png` in the task evidence. Must show overlay title bar, centred pane title, icon tabs with tinted selection, grouped cards with switches, fixed-size window, and accent-only theming in V1. Covers R12, R13, R15, R16.
- **AS6** (automated, `log/db/state`) `npm test`, `npm run check`, `cargo test`, `swift test --package-path tools/uitest`, and every existing uitest scenario that touches Settings (`grep -l 'Settings categories\|"Keyboard Shortcuts"\|"General"' tools/uitest/scenarios`) pass. Covers the accessibility anti-goal.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Modules (the only files this task may change):**
  - `src/lib/ui/**` (new)
  - `src/lib/components/Settings.svelte`: frame, tabs, General pane, window-level alerts. Do not restyle the Recording `{#if category === 'Recording'}` blocks.
  - `src/lib/components/LicenseSettings.svelte`
  - their existing unit tests, only where selectors must change
  - `src-tauri/src/shell/menu.rs`: the settings `WebviewWindowBuilder` only
  - `src/theme.css`: only to add a token a part needs that W0a missed (note each one in the PR)
- **Commands & events:** none new.
- **Migration:** none.
- **Spec author's calls:**
  - Parts are plain Svelte 5 components with `$props()`; no context stores or theming API of their own.
  - Tabs stay `button[aria-pressed]` rather than `tab`, to keep 20+ scenarios stable; visual style is the toolbar-tab look.
  - Settings is five panes (Appearance included), per the parent design, though app-shell §7 shows four.
  - `Sheet`, `Popover`, `Menu`, `SidebarRow`, `Toolbar`, `KeyCap`, meters are built and tested here but first used by W1–W7. Keep them minimal; owners extend them.

## Dependencies and security check
**New dependencies: none.**

## Out of scope
- Main-window toolbar, sidebar, alert region restyle: W1.
- Recording pane and Shortcuts pane restyle: W7a. Appearance pane: W7b.
- Any copy change outside General and License.

## Depends on / interacts with (other specs by slug)
- **2026-11-28-ui-polish-design:** parent.
- **2026-11-28-ui-polish-w0a-foundation-spec** (merged `a61b769`): tokens this task consumes.
- W1, W2, W5a, W7a, W7b branch from `main` after this merges.

## Decisions for Patrick (with recommended default)
None. Every call follows the approved parent design.

## Size (S/M/L, rough days) and suggested PR split if > ~1 PR
**L, about 2–3 days.** One PR; if it passes ~1,500 changed lines, split: (1) `src/lib/ui/` parts + tests, (2) Settings window.

## Execution notes (optional)
- 2026-11-28:
  - Reviewer: Cubic. Harness: hermes for build, verify and review (same as W0a).
  - For uitest, build a debug bundle and run with `SCRIBULAR_SKIP_LICENSE=1` (see `watcher-config.json` `operator_note`).
  - Touch only the files listed under Modules.
