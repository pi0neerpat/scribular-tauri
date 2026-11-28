#!/bin/bash
# Check reviewed fictional canaries without printing either the canaries or the log.
set -eu
export LC_ALL=C
if [[ $# != 5 ]]; then
    printf 'Usage: bash %s app.log note.txt transcript.txt requests.txt candidates.txt\n' "$0" >&2
    exit 2
fi
log=$1
shift
if [[ ! -f "$log" || ! -s "$log" ]] || ! grep -Eq ' INFO \[startup\] Scribular ' -- "$log"; then
    printf 'AS11 privacy: missing readable start-of-run log\n' >&2
    exit 2
fi
check() {
    local label=$1 file=$2 status=0
    if [[ ! -f "$file" || ! -s "$file" ]] || ! awk 'NF == 0 { exit 1 }' < "$file"; then
        printf '%s: missing, unreadable or blank canary evidence\n' "$label" >&2
        exit 2
    fi
    grep -Fi -f "$file" -- "$log" >/dev/null || status=$?
    case $status in
        0) printf '%s: HIT\n' "$label"; leak=1 ;;
        1) printf '%s: no hit\n' "$label" ;;
        *) printf '%s: log scan failed\n' "$label" >&2; exit 2 ;;
    esac
}
leak=0
check 'Saved note' "$1"
check 'Transcript' "$2"
check 'Requests' "$3"
check 'Candidates' "$4"
status=0
grep -Fi 'SCRIBULAR_LLM_URL set: summaries use' -- "$log" >/dev/null || status=$?
case $status in
    0) printf 'Remote LLM override: HIT\n'; leak=1 ;;
    1) printf 'Remote LLM override: no hit\n' ;;
    *) printf 'Remote LLM override: log scan failed\n' >&2; exit 2 ;;
esac
exit "$leak"
