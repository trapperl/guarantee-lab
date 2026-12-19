#!/usr/bin/env python3
"""Replay the recorded Java trigger of one public development case via Defects4J."""
import argparse
import csv
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
PIN = "8c16da8230843cdc918eaf4ddb449637f02b83c6"
IDENT = r"[a-zA-Z_]\w*"
TEST = re.compile(rf"(?:{IDENT}\.)+{IDENT}::{IDENT}", re.ASCII)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def public_case(case_id):
    protocol = json.loads((HERE / "protocol.json").read_text(encoding="utf-8"))
    require(protocol["defects4j"] == PIN, "Protocol uses a different Defects4J pin.")
    rows = json.loads((HERE / "development.json").read_text(encoding="utf-8"))
    matches = [r for r in rows if r["id"] == case_id]
    require(len(matches) == 1, "Supply one exact ID from corpus/development.json.")
    row = matches[0]
    project, bug = row["project"], row["bug"]
    require(project in protocol["development"]["additionalProjects"] and
            re.fullmatch("[a-zA-Z]+", project) and type(bug) is int and bug > 0 and
            case_id == f"{project}-{bug}", "Invalid project or bug number.")
    require(TEST.fullmatch(row["test"]), "Unsupported trigger name.")
    return row


def invoke(args, cwd, timeout):
    """Keep process arguments separate. On timeout stop the POSIX process group."""
    env = dict(os.environ, TZ="America/Los_Angeles")
    with subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          start_new_session=True, shell=False) as process:
        try:
            out, err = process.communicate(timeout=timeout)
        except (subprocess.TimeoutExpired, KeyboardInterrupt):
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.communicate()
            raise
    if process.returncode:
        # Keep command output separate from the JSON result.
        print(err[-2000:].decode("utf-8", "replace"), file=sys.stderr)
        raise ValueError(f"{Path(args[0]).name} {args[1]} exited {process.returncode}.")
    return out.decode("utf-8", "replace")


def read_log(path):
    require(path.is_file() and not path.is_symlink(), f"Missing or invalid {path.name}.")
    return path.read_text(encoding="utf-8", errors="replace").splitlines()


def check_framework(root, row, timeout):
    require(os.name == "posix", "Use a POSIX host.")
    require(re.fullmatch(r"/[a-zA-Z0-9_./-]+", str(root)), "Use a simple absolute Defects4J path.")
    tool = root / "framework/bin/defects4j"
    require(tool.is_file() and os.access(tool, os.X_OK), "Missing executable framework/bin/defects4j.")

    def git(*args):
        return invoke(["git", *args], root, timeout).strip()

    require(Path(git("rev-parse", "--show-toplevel")).resolve() == root,
            "Pass the root of the Defects4J Git checkout.")
    require(git("rev-parse", "HEAD") == PIN, "Wrong Defects4J revision.")
    require(not git("status", "--porcelain", "--untracked-files=no", "--", "framework"),
            "The checkout contains modified tracked framework files.")
    project = root / "framework/projects" / row["project"]
    with (project / "active-bugs.csv").open(encoding="utf-8", newline="") as handle:
        records = [r for r in csv.DictReader(handle) if r["bug.id"] == str(row["bug"])]
    require(len(records) == 1, "Missing or ambiguous active bug.")
    for label in ("buggy", "fixed"):
        require(records[0]["revision.id." + label] == row["revisions"][label],
                f"Unexpected {label} revision in active-bugs.csv.")
    trigger = project / "trigger_tests" / str(row["bug"])
    if row.get("triggerBlob"):
        require(git("hash-object", str(trigger)) == row["triggerBlob"], "Unexpected trigger blob.")
    lines = read_log(trigger)
    marker = "--- " + row["test"]
    require(marker in lines, "Method absent from pinned trigger list.")
    return tool


def result(work, test, stdout):
    """Reject absent tests, contradictory reports and unrelated failures."""
    cls, method = test.split("::")
    require(read_log(work / "all_tests") == [f"{method}({cls})"],
            "Expected exactly one start record for the requested method.")
    lines = read_log(work / "failing_tests")
    failures = [s[4:] for s in lines if s.startswith("--- ")]
    require(not lines or (lines[0] == "--- " + test and failures == [test] and
                          len(lines) > 1 and lines[1].strip()),
            "Unexpected failure or incomplete failing_tests log.")
    counts = re.findall(r"^Failing tests: (\d+)\r?$", stdout, re.MULTILINE)
    require(counts == [str(len(failures))], "Absent or inconsistent failure count.")
    listed = [s.strip()[2:] for s in stdout.splitlines() if s.strip().startswith("- ")]
    require(listed == failures, "Console and failing_tests disagree on failed tests.")
    return {"started": test, "failed": failures}


def replay(row, root, timeout):
    tool = check_framework(root, row, timeout)
    evidence = {}
    with tempfile.TemporaryDirectory(prefix="guarantee-replay-") as scratch:
        base = Path(scratch).resolve()
        require(re.fullmatch(r"/[a-zA-Z0-9_./-]+", str(base)), "Use a simple absolute TMPDIR.")
        for label, suffix in (("buggy", "b"), ("fixed", "f")):
            version = str(row["bug"]) + suffix
            work = base / label
            work.mkdir()
            invoke([str(tool), "checkout", "-p", row["project"], "-v", version,
                    "-w", str(work)], base, timeout)
            cfg = read_log(work / ".defects4j.config")
            for key, value in (("pid", row["project"]), ("vid", version)):
                require([s for s in cfg if s.startswith(key + "=")] == [key + "=" + value],
                        f"Unexpected {label} checkout metadata.")
            for name in ("all_tests", "failing_tests"):
                path = work / name
                require(not path.exists() and not path.is_symlink(), f"Pre-existing {name}.")
            out = invoke([str(tool), "test", "-t", row["test"], "-w", str(work)], work, timeout)
            evidence[label] = result(work, row["test"], out)
    reproduced = evidence["buggy"]["failed"] == [row["test"]] and not evidence["fixed"]["failed"]
    return {"case": row["id"], "defects4j": PIN, "revisions": row["revisions"],
            "status": "reproduced" if reproduced else "not-reproduced",
            "evidence": evidence}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", help="One public development ID, e.g. Cli-5")
    parser.add_argument("--defects4j", required=True, type=Path, help="Prepared Defects4J Git root")
    parser.add_argument("--timeout", type=int, default=900, help="Seconds per command (default 900)")
    args = parser.parse_args(argv)
    try:
        require(args.timeout > 0, "Timeout must be positive.")
        row = public_case(args.case)
        report = replay(row, args.defects4j.resolve(strict=True), args.timeout)
    except (OSError, ValueError, TypeError, KeyError, csv.Error, subprocess.TimeoutExpired) as exc:
        print(json.dumps({"case": args.case, "status": "unassessed", "reason": str(exc)}))
        return 2
    print(json.dumps(report, indent=2))
    return 0 if report["status"] == "reproduced" else 1


if __name__ == "__main__":
    sys.exit(main())
