#!/usr/bin/env python3
"""Run a proof-enabled Rattle library build for one trusted source file."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile

BUILD = '''load("@rattle//bazel:rules.bzl", "rattle_library")

rattle_library(
    name = "guarantee",
    proved = True,
    proves_on_build = True,
    unproved = [],
)
'''


def build(source, rattle_dir):
    if source.suffix != ".rt" or not source.is_file():
        raise ValueError(f"Expected a single Rattle library file ending in .rt at {source}")
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise ValueError("Rattle requires x86-64 Linux.")
    root = rattle_dir.resolve(strict=True)
    for name in ("MODULE.bazel", "bazel/rules.bzl", ".bazelversion", "build/rattle"):
        if not (root / name).is_file():
            raise ValueError(f"Missing {root / name}. Point --rattle-dir at a bootstrapped rattle/ directory.")
    if not os.access(root / "build/rattle", os.X_OK):
        raise ValueError(f"Compiler is not executable at {root / 'build/rattle'}")
    bazel = shutil.which("bazel") or shutil.which("bazelisk")
    if not bazel:
        raise ValueError("Install Bazelisk as bazel, or use the Bazel version in .bazelversion.")
    data = source.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    with tempfile.TemporaryDirectory(prefix="rattle-check-") as tmp:
        workspace = Path(tmp).resolve() / "project"
        (workspace / "src").mkdir(parents=True)
        (workspace / "src/lib.rt").write_bytes(data)
        (workspace / "BUILD.bazel").write_text(BUILD, encoding="utf-8")
        path = json.dumps(str(root), ensure_ascii=False)
        (workspace / "MODULE.bazel").write_text(
            'bazel_dep(name = "rattle")\n'
            f'local_path_override(module_name = "rattle", path = {path})\n',
            encoding="utf-8",
        )
        shutil.copyfile(root / ".bazelversion", workspace / ".bazelversion")
        cmd = [
            str(Path(bazel).resolve()), "--batch", "--ignore_all_rc_files",
            f"--output_base={workspace.parent / 'output'}", "build",
            "--define=checked=off", "--sandbox_default_allow_network=false",
            "//:guarantee",
        ]
        print(f"Checking source SHA-256 {digest}", file=sys.stderr, flush=True)
        process = subprocess.run(cmd, cwd=workspace)
        if process.returncode:
            print(f"Rattle build failed (Bazel exit {process.returncode}).", file=sys.stderr)
            return 1
        # The pinned upstream library rule uses both theorem and typing steps.
        for name in ("guarantee.theorem", "guarantee.typing"):
            if not (workspace / "bazel-bin" / name).is_file():
                raise ValueError(f"Missing {name} after build. Cannot confirm a proof-enabled run.")
        if source.read_bytes() != data:
            raise ValueError("The source changed during the build. Run again.")
    print(json.dumps({"native_library_build": "passed", "source_sha256": digest}))
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Trusted self-contained .rt library")
    parser.add_argument("--rattle-dir", type=Path, required=True,
                        help="Upstream rattle/ directory containing build/rattle")
    args = parser.parse_args(argv)
    try:
        return build(args.source, args.rattle_dir)
    except (OSError, ValueError) as exc:
        print(f"Native check unavailable or incomplete. {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
