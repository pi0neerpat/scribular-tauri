# AudioCapCLI

The bundled helper is built from [AudioCapCLI at c4c9861](https://github.com/pi0neerpat/AudioCapCLI/tree/c4c9861cb314b788fb38a529eccf686d8e31ed35) with [AudioCapCLI-tap-only.patch](AudioCapCLI-tap-only.patch). Including the default output device in the aggregate also exposes that device's input buffers when it is duplex. The helper writes every input buffer to stdout, so the extra buffers advance Scribular's system-audio timeline ahead of the microphone.

The [format header patch](AudioCapCLI-format-header.patch) lets Scribular open the exact selected source and read the tap format from the capture stream. Recording startup uses one helper invocation.

To rebuild the universal helper from the repository root with Xcode installed, run the following in a shell. Tauri signs the helper when it bundles the app.

```sh
set -e
sidecar_dir="$PWD/src-tauri/binaries"
sidecar_build="$(mktemp -d)"
curl -fsSL https://codeload.github.com/pi0neerpat/AudioCapCLI/tar.gz/c4c9861cb314b788fb38a529eccf686d8e31ed35 -o "$sidecar_build/source.tar.gz"
tar -xzf "$sidecar_build/source.tar.gz" -C "$sidecar_build" --strip-components=1
cd "$sidecar_build"
patch -p1 < "$sidecar_dir/AudioCapCLI-tap-only.patch"
patch -p1 < "$sidecar_dir/AudioCapCLI-format-header.patch"
xcodebuild -project AudioCap.xcodeproj -target AudioCapCLI -configuration Release \
  ARCHS='arm64 x86_64' ONLY_ACTIVE_ARCH=NO CODE_SIGNING_ALLOWED=NO \
  SYMROOT="$sidecar_build/out" OBJROOT="$sidecar_build/obj"
install -m 755 "$sidecar_build/out/Release/AudioCapCLI" "$sidecar_dir/AudioCapCLI-aarch64-apple-darwin"
```
