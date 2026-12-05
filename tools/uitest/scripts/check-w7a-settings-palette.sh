#!/bin/bash
set -euo pipefail

if [[ $# != 3 || ( $1 != light && $1 != dark ) ]]; then
    printf 'Usage: bash %s light|dark RECORDING.png SHORTCUTS.png\n' "$0" >&2
    exit 2
fi

if ! command -v magick >/dev/null 2>&1; then
    printf 'Palette check requires ImageMagick (magick). Install it with brew install imagemagick.\n' >&2
    exit 2
fi

# Match the system surface, card, and separator tokens from src/theme.css.
if [[ $1 == light ]]; then
    colors=(FFFFFF F5F5F7 D1D1D6)
else
    colors=(1C1C1E 2C2C2E 424245)
fi

for screenshot in "$2" "$3"; do
    histogram=$(magick "$screenshot" -colorspace sRGB -alpha off -depth 8 -format '%c' histogram:info:)
    for color in "${colors[@]}"; do
        if ! awk -v color="#$color" '
            $1 + 0 >= 100 {
                for (i = 2; i <= NF; i++)
                    if ($i == color) found = 1
            }
            END { exit !found }
        ' <<< "$histogram"; then
            printf '%s: expected at least 100 pixels of #%s in the %s palette\n' "$screenshot" "$color" "$1" >&2
            exit 1
        fi
    done
    printf '%s: %s system surface, card, and separator present (%s)\n' "$screenshot" "$1" "${colors[*]}"
done
