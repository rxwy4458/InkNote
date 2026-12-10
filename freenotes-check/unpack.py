"""Select only the original release's named Android splits and verify their contents."""
from hashlib import sha256
from pathlib import Path
import sys
from zipfile import ZipFile

source, destination = map(Path, sys.argv[1:])
checksums = Path(__file__).with_name("splits.sha256").read_text().splitlines()
destination.mkdir(parents=True, exist_ok=True)
with ZipFile(source) as archive:
    for line in checksums:
        expected, name = line.split("  ")
        if Path(name).name != name or archive.namelist().count(name) != 1:
            raise ValueError(f"Missing or ambiguous original split: {name}")
        digest = sha256()
        with archive.open(name) as incoming, (destination / name).open("wb") as output:
            while data := incoming.read(1 << 20):
                output.write(data)
                digest.update(data)
        if digest.hexdigest() != expected:
            raise ValueError(f"Different release or split: {name}")
print(f"Matched {len(checksums)} original APKs byte for byte.")
