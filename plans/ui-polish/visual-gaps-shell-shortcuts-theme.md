# Visual gaps: app-shell, keyboard-shortcuts, theme (re-checked against scribular-tauri HEAD 1f6ad05)
Paths relative to /Users/admin/Projects/Scribular/scribular-tauri. Sizes: S <0.5d, M ~1d, L multi-day.
Supersedes the 05c9f23 survey. Removed items listed at the end.

## What theme p2/p3 delivered (functional theming; NOT visual polish)
- src/theme.css (36 lines, imported in main.ts): :root color-scheme light dark, font-family system-ui, --system-scheme; `.theme-window` (surface/text, padding 0 1rem 1rem), `.theme-paper` (solid surface for words), `.theme-settings`, accent-color + --focus-ink focus ring, aria-pressed/aria-current underline (inset 2px bottom bar), dialogs forced to system scheme.
- App.svelte:376-379 sets inline vars --theme-text/--theme-surface(tint)/--theme-accent/--theme-record + color-scheme from $effectiveAppearance. Settings.svelte:231 sets --theme-accent only (right per design).
- ThemeBackground.svelte (picture or Stars canvas, blur/brightness), BackgroundAnimation.svelte (now motion-driven, still fixed rgba(120,150,190,.6) stars), bundled src/assets/backgrounds dawn/linen/sea-glass.jpg, `scribular-bg:` scheme + CSP updated (tauri.conf.json:27), src-tauri/src/backgrounds.rs.
- AppearancePane.svelte (158 lines): functionally complete (presets, Light/dark, Customize/Reset, replace dialog, accent, custom color, tint, picture, choose/drop, blur/brightness, Animated motion, error alerts).
- Token consumers today: only theme.css, App.svelte header, SessionHistory aside (color-mix surface + backdrop-filter blur 16px), RecordView .record-plate and .record-action, SampleBanner, AppearancePane drop border.

## Token layer status: PARTLY DONE
Exists: 4 theme vars (--theme-surface/-text/-accent/-record), --focus-ink, --system-scheme, solid `.theme-paper` convention, picture layer (z-index:-1 fixed), accent-color on native controls, frosted sidebar/record plate via backdrop-filter (CSS only, no native vibrancy).
Still needed (nothing below exists): sidebar bg token distinct from window (V1 #1a1a1a, Sage #f1efe9), page bg/border tokens (V1 #0d0d0d/#2a2a2a), secondary text (#888/#999), heading color (#bfdff1), selected-row bg/border token (rgba(5,125,205,.25) + 1px accent), separator, card bg/radius/control radius/height tokens, text-on-accent. resolveAppearance() (appearance.ts) outputs only tint/text/accent/record/dark/background, so V1/Sage per-surface colors cannot be expressed yet: needs extending resolveAppearance + a CSS var per surface. No component outside the five above uses any token; ~all other component colors are fixed (#8884 hairlines etc.). Font is system-ui (not -apple-system SF 13px base). Still no button/switch/card/badge/sheet/toolbar primitives (list at bottom).

## TOPIC 3: theme

| Screen | Component file:line | Remaining visual gaps | Size |
|---|---|---|---|
| 01 Appearance pane | AppearancePane.svelte:94-158 (style: 4 lines) | Whole layout is HTML fieldsets/`<select>`/buttons/native color input/range, vs design: preview-picture tiles (Default, Scribular V1, Sage, dashed My Theme "from Default") with blue selection ring; segmented Automatic/Light/Dark with captions ("Follows your Mac.", V1 "always dark" note) vs `<select>` "Appearance mode"; "Customize…" link-button + caption "Copies this theme into My Theme." vs plain "Customize"; Accent row = 9 circular swatches + "+" + caption (vs `<select>` + color input; labels "Blue" etc. vs "Scribular V1 blue"/"Same as your Mac" caption); Window tint = 5 swatches (none = slashed) vs select; Background = thumbnail grid (None, Stars w/ play badge "Can move", Dawn, Sea Glass, Linen, Choose…) vs select + "Choose Picture…" + "or drop a picture here" text; Blur/Brightness sliders with Darker/Lighter labels and Stars-only Animated motion switch (checkbox now); built-in preset values shown dimmed (currently just disabled controls); footer "Reset to <preset>" pill + info "Shows right away. Pictures stay on this Mac." (Reset is a bare "Reset" button inside Theme legend, no footer, no copy); replace dialog is plain `<dialog>` with copy "Replace My Theme with a copy of this theme?" vs design "Replace My Theme? / Your current picture and colors will be replaced."; error copy check "This picture couldn't be opened. Try a JPEG, PNG or HEIC file." Needs preview tile art (thumbnails for 4 presets + 4 pictures; bundled JPEGs exist for dawn/linen/sea-glass, none for stars tile/preset tiles). | L |
| 02-04 Scribular V1 main/note/recording | App.svelte, SessionHistory.svelte, RecordView.svelte, SummaryPanel.svelte, LiveTranscript.svelte | Window black + stars now work via tint/#000, text #e8eef1, accent #057dcd. Missing: sidebar #1a1a1a (sidebar uses window tint at 94% + blur), blue-bordered selected row, "Recording · 12:04" subtitle row in sidebar (check), page #0d0d0d + #2a2a2a border (.theme-paper uses window tint, no border/radius except `.content.theme-paper` .75rem), pale-blue headings/live-transcript (#bfdff1) in solid dark box with radius, stars colors recolored to V1 (BackgroundAnimation still rgba(120,150,190,.6)). Needs token extension above. | M |
| 05-08 Background picture | ThemeBackground.svelte, SessionHistory.svelte:291, RecordView.svelte:569 | Picture layer + blur/brightness + frosted record plate + solid paper exist. Remaining: sidebar uses CSS backdrop-filter (design says "standard sidebar material"): decide vs real vibrancy; `.theme-window` padding `0 1rem 1rem` leaves picture gutters/inset around content instead of a full-bleed window; main content block `.theme-paper` card margins (.75rem) look like web cards; check legibility of toolbar title and sidebar rows over pictures (headings on picture unprotected: h2 group labels sit on blurred sidebar only). | M |
| 09 My Theme colors | AppearancePane + token layer | Accent only recolors native controls via accent-color and focus ink; design shows accent in selected sidebar row, primary buttons, switches, links; tint now changes window only (sidebar derived 94%). | M |
| Settings stays standard | Settings.svelte:231 | OK (only --theme-accent applied; but Settings still has no window/body surface styling or dark treatment beyond color-scheme). | S |

theme remaining: 5 gap rows, ~L+M+M+M+S => ~5-7 days (was 8-12; token plumbing and picture layer done).

## TOPIC 1: app-shell

| Screen | Component file:line | Remaining visual gaps | Size |
|---|---|---|---|
| 01 Main window shell | App.svelte:388-436 (main), 452-456 (style) | Dev scaffolding STILL rendered: `<header>Scribular</header>` (:392, now with surface bg), `<h1>{version.name} {version}</h1>` (:404), "Loading…" (:408), `<p>Heartbeat: {beats}</p>` (:433, inside new `<footer class="theme-paper">`). Those and the notice/error paragraphs are now wrapped in `.theme-paper` bars (padding .5rem 1rem, margin .75rem) so they are more prominent, still not in design. Interrupted-recording `<p>` banner removed from App.svelte (moved into sidebar "More"/recover path; no band in design). No content toolbar (22px bold title, style popup pill, trial pill). traffic-light/drag region hack unchanged. | M |
| 01 Sidebar | SessionHistory.svelte:207-258, style 288-308 | UNCHANGED except aside bg now surface-tinted + blur: still `70vh` bordered aside with 1rem padding, `<strong>/<time>/<span>` rows with hr separators, "•••" `<details>`, text status ("Writing…"), "Sample" as plain text, "✓" plain, Search placeholder "Search sessions" (design "Search"), no icons, no selected pill (only aria-current underline from theme.css), Delete All… left-aligned default button (not full-width red bottom bar), Settings button + TrialBadge in sidebar (not in design). `gap:1rem` grid, no full-height. | L |
| 01 Record screen | RecordView.svelte (style grew, .record-plate/.record-action added at :569-573) | Some work landed (plate, red action using --theme-record). Still check against screen 01: 88px ring, "Click to record" caption, segmented In the room/On a call, source popup pill, "Your note will be written in Brief DAP." (owned by record/onboarding reviewers). | M (shared) |
| 02 Note style menu / 05 first-note tip | StylePicker.svelte (55 lines), SummaryPanel.svelte (style 493-~520 still minimal: tablist/textarea/actions) | Popup pill with doc icon + chevron, check-marked menu, TipKit arrow popover: none. SummaryPanel grew +478 lines (tabs Note/Transcript/Audio, undo) but CSS is still bare. | M |
| 03 Note Styles | NoteStyles.svelte:293-300 | Unchanged: bare list/checkboxes, no toolbar buttons (blue primary "+ New from Example Note…"), no capsule badges, no switches, no grouped card. | L |
| 04 Coach sheet | NoteStyleCoach.svelte, CoachEntry.svelte | Unchanged: no sheet container/scrim primitive. | M |
| 07 Settings window | Settings.svelte:231-250, menu.rs:171 | Unchanged chrome: `<h2>Settings</h2>` + button row (now with theme-ink underline on selected), no toolbar icon tabs, no pane title, no grouped inset cards/switches, fieldsets, long Recording copy (Settings.svelte ~300-318: radio Off/On), Appearance pane is now a 5th tab (done functionally). Window still default 680x560 title bar. | L |
| 08/09 menus | menu.rs | Native, built. Edit now has custom Undo/Redo (shell-undo/redo, menu.rs:463-464). Nothing visual. | S |
| 10 Delete all / 11 Update ready | SessionHistory.svelte confirmDeleteAll, UpdateAlert.svelte | Still unverified whether native alert; sidebar `clearResult` `<p role=status>` unstyled; new inline `role="alertdialog"` "Delete session" confirm at SessionHistory:~263 unstyled. UpdateAlert error `<p>` unstyled. | S |
| 14 License ended | LockedScreen.svelte (now wrapped in `.theme-paper`), TrialBadge.svelte | Still `<main><h1>` + default buttons, inline unstyled dialog; TrialBadge plain button in sidebar. | M |
| Quit confirm | QuitConfirm.svelte:42-45 | Canvas/CanvasText + #0008 veil; not Mac-alert look (theme.css forces system scheme for dialogs, which helps contrast only). | S |
| Window background | theme.css, ThemeBackground | Body/Canvas + tint done; system-ui font, no SF 13px base. | S |

app-shell remaining: ~11 gaps, L (~5-7 days), essentially unchanged by p2/p3 (only surface/blur on sidebar, record plate, scaffold now boxed in theme-paper).

## TOPIC 2: keyboard-shortcuts

| Screen | Component file:line | Remaining visual gaps | Size |
|---|---|---|---|
| 01/02 Shortcuts tab | ShortcutsSettings.svelte (still no `<style>`; only change was native-undo->shell-undo ids at :16) | Unchanged: `<h3>`/`<p>`/checkbox "Enable background shortcut", unstyled `.capture` button, `<dl>` rows, Restore Defaults inline; design: top card w/ switch + caption, "In any app" card with recorder field, grouped menu-shortcut cards with "Menu shortcuts" capsule, right-aligned key glyphs, sticky bottom bar (Restore Defaults + System Settings caption). Label copy: "Start/Stop" vs "Start or Stop", "New Style from Example Note" lacks "…", "Show/Hide Sidebar" vs "Show or Hide"; rows for Settings ⌘, and Scribular Help ⌘? not in labels map. | M |
| 03 Recording a shortcut | same, .capture | Focus ring now comes from theme.css (:focus-visible accent ink) but no field styling or hint copy. | S |
| 04 Conflict warning | absent | Entire callout absent (needs behavior); amber box, triangle, Choose Another/Use Anyway, "You can change this" capsule. | M |
| 05/06 menus | menu.rs | Native; Undo/Redo now custom items (still show ⌘Z/⇧⌘Z via BINDINGS). Verify record-button tooltip/caption "Click to record, or press ⌘R" in RecordView. | S |
| 07 Background recording | recording.rs:115,156 | Notification exists; verify exact body copy. | S |

keyboard-shortcuts remaining: ~6 gaps, M-L (2-3 days), unchanged.

## Shared primitives still needed (none exist; theme.css only has the token seed)
1. Extended tokens (see "Token layer status") + font stack/13px base.
2. Buttons: gray pill, primary (accent fill), destructive (red text), link, segmented control.
3. Green switch (Settings, Note Styles, Shortcuts, Appearance Animated motion).
4. Grouped inset card + form row (title, caption, trailing control, hairlines, section label with right label).
5. Capsule badges (gray/blue); swatch (circle) and preview-tile selectors (new for Appearance).
6. Sidebar row/section header/search field; toolbar with drag region.
7. Sheet/alert container + scrim; arrowed popover.
8. Settings toolbar tabs + icon set.
9. Key-cap/recorder field; amber callout; status/error banner style.

## Rust / window config
- No vibrancy yet: tauri.conf.json has no transparent / macOSPrivateApi / window-vibrancy (grep clean). Sidebar uses CSS backdrop-filter only. Decision needed.
- Settings window (menu.rs:171) unchanged: default title bar, 680x560.
- Done: CSP img-src scribular-bg:, background scheme (backgrounds.rs).
- Main window titleBarStyle Overlay + trafficLightPosition (9,8) unchanged; retune with real sidebar.

## Decisions needed
1. Real vibrancy vs CSS blur (now de facto CSS).
2. Settings tabs: HTML-drawn in overlay-titlebar window vs standard title bar.
3. Sidebar footer: design has only Delete All…; code keeps Settings + TrialBadge + "•••" menus.
4. Banners with no design (encryption notice, tip-load failure, model error, picture-unavailable alert now top of window).
5. Theme still "exploring": V1 definition, background animation default (setting removed; Default now has no stars), Sage worth it; swatch/tile Appearance design is only a mockup.
6. Shortcut label copy (design wins per AGENTS.md).

## Removed vs previous report
- "Theme not applied anywhere / effectiveAppearance unused" - fixed (App.svelte:376, Settings.svelte:231).
- "Appearance pane is one checkbox" - replaced by functional AppearancePane (visual gaps remain, listed above).
- "No global CSS / no color-scheme / no tokens" - partially fixed (theme.css).
- CSP/asset protocol for pictures - done. Picture layer, blur/brightness, frosted record plate - done.
- showBackgroundAnimation checkbox/default conflict - removed from Settings; stars now a background option.
- Interrupted-recovery banner in App.svelte - removed.
