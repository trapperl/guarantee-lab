"""Check stored host measurements and traces without sources or execution.

Digests and consistency checks detect drift. Authenticity still depends on the
host retaining the original records.
"""
from pathlib import PurePosixPath, PureWindowsPath

if __package__:
    from .discover import digest, dump, require
    from .effects import _fields, _verify
    from .impact import _relation
    from .runner import MAX_FRAMES, _encode, _request, _trace_request
else:
    from discover import digest, dump, require
    from effects import _fields, _verify
    from impact import _relation
    from runner import MAX_FRAMES, _encode, _request, _trace_request


def _measurement(review, packet):
    # _verify reconstructs the packet and compares canonical JSON. Tuples
    # serialize like arrays, so check the type of the index list as well.
    require(type(packet) is dict and type(packet.get("required")) is list and
            all(type(i) is int for i in packet["required"]), "Invalid changed probe list")
    try:
        _verify(review, packet)
    except (TypeError, RecursionError) as error:
        raise ValueError("Invalid measurement data") from error


def _frame(frame, root):
    _fields(frame, ("path", "function", "line"))
    path, name, line = frame["path"], frame["function"], frame["line"]
    require(type(path) is str and path.strip() and path.isprintable() and
            "\\" not in path and not PureWindowsPath(path).drive, "Invalid frame path")
    relative, base = PurePosixPath(path), PurePosixPath(root)
    require(relative.as_posix() == path and ".." not in relative.parts and
            relative != base and relative.is_relative_to(base), "Frame outside import root")
    # Aliases and re-exports can give the implementation a different name
    # from the public probe. Intermediate frames can include e.g. <genexpr>.
    require(type(name) is str and name.strip() and name.isprintable() and
            name != "<module>", "Invalid frame function")
    require(type(line) is int and line > 0, "Invalid frame line")


def _trace(trace, observation, call, target):
    _fields(trace, ("status", "hits", "matched", "frames"))
    hits, matched, frames = trace["hits"], trace["matched"], trace["frames"]
    require(type(hits) is type(matched) is int and 0 <= matched <= hits, "Invalid entry counts")
    require(type(frames) is list and (2 <= len(frames) <= MAX_FRAMES if hits else not frames),
            "Invalid trace stack")
    if trace["status"] == "unknown":
        require(hits == 0, "Unknown trace cannot report entries")
        return
    require(observation["kind"] != "unknown", "Unobserved result cannot have a known trace")
    expected = "matched" if matched else "other_input" if hits else "not_reached"
    require(trace["status"] == expected, "Inconsistent trace status")
    for frame in frames:
        _frame(frame, target["import_root"])
    # A known trace must have fit the worker's combined message limits.
    _trace_request(call, target)
    _encode(dict(observation=observation, trace=trace))


def verify_impact(review, packet, report):
    """Validate an executed impact report against a direct measurement and review pin."""
    _measurement(review, packet)
    _fields(report, ("version", "pin", "measurement", "probe", "target", "status",
                     "downstream", "rows", "releaseAuthorized", "fingerprint"))
    require(report["version"] == "0.23" and report["status"] == "measured" and
            report["releaseAuthorized"] is False, "Expected a measured impact report")
    require(report["pin"] == review.pin and report["measurement"] == packet["measurement"],
            "Impact refers to another measurement or review")
    probe, target = report["probe"], report["target"]
    require(type(probe) is int and probe in packet["required"], "Expected a changed target probe")
    _request(target)
    require(dump(target) == dump(packet["rows"][probe-1]["call"]), "Impact target mismatch")

    downstream = report["downstream"]
    _measurement(review, downstream)
    rows = report["rows"]
    require(type(rows) is list and len(rows) == len(downstream["rows"]), "Missing or extra traces")
    for trace, row in zip(rows, downstream["rows"]):
        _fields(trace, ("probe", "relation", "before", "after"))
        require(type(trace["probe"]) is int and trace["probe"] == row["probe"],
                "Incorrect trace probe order")
        call = row["call"]
        require(call["import_root"] == target["import_root"] and
                (call["module"], call["function"]) != (target["module"], target["function"]),
                "Invalid downstream caller")
        for side in ("before", "after"):
            _trace(trace[side], row[side], call, target)
        require(trace["relation"] == _relation(row["comparison"], trace["before"], trace["after"]),
                "Incorrect trace relation")
    require(report["fingerprint"] == digest({k:v for k,v in report.items() if k != "fingerprint"}),
            "Impact fingerprint mismatch")


def verify_run(review, previous, run):
    """Validate the next record after a list of previously verified runs.

    Only earlier direct measurements can serve as impact targets. A report's
    downstream packet does not become a direct measurement by inclusion.
    """
    require(type(previous) is list and type(run) is dict, "Invalid run or history")
    if "downstream" not in run:
        return _measurement(review, run)
    for packet in previous:
        if (type(packet) is dict and "downstream" not in packet
                and packet.get("measurement") == run.get("measurement")):
            return verify_impact(review, packet, run)
    raise ValueError("Impact requires an earlier direct measurement")
