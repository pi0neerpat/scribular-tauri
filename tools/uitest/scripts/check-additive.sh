#!/usr/bin/env bash
set -euo pipefail

base=${1:?usage: check-additive.sh <base-ref>}
git rev-parse --verify "$base^{commit}" >/dev/null

while IFS=$'\t' read -r added removed path; do
  [[ -n ${path:-} ]] || continue
  case "$path" in
    tools/uitest/Tests/*|tools/uitest/scenarios/*.uitest)
      if git cat-file -e "$base:$path" 2>/dev/null && [[ ${removed:-0} != 0 ]]; then
        # The VM host is now a supported Coach engine. Only the old remote refusal may go.
        if [[ $path == tools/uitest/Tests/UITestCoreTests/RequirementTests.swift && $removed == 4 ]]; then
          removed_lines=$(git diff --unified=0 "$base...HEAD" -- "$path" | sed -n '/^--- /d; /^-/p')
          if [[ $removed_lines == "$(cat <<'EOF'
-@Test func onDeviceLLMSkipsWhenUitestSendsARemoteURL() throws {
-    let line = try #require(skipLine([.onDeviceLLM], context: RequirementContext(appPath: debugApp, llmURL: HostLLM.url)))
-    #expect(line == "SKIPPED requires on-device-llm: Session Coach refuses a remote LLM and uitest would pass SCRIBULAR_LLM_URL=\(HostLLM.url); rerun with SCRIBULAR_LLM_URL= to force on-device")
-    let context = RequirementContext(appPath: debugApp, llmURL: HostLLM.url)
EOF
)" ]]; then
            continue
          fi
        fi
        # Session Coach chat replaces the refusal, unifies Thinking, and shows unchanged sections.
        if [[ $path == tools/uitest/scenarios/session-coach-w6.uitest && $removed == 5 ]]; then
          removed_lines=$(git diff --unified=0 "$base...HEAD" -- "$path" | sed -n '/^--- /d; /^-/p')
          if [[ $removed_lines == "$(cat <<'EOF'
-paste-verified "Add a diagnosis." in "Session Coach" timeout 20s
-expect "I can change length, quotes and sections."
-expect-not-within "Assessment:" in "Candidate note"
-expect "Updating the proposal…"
-expect-not "Updating the proposal…" timeout 400s
EOF
)" ]]; then
            continue
          fi
        fi
        # The Note Styles spec requires these three scenario migrations in place.
        case "$path:$(git rev-parse "$base:$path"):$(git rev-parse --verify "HEAD:$path" 2>/dev/null || true)" in
          tools/uitest/scenarios/w5a-as11-note-style-default.uitest:8605a85c0445d406d64d65b7a7aeb11331527422:f485b91f1af4b3eaa2b14bf7bb4c9fcca1d9eb5f|\
          tools/uitest/scenarios/w5a-note-style-coach.uitest:dac006048085b087b820114a94c883d1594171b0:4078dda05fb5bad825b3a0468b377307e76b28cc|\
          tools/uitest/scenarios/w5b-note-style-coach.uitest:5257fb0ff3ae14c14c31017539f6af30747b829d:a15cd7d378ff1fd7e223d4805862c28d2a96ee1c)
            continue
            ;;
        esac
        printf 'non-additive change in %s (removed %s lines)\n' "$path" "$removed" >&2
        exit 1
      fi
      ;;
  esac
done < <(git diff --no-renames --numstat "$base...HEAD" -- tools/uitest/Tests tools/uitest/scenarios)

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git show "$base:tools/uitest/README.md" | awk '
  /^\| `launch/ { inside=1 }
  inside && /^\| `/ { print }
  /^\| `quit` \|/ { exit }
' > "$tmp/base-command-rows"
git show HEAD:tools/uitest/README.md | awk '
  /^\| `launch/ { inside=1 }
  inside && /^\| `/ { print }
  /^\| `quit` \|/ { exit }
' > "$tmp/head-command-rows"
while IFS= read -r row; do
  if ! grep -F -x -q -- "$row" "$tmp/head-command-rows"; then
    printf 'changed or removed existing README command row: %s\n' "$row" >&2
    exit 1
  fi
done < "$tmp/base-command-rows"
printf 'additive uitest changes: ok\n'
