#!/bin/bash
set -euo pipefail

checker=$(dirname "$0")/check-w7a-settings-palette.sh
bin=$(mktemp -d)
trap 'rm -rf "$bin"' EXIT
ln -s /usr/bin/awk "$bin/awk"

cat > "$bin/magick" <<'EOF'
#!/bin/bash
case $1 in
    padded.png) printf '%s\n' ' 100: ( 28, 28, 30) #1C1C1E srgb(28,28,30)' ;;
    unpadded.png) printf '%s\n' ' 100: (28,28,30) #1C1C1E srgb(28,28,30)' ;;
    below-threshold.png) printf '%s\n' '  99: (28,28,30) #1C1C1E srgb(28,28,30)' ;;
esac
printf '%s\n' ' 101: (44,44,46) #2C2C2E srgb(44,44,46)' \
              ' 102: (66,66,69) #424245 srgb(66,66,69)'
EOF
chmod +x "$bin/magick"

PATH="$bin" /bin/bash "$checker" dark padded.png unpadded.png

status=0
output=$(PATH="$bin" /bin/bash "$checker" dark unpadded.png below-threshold.png 2>&1) || status=$?
if [[ $status != 1 || $output != *'below-threshold.png: expected at least 100 pixels of #1C1C1E'* ]]; then
    printf 'Expected the below-threshold color to fail, got exit %s\n%s\n' "$status" "$output" >&2
    exit 1
fi

rm "$bin/magick"
status=0
output=$(PATH="$bin" /bin/bash "$checker" dark padded.png unpadded.png 2>&1) || status=$?
if [[ $status != 2 || $output != *'requires ImageMagick (magick)'* ]]; then
    printf 'Expected an ImageMagick prerequisite error, got exit %s\n%s\n' "$status" "$output" >&2
    exit 1
fi

echo 'Palette checker self-test passed.'
