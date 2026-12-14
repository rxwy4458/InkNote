#!/usr/bin/env bash
set -euo pipefail
mkdir -p smoke
collect() {
    adb exec-out run-as com.goodnotesx.app.debug cat files/android.xnote >smoke/android.xnote || true
    adb logcat -d -s AndroidRuntime:E StudySmoke:E chromium:E >smoke/errors.log || true
    cat smoke/errors.log | tail -70
    adb exec-out screencap -p >smoke/screen.png || true
    for name in notebook discussion matrix library cloud preferences launcher gold night solid; do
        adb exec-out run-as com.goodnotesx.app.debug cat "files/$name.png" >"smoke/$name.png" || true
    done
}
trap collect EXIT
adb install -r app/build/outputs/apk/debug/app-x86_64-debug.apk
testapk="$(find app/build/outputs/apk/androidTest -name '*.apk' | head -1)"
adb install -r -t "$testapk"
# Wait for first boot to finish before asking the app for clipboard focus.
adb shell wm dismiss-keyguard
timeout 50s adb shell am wait-for-broadcast-idle || echo 'Boot broadcasts still draining'
adb shell am instrument -w com.goodnotesx.app.debug.test/com.xnotes.StudySmoke | tee smoke/test.txt
grep -q STUDY_SMOKE_OK smoke/test.txt
