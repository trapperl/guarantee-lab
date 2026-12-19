"""Small Sphinx control-flow models. No imports from Sphinx or source execution."""
import re


def _restify(source):
    cls = "str"
    if "elif isinstance(cls, str):" in source and isinstance(cls, str):
        return cls
    return repr(cls)  # Existing fallback supplied by the packet.


def _parse(source):
    matched = None
    try:
        if "assert matched is not None" in source:
            assert matched is not None
        matched.groups()
    except AttributeError:
        return "warn and return False"
    except AssertionError:
        return "AssertionError"


def _build(source):
    updated_docnames = []
    guarded = source.index("if updated_docnames:") < source.index("with open(")
    writes = 0
    if not guarded or updated_docnames:
        writes += 1
    return f"{writes} environment writes"


def _toc(source):
    toctree = None
    if "if toctree is not None:" not in source or toctree is not None:
        try:
            toctree.traverse()
        except AttributeError:
            return "AttributeError"
    return "empty fragment"


def _module(source):
    children = ["title"] + re.findall(r"ret\.append\((target|inode)\)", source)
    assert len(children) == 3
    return "ID on section" if children[1] == "target" else "ID on target"


def run(packets):
    if not __debug__:
        raise RuntimeError("Sphinx probes require Python assertions enabled.")
    results = {}

    def probe(uid, model, scenario, expected, anchor, scope):
        versions = [packets[uid][side] for side in ("before", "after")]
        assert all(anchor in src for src in versions), uid
        before, after = map(model, versions)
        assert (before, after) == expected, uid
        results[uid] = dict(input=scenario, before=before, after=after, scope=scope)

    probe("P10", _restify, 'restify("str")', ("'str'", "str"),
          "elif cls in INVALID_BUILTIN_CLASSES:",
          "Models string dispatch and assumes the documented repr fallback.")
    probe("P11", _parse, "Invalid signature with no regex match",
          ("warn and return False", "AssertionError"), "matched.groups()",
          "Exercises the exception path with assertions enabled. Assumes a failed match.")
    probe("P16", _build, "Incremental build with no changes or requested targets",
          ("0 environment writes", "1 environment writes"), "pickle.dump(self.env",
          "Counts entry into the write block. No disk access or measurement of rebuilds.")
    probe("P17", _toc, "Local table of contents is None",
          ("AttributeError", "empty fragment"), "self.fix_refuris(toctree)",
          "Models traversal as a method call and uses the stated empty rendering.")
    probe("P20", _module, "Indexed module directly after a section title",
          ("ID on section", "ID on target"), "ret.append(target)",
          "Uses the two append calls and the original transform's child-1 rule.")
    return results
