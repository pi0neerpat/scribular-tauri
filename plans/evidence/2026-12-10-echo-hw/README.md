# AEC hardware measurement, Tart VM (2026-12-10/11)

Build: debug app /Users/Shared/scribular-uitest/echo-hw/Scribular.app, clone branch fix/uitest-isolated-terminal. Output volume 100 in the uitest session (unchanged for all takes). System output = Apple Virtual Sound Device, also default input (48 kHz, 2ch): speaker loops into mic.

| take | fed/processed (startup 500) | fed/proc total | late | dropped | passthru | us/frame | You-dup / client | far-end-active mic | lag s/e (ms) | drift ms/min (ratio) | scenario |
|---|---|---|---|---|---|---|---|---|---|---|---|
| aec-on-1 (cold) | 417/500 | 3448/4909 = 0.70 | 0 | 1378 | 1 | 5028 | 0/1 (no client audio) | -95.0 | -20/-997 | n/a | FAIL step 31 (insufficient audio) |
| aec-on-2 | 477/500 | 4913/4936 = 0.995 | 0 | 0 | 1 | 1633 | 1/12 | -39.9 dBFS | 977/999 | +32 (1.0005) | PASS |
| aec-on-3 | 481/500 | 4911/4930 = 0.996 | 0 | 0 | 1 | 1652 | 1/12 | -39.2 | 1000/880 | -38 (0.9994) | PASS |
| aec-off-1 | - | - | - | - | 4939 | - | 7/11 | -38.7 | 1000/998 | -186 (0.9969) | PASS |
| aec-off-2 | - | - | - | - | 4933 | - | 9/11 | -38.7 | 894/894 | 0.0 (1.0000) | PASS |
| aec-off-3 | - | - | - | - | 4946 | - | 9/12 | -37.9 | 919/919 | 0.1 (1.0000) | PASS |

Takes aec-on-2/3 first-match render 230/190 ms; aec-on-1 830 ms.

ERLE estimate (--compare, separate takes; mic far-end-active power): on-3 vs off-3 1.3 dB overall, 8.9 dB first 5 s, 1.2 dB after 5 s; on-2 vs off-2 1.3 / 3.2 / 1.2 dB. Caveat: far-end-active and quiet mic levels are nearly equal (-38 vs -40 dBFS), so the metric is dominated by mic noise floor / near-end speech and is not a valid ERLE. Raw echo level is about -38 dBFS, not -9.

Drift: AEC-off takes 2,3 give ratio 1.0000 (0.0-0.1 ms/min); take 1 and the AEC-on fits are noisy because lag sits at the +-1 s search bound with low correlation (0.1-0.6). Independent: AVAudioEngine tap counted 1,483,200 frames in 30.90 s wall = 48000.87 Hz (nominal 48000) in the uitest session. Clock ratio ~1.0, not 0.87.

Targets: You-dup cut on 8.3 avg -> 1 (88%, target >=90%: just misses), absolute 1/12 = 8% (target <=5%: miss). ERLE targets not demonstrable with this method. Alignment fed/proc 0.995 and late 0 on warm takes: PASS; first cold take 0.70 FAIL (dropped 1378). us/frame 1633-1652 (debug build) vs <500: FAIL (needs release build).

Commands (from /Users/admin/src/scribular-tauri; scenario copy without `# expect-aec` header and absolute fixture paths at /Users/Shared/scribular-uitest/echo-scn/aec-noheader.uitest, because the uitest session cannot read admin scratch):
  SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest tools/uitest/scenarios/sonora-aec-alignment.uitest --app /Users/Shared/scribular-uitest/echo-hw/Scribular.app   # on-1
  [SCRIBULAR_AEC=0] SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest /Users/Shared/scribular-uitest/echo-scn/aec-noheader.uitest --app ...   # others
  KEY=$(sudo -Hu uitest security find-generic-password -s com.app.scribular.tauri -a database-key -w)
  sudo cp the uitest user's scribular.db{,-wal,-shm} to a scratch dir, chown admin
  venv/bin/python /Users/Shared/scribular-uitest/echo-analysis/analyze.py --db <copy> --latest --key-hex $KEY --out <take>
  analyze.py --compare <aec-dir> <raw-dir>
  /Users/Shared/scribular-uitest/echo-scn/micrate (swift AVAudioEngine tap) via sudo launchctl asuser 502 sudo -Hu uitest
analyze.py was patched (csv.field_size_limit) to handle large audio hex rows. Not run: sonora-aec-on-call.
