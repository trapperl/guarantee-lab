"""Run a reviewer's chosen inputs by ordinary execution in both isolated environments."""
import argparse
import json
from pathlib import Path
import sys
import tempfile

from v26 import isolate, ordinary
from .snapshots import prepare, VERSIONS


def probe(cache, version, calls):
    if version not in VERSIONS[1:] or not isinstance(calls, list) or not 1 <= len(calls) <= 12:
        raise ValueError("Expected an upgrade and 1-12 calls")
    inputs = []
    for module, name, args, kwargs in calls:
        project = {"ftfy.formatting": "ftfy", "tabulate": "tabulate",
                   "table_api": "prettytable", "wcwidth": "direct"}[module]
        if module == "table_api" and name != "render":
            raise ValueError("Use table_api.render(headers, rows)")
        call = dict(import_root=".", module=module, function=name, args=args, kwargs=kwargs)
        inputs.append((project, ordinary.check(call)))
    paired = []
    for ver in (VERSIONS[0], version):
        with tempfile.TemporaryDirectory() as tmp:
            folders = prepare(cache, Path(tmp), ver)
            (folders["prettytable"] / "table_api.py").write_text(
                "from prettytable import PrettyTable\n"
                "def render(headers, rows):\n"
                "    table = PrettyTable(headers)\n"
                "    table.add_rows(rows)\n"
                "    return table.get_string()\n", encoding="utf-8")
            paired.append([isolate.run(folders[project], call) for project, call in inputs])
    return list(zip(*paired))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", choices=VERSIONS[1:])
    parser.add_argument("--sources", type=Path, default=Path("../data27"))
    parser.add_argument("--execute-isolated", action="store_true", required=True)
    args = parser.parse_args()
    print(json.dumps(probe(args.sources, args.version, json.load(sys.stdin))))
