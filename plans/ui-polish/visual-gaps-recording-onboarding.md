# Visual gaps: recording-and-session, onboarding  (re-checked against HEAD 1f6ad05)

Baseline now: src/theme.css exists (36 lines) with 4 runtime vars set from App.svelte (--theme-surface, --theme-text, --theme-accent, --theme-record), a themed window wrapper (.theme-window / .theme-paper / frosted plates), accent-color + focus ring, ThemeBackground. It is a THEME layer, not a design-system layer: still no type scale, radii, shadows, button/segmented/sheet/popover/meter/toggle/badge primitives, no icons. Controls remain browser defaults with accent-color. System font only (`system-ui`).
Sizes: S <0.5d, M ~1d, L 2d+, visual only. Window chrome (traffic lights, sidebar vibrancy, toolbar) = app-shell topic.

## What changed since the old report (now FIXED or no longer a gap)
- Tab structure (Note / Transcript / Audio) exists: SummaryPanel.svelte:378-385 (role=tablist, Audio disabled + title tooltip when no audio, note-tabs.ts). Structural gap closed; styling remains.
- Note is now an editable `<textarea>` (SummaryPanel:438) with blur-commit. Editing exists; look does not.
- Behavior now present (look still missing): Copy Transcript, Undo line ("Note rewritten. Undo", :424), style offer, Edit Speakers, interrupted recover page (SessionHistory ~268-280), delete alertdialog, Writing... badge, working status in the session page all exist as behavior.
- Style change is now rewrite-on-pick (no Regenerate/Delete/Provenance buttons in SummaryPanel) -> the clutter listed in the old report is gone.
- Header: title + meta line "when · speakers · provenance" exist (SummaryPanel:371-374). Content matches design copy-wise; unstyled.
- Audio player is custom (SessionAudio:75-110): play, -15s, +15s, range scrubber, time, speed select, timed transcript with highlighted current line + click to seek. Behavior matches screen 21; look is raw controls.
- Speaker-labelled transcript view exists (SpeakersCard part="transcript", colour borders), Transcript tab uses it.
- Record screen no longer hosts the result: summary block, Timings, working/progress text removed; Stop navigates to the session page (App.svelte onStopped -> go('history')). Screens 11 (writing card) now belongs to SummaryPanel:392-396.
- Interrupted banner in App.svelte removed; interrupted page exists (SessionHistory ~268-280).
- Record button is now themed red (`.record-action`, --theme-record) with dark text #180000 -> partial gap on 01.
- Frosted "plate" (backdrop blur) around record panel and sidebar -> partial material gap.
- Sidebar "Writing..." badge now also during finalizing.

## Topic 1: recording-and-session (chosen A/A)

| # | Screen | Component file:line (HEAD) | Remaining visual gaps | Size |
|---|---|---|---|---|
| 01 | In the room | RecordView.svelte:454 (h2 "Record"), :460-465 (fieldset radios), :496-503 (record button), :568-596 (style) | Radio fieldset -> segmented control with icons. Button is a 6.75rem red circle with text "Start recording" in dark ink (design: 120px white disc + ring + red inner dot, no text, caption "Click to record", mic name line). Plain `<h2>Record</h2>` -> toolbar title + pill style menu (StylePicker raw at :523-ish). | M |
| 02 | On a call | RecordView.svelte:467 | `<button>App: x</button>` -> pop-up with app tile icon, chevron, green/grey status dot + "Zoom is open/isn't open". Needs app icons (listAudioApps mapped to names at :431). | M |
| 03 | Call app menu | RecordView.svelte:471-480 | Inline div of buttons -> popover menu with sections (Open now / Not open / Other App...), tiles, checkmark, blue highlight, material/shadow. | M |
| 04 | App-audio permission sheet | RecordView.svelte:543-557, style :574-575 | Text-only centered dialog (copy unchanged: "On a call records your microphone and one selected app...", status line, "Try recording"/"Continue with selected app"/"Choose an app..." buttons). Design: System Settings mock with toggles, H3 "Let Scribular hear app audio", spinner "Waiting for you to turn it on...", Not Now + blue Open System Settings. | M |
| 05 | App isn't open | RecordView (none) | "Open Zoom" hint/link line (needs behavior). | S |
| 06/23-25 | Recording A | RecordView.svelte:482-493, LiveTranscript.svelte (49 lines, unchanged) | `<p>Recording... m:ss</p>`, text Pause/Stop, two `<meter>`s -> huge thin clock, 20-segment LED meters with icon/app tile, green dot "Hearing you and Zoom", 70px round Pause + 140px white Stop w/ red square + captions, "› Show Transcript" disclosure (copy now "Show transcript"). Coach banner at :456-459 plain. Sidebar row red dot/timer (SessionHistory). | L |
| 07 | Can't hear call | RecordView.svelte:491 | `<p role=status>` -> amber callout with icon, bold "Not hearing Zoom yet." | S |
| 10 | Stop popover | RecordView.svelte:558-566 | Modal div with 4 plain buttons -> arrow popover on Stop; title + "You can fix names afterwards."; blue default 2 people, grey 3, "4 or more" (code: "4+ (beta)"), link "Keep Recording" (code: "Keep recording"). | M |
| 11 | Note being written | SummaryPanel.svelte:392-396 (`<p role=status>` + Stop/Cancel) | Needs card: spinner, bold "Writing your note in Brief DAP...", blue progress bar, status row (Transcribed / Writing note / time left), skeleton lines, disabled Copy Note, sidebar ring. | M |
| 12 | Session note first | SummaryPanel.svelte:370-448, style :493-503 | Structure present; visuals missing: toolbar (blue filled Copy Note + outlined style pill; today `.actions` row at :402-421 with plain buttons), 32px bold title (h3 default), grey meta line styling + blue "Edit Speakers..." link (button), segmented tab control (today bare buttons, selected = bold + inset underline from theme.css), note `<textarea>` -> rich-looking note (bold section heads, proportional text, blue focus box; textarea is monospace-ish `font: inherit` bordered box), tinted editing focus. | L |
| 13 | Rewritten + Undo | SummaryPanel.svelte:424 | Plain p + button -> slim line "Rewritten as **X**. Undo" (code copy "Note rewritten."). | S |
| 16 | Who's who | SpeakersCard.svelte:100-120 (controls), style :124-134 | Same plain inputs/buttons per voice (+ extra Me/Client/other-name buttons), 4px coloured left border. Design: card, "Who's who?" title + subline, italic quote, segmented Me|Client|Other..., blue Done pill. Copy "Who's speaking in this session?" vs design. | M |
| 17 | Note unavailable | SummaryUnavailable.svelte:1-10 (copy now richer, + Try Again), SummaryPanel.svelte:398-401 | Plain `<p>`s; bold lead "Notes can't be written on this Mac." (code: "Summaries aren't available on this Mac..."), blue primary Copy Transcript, dimmed style menu. | S |
| 18 | Interrupted | SessionHistory.svelte ~268-280 (`<article aria-label="Recover recording">`) | Copy exists. Missing: centered empty-state, warning-triangle icon, big title, grey Delete + blue Recover Recording buttons; sidebar "Recover" badge (bare span at :227). | M |
| 19 | License ended | LicenseGate.svelte, SummaryPanel (disabled style/edit) | Not viewed; dimmed menu + disabled states. | S |
| 20 | Settings > Recording | Settings.svelte (~251, ~310) | Radios/checkbox -> grouped Mac-style rows + toggles; overlaps settings topic. | M |
| 21 | Audio playback | SessionAudio.svelte:75-110, style :114-122 | Behavior done. Raw buttons "Play", "-15s", `<input range>`, "0:00 / 0:00" text, `<select>` speed -> rounded player bar with icons, blue-fill scrubber, "1x" pop-up; timed lines: highlight is `#8884` bg + bold (design: light-blue row), no per-speaker colour names/timestamps style. | M |
| 22 | Audio unavailable | SummaryPanel.svelte:378-384 | Disabled tab + title tooltip exist (native `title`), plus hint `<p class=hint>` at :384. Visual: dimmed pill look, styled hover. | S |

Delete-confirm (alertdialog, SessionHistory ~247) and style-offer popover ("Update Style / Just This Note", SummaryPanel:344-355, :484-487) are new UI with no design drawn; need styling decisions (reuse popover/sheet primitives).

Counts: 18 rows remain: 2 L (06/23-25, 12), 10 M (01,02,03,04,10,11,16,18,20,21), 6 S (05,07,13,17,19,22). ~10-12 dev-days on shared primitives (down from 12-15).

## Topic 2: onboarding

| # | Screen | Component file:line | Remaining visual gaps | Size |
|---|---|---|---|---|
| 01 | Welcome sheet | WelcomeSheet.svelte:83-100, style :102-120 (file unchanged vs old checkout) | No app icon tile, centred 28px title, icon rows (plain `<strong><br>` bullets), different copy ("Record a conversation / Notes in your style" vs design), no divider, raw checkbox + caption wording ("Usage and crash reports contain no audio..." vs "Never includes audio, transcripts or notes."), no "About Privacy..." link, Continue = plain full-width button (design blue capsule), centred modal with #0007 black backdrop (design: dimmed window sheet). Note theme.css:27-33 forces dialogs to Canvas/system colors, so it is not themed (fine). | M |
| 02 | Getting ready | RecordView.svelte:496-519, style :578-593 | Ring is conic with `Highlight` (not accent var), button = Canvas disc with text "Start recording" in GrayText, copy "Downloading the speech model (42%)" -> design "Getting ready... 42%" bold + grey sentence. Verifying/failed states: no design (needs decision). | M |
| 03 | First recording | none (macOS prompt) | none | - |
| 04 | App-audio sheet | RecordView.svelte:543-557 | Same as rec 04. | M |
| 05 | First-note tip | SummaryPanel.svelte:427-434, style :501-502 | Inline bordered `<aside>` with extra "Dismiss tip" button and different copy -> TipKit popover anchored to the style pill, sparkle icon, X, blue link "New Style from Example Note...". | M |
| 06 | First-time Note Styles | NoteStyles.svelte:198-216 (unchanged) | Single "New style" button in body (design: New Blank Style + blue "New from Example Note..." in header), invitation = plain aside (design tinted card, sparkle, 22px title, longer copy, primary + "Use a Sample Note" buttons), list rows with checkbox + View/Edit (design: Built-in badge, green toggles, grouped card). | L |

Counts: 5 screens (03 none). Sizes: 4 M, 1 L (~6-8 dev-days, unchanged).

## Shared primitives / tokens still needed (priority order)
1. Extend theme.css into a real token layer: type scale + weights, radii, shadows, neutral fills/separators, status colours (green/amber), keep --theme-* as overrides. No light/dark gap: theme layer handles both.
2. Buttons: grey pill, blue primary (use --theme-accent), link, round icon, focus/disabled.
3. Sheet container (attached top, dimmed parent) for Welcome, app-audio, delete confirm.
4. Anchored popover / menu primitive: Stop popover, tip, call-app menu, style offer, style picker.
5. Segmented control (radio semantics, keep names for uitest): source, tabs, Who's who.
6. Toggle switch.
7. Level meter (LED), progress bar, spinner, ring (generalise `.record-ring`, use accent var).
8. Callout / banner (info, amber, closable).
9. Card / grouped list.
10. Icon set + app tile.
11. Badge/pill (Sample, Recover, Built-in, Writing).
12. Disclosure row.
(Removed from old list: tabbed panel structure, since built; theming/dark mode, since built.)

## Design decisions / ambiguities
- Window chrome (custom 30px header + leftover h1 + "Loading..." at App.svelte:392-408): app-shell decision first; toolbar items (Copy Note, style pill, trial pill) depend on it.
- Record button: theme gives --theme-record red with dark-ink text; design wants no text + caption. Old open item (V1 red vs blue Start) is now answered by --theme-record; confirm default red. Accessible name must stay "Start recording" (uitest).
- Frosted plates (`.record-plate`, sidebar `.theme-paper`) are a new look not in the mockups; keep or flatten to the mockup's solid sidebar/white content?
- New UI not in designs: delete-session alertdialog, style-offer popover/review section, Note rewritten line copy, unavailable-summary retry. Need a drawn treatment or "reuse sheet/popover primitives" ruling.
- Copy divergences from design (Welcome bullets, tip, app-audio status/buttons, 4+ vs "4 or more", "Keep recording" case, "Show transcript" case, "Summaries aren't available" vs "Notes can't be written"): decide design wins, then update tests.
- Onboarding 02 failed/verifying states undrawn. Meter amber threshold unspecified.
- NoteStyles (onboarding 06) overlaps the note-style topic.
