"""Offline Android resource, translation, template and JNI consistency checks. Requires Python 3.9+."""
from pathlib import Path
import gzip
import json
import re
import struct
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MAIN = ROOT / "app/src/main"
JAVA = MAIN / "java/com/xnotes"
RES = MAIN / "res"


def resources(directory):
    rows = {}
    for item in ET.parse(RES / directory / "strings.xml").getroot():
        key = item.tag, item.attrib["name"]
        assert key not in rows, key
        rows[key] = item
    return rows


def signatures(item):
    return {tuple(sorted(re.findall(r"%(?:[0-9]+\$)?[dsf]", "".join(v.itertext()))))
            for v in (list(item) if item.tag == "plurals" else [item])}


for xml in MAIN.rglob("*.xml"):
    if "cpp" not in xml.parts:
        ET.parse(xml)
en, zh = resources("values"), resources("values-b+zh+Hans")
assert set(zh) == {k for k, v in en.items() if v.get("translatable") != "false"}, set(en) ^ set(zh)
for k, v in zh.items():
    assert signatures(v) == signatures(en[k]), (k, signatures(v), signatures(en[k]))
source = "\n".join(f.read_text(encoding="utf-8") for f in JAVA.rglob("*.kt"))
refs = set(re.findall(r"(?<!android\.)\bR\.(string|plurals)\.(\w+)", source))
assert not refs - set(en), refs - set(en)
print(f"OK: {len(zh)} localized entries, {len(refs)} referenced string/plural IDs")

covers = set()
for template in (MAIN / "assets/templates/examples").glob("cover-gn-*.xtemplate"):
    data = json.loads(template.read_text(encoding="utf-8"))
    assert data["kind"] == "cover" and data["items"] and data["id"] not in covers
    covers.add(data["id"])
assert "goodnotesx.cover.classic-blue" in covers
print(f"OK: {len(covers)} notebook covers")

gradle = (ROOT / "app/build.gradle.kts").read_text(encoding="utf-8")
for abi, machine in {"arm64-v8a": 183, "armeabi-v7a": 40, "x86_64": 62}.items():
    assert f'"{abi}"' in gradle, abi
    count = 0
    for lib, file, cls in [("xnotespdf", "PdfiumNative", "PdfiumNative"), ("xnotests", "TreeSitter", "TreeSitterNative")]:
        path = MAIN / "jniLibs" / abi / f"lib{lib}.so"
        packed = ROOT / "gradle/native" / (str(path.relative_to(ROOT)) + ".gz")
        binary = path.read_bytes() if path.exists() else gzip.decompress(packed.read_bytes())
        assert binary[:4] == b"\x7fELF" and struct.unpack_from("<H", binary, 18)[0] == machine, abi
        kotlin = (JAVA / "platform" / f"{file}.kt").read_text(encoding="utf-8")
        methods = re.findall(r"external fun (\w+)\(", kotlin)
        assert methods
        for method in methods:
            symbol = f"Java_com_xnotes_platform_{cls}_{method}".encode() + b"\0"
            assert symbol in binary, (abi, lib, method)
        count += len(methods)
    print(f"OK: {abi}, {count} JNI names")
with zipfile.ZipFile(ROOT / "gradle/wrapper/gradle-wrapper.jar") as wrapper:
    assert wrapper.testzip() is None
    assert "org/gradle/wrapper/GradleWrapperMain.class" in wrapper.namelist()
print("OK: Gradle wrapper")
