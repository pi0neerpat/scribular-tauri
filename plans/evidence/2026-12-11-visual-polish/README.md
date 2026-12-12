# Native visual polish evidence

The fixture ran in the signed debug app at its 670-point minimum width. [Scenario](../../../tools/uitest/scenarios/visual-polish-native-evidence.uitest) · [Run log](scenario.log) · [Fixture and build instructions](../../../tools/uitest/README.md#native-visual-polish-evidence)

## Sidebar AS1

The fixture creates a session titled “Neighborhood garden planning session with volunteers, seed suppliers, and community partners.” The long progress message remains available to Accessibility while the sidebar truncates it visually.

The new session stayed above Sample session throughout the three measurements. Frames are in points relative to the window, in x, y, width, height order.

| State | New session | Sample session | Capture |
| --- | --- | --- | --- |
| Recording | 16, 181, 198, 64 | 16, 274, 198, 64 | [Recording](sidebar-long-recording.png) |
| Writing | 16, 181, 198, 64 | 16, 274, 198, 64 | [Writing](sidebar-long-writing.png) |
| Complete | 16, 181, 198, 64 | 16, 274, 198, 64 | [Complete](sidebar-long-complete.png) |

The [initial capture](sidebar-before-recording.png) shows the sidebar before the fixture adds its session.

## Session AS2

The scenario opened Transcript and sent a native scroll-wheel event over the content pane. The first capture shows “seed packets” near the start of the transcript. “Silver kites,” the spoken ending, appears after scrolling. [Before scrolling](transcript-before-scroll.png) · [After scrolling](transcript-after-scroll.png) · [Visible-text check](transcript-scroll.log)

## First-note tip at minimum width

The signed debug rerun captured the full session title and the start of the Note with the [first-note tip still open at 670 points](sidebar-long-first-note-audit.png).
