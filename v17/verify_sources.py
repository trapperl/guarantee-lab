"""Read the 40 pinned text files locally or directly from raw.githubusercontent.com."""
import argparse
import hashlib
import re
from pathlib import Path
from urllib.request import urlopen

from replay import IDS, index, read, require, verify


def verify_sources(directory=None):
    verify(read("trial/freeze.json"))
    verify(read("trial/additional.json"))
    sources = read("trial/sources.json")
    key, packets = index(read("trial/key.json")), index(read("trial/packets.json"))
    count = 0
    for uid in IDS:
        k = key[uid]
        for side, rev in (("before", "parent"), ("after", "sha")):
            if directory is not None:
                raw = (directory / f"{uid}-{side}.txt").read_bytes()
            else:
                url = f'https://raw.githubusercontent.com/{k["repo"]}/{k[rev]}/{k["path"]}'
                with urlopen(url, timeout=25) as response:
                    raw = response.read(2_000_000)
            spec = sources[uid][side]
            digest = hashlib.sha1(b"blob %d\0" % len(raw) + raw).hexdigest()
            require(digest == spec["blob"], f"{uid} {side} Git blob changed")
            lines = raw.decode("utf-8").split("\n")
            parts = ["\n".join(lines[start-1:end]) for start, end in spec["lines"]]
            expected = re.split(r"\n[ \t]*\.\.\.[ \t]*\n", packets[uid][side])
            require(parts == expected, f"{uid} {side} excerpt mismatch")
            count += 1
    return count


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    mode = args.add_mutually_exclusive_group(required=True)
    mode.add_argument("--directory", type=Path, help="folder of P01-before.txt through P20-after.txt")
    mode.add_argument("--fetch", action="store_true", help="read source files over HTTPS")
    print(verify_sources(args.parse_args().directory), "source snapshots matched")
