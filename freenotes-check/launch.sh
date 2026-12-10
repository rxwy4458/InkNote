#!/usr/bin/env bash
set -euo pipefail
package=ai.note.notepad.memo.journal.freenote
abis=$(adb shell getprop ro.product.cpu.abilist | tr -d '\r')
echo "Emulator ABIs: $abis"
case ",$abis," in
  *,arm64-v8a,*) ;;
  *) echo "The stock APK requires ARM64 support"; exit 1 ;;
esac
adb install-multiple "$RUNNER_TEMP"/freenotes-apks/*.apk
adb shell dumpsys package "$package" | awk '/versionCode=|versionName=|flags=\[|pkgFlags=\[/ && shown++ < 8'
launcher=$(adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p "$package" | tr -d '\r' | tail -1)
[[ "$launcher" == "$package/"* ]]
echo "Resolved launcher: $launcher"
adb shell am start -W -n "$launcher"
for observation in 1 2 3; do
  sleep 5
  foreground=$(adb shell dumpsys activity activities | awk '/mResumedActivity|topResumedActivity/ {print; exit}')
  echo "Foreground observation $observation: $foreground"
done
if [[ "$foreground" != *"$package/"* ]]; then
  echo "The original app did not remain in the foreground."
  adb logcat -b crash -d -t 120 | awk '/FATAL EXCEPTION|Fatal signal|Process:|Caused by:/'
  exit 1
fi
echo "Original app is in the foreground 15 seconds after start."
adb shell uiautomator dump /sdcard/launch-view.xml >/dev/null
adb exec-out cat /sdcard/launch-view.xml > "$RUNNER_TEMP/launch-view.xml"
python - <<'PY'
import os
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
path = Path(os.environ["RUNNER_TEMP"], "launch-view.xml")
nodes = list(ET.parse(path).getroot().iter("node"))
print("Visible window packages:", dict(Counter(n.get("package") for n in nodes)))
stock = [n for n in nodes if n.get("package") == "ai.note.notepad.memo.journal.freenote"]
print("Accessible stock UI nodes:", len(stock))
print("Stock view IDs:", sorted({n.get("resource-id") for n in stock if n.get("resource-id")})[:32])
PY
