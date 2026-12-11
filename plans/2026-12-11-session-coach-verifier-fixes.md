# Session Coach verifier fixes

- Reproduce quote grounding in both output modes with matching Markdown wrappers and fabricated quote controls. Evaluate quote boundaries against the surrounding prose after matched wrappers.
- Reproduce the inherited diagnosis and tone requests in the sample GUI scenario. Clarify when to reply or revise, and route unchanged edits through the existing one-retry path.
- Run the Rust suite and signed debug scenarios, check the preview, and update PR #109 with the verification evidence.
