# UI polish follow-up: W1 (PR 85) + W2 (PR 84) design mismatches

Patrick, 2026-12-02. Save for a follow-up session that fixes these together **before any other ui-polish task continues**. No more changes go into PR 84 or PR 85. Cleanup: commit this file as `plans/ui-polish/2026-12-02-w1-w2-design-followups.md` in the cleanup docs PR and link it from the cleanup report.

## W1 main window shell (PR 85): comparison with the PNG designs
- Font weights don't match.
- Sidebar has incorrect padding and margins.
- "Today" section title doesn't match.
- Trial pill doesn't match font weight and spacing.
- Session date formatting in the sidebar doesn't match.
- Session status badges don't match.

## W2 record screen (PR 84, merged 03c8d87): from Patrick's PR 84 comment
- Record button doesn't match size, border width or red colour.
- The currently selected microphone isn't shown (functional change, future implementation).
- Font size and weight don't match in the recording view.
- The native alert ("Scribular.app" Would Like Access To Record Your System Audio) does not appear when selecting "On a call" for the first time (the PR 84 comment breaks off after "We are correctly shown the"; ask Patrick for the rest).
- The call-app menu and app-audio menu should follow the app's theme setting (Light, Dark or Automatic), not the macOS appearance. The whole app, all menus and windows, behaves as one.
- The app-audio menu must not extend past the app window; always show a scroll bar when items are hidden.
- The app-audio sheet doesn't match spacing, font, etc.
- Clicking elsewhere while the app-audio menu is open should close it.
- The "App audio permission is required or unconfirmed" alert and "Retry app audio" button should hide when "In the room" is selected.
- Clicking back to "On a call" while permission is still missing should show the app-audio sheet again; then remove the "Retry app audio" button (it only opens that sheet).

## Product review feedback: PR 94 at c072372 (GitHub review 6200538329, 2026-12-05)
- AS4 (first-time native system-audio prompt): confirmed. No change.
- AS5 (app-audio sheet): the sheet text should read "Choose an app to try recording", not "Continue with selected app". Once access is granted, the sheet's PRIMARY button should read "Choose an app" and replace the hyperlink-style text shown there now.
- AS10a ("Work is in progress" alert): make it look like a standard macOS alert: a native/system alert on the system palette, following the same rule as commit 91f53f2 ("Keep main-window alerts on the system palette").
- AS10b (model-download ring): during "Getting ready… NN%", the progress ring must be centred around the record button. Today the blue arc sits below and offset from the button and overlaps the caption. [Product review screenshot](https://github.com/user-attachments/assets/14adcf5e-6469-4e58-a5e3-86fba8f1d253).
- AS12 (new requirement, microphone denied): when Microphone access is turned off in System Settings > Privacy & Security > Microphone, the app fails silently on relaunch; the prompt only reappears after `tccutil reset Microphone`. In the primary recording journey, detect denied or restricted microphone access and show a clear indication instead: a warning with a button that opens the Microphone privacy pane. Add an automated check where feasible, using a simulated denial like the AS4 app-audio path (`followup-denied.uitest`).

Source: https://github.com/pi0neerpat/scribular-tauri/pull/84 (Patrick's follow-up comment) and Patrick's PR 85 product review.
