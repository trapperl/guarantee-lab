"""Reduced CPython examples. No historical interpreter or source execution."""

from argparse import Namespace
from os.path import commonprefix


def run(packets):
    results = {}

    def record(case, prior, edit, example, old, new, expected, scope):
        assert prior in packets[case]["before"] and edit in packets[case]["after"], case
        assert (old, new) == expected, case
        results[case] = dict(input=example, before=str(old), after=str(new), scope=scope)

    arg, option, allow_abbrev = "++food", "++foodle", False
    match = arg.startswith("++") and option.startswith(arg)
    record("P01", "not arg_string.startswith('--')", "if self.allow_abbrev:",
           "++food with ++foodle defined, prefix_chars='+', allow_abbrev=False",
           match and (allow_abbrev or not arg.startswith("--")), match and allow_abbrev,
           (True, False), "Long-option candidate match after exact lookup fails.")

    old, new = Namespace(foo="a"), Namespace(foo="a")
    for key, value in vars(Namespace(foo="b")).items():
        setattr(old, key, value)
        if not hasattr(new, key):
            setattr(new, key, value)
    record("P13", "items():\n            setattr(namespace, key, value)",
           "if not hasattr(namespace, key):", "--foo a X --foo b", old.foo, new.foo,
           ("b", "a"), "Merge of two already parsed namespaces with explicit values.")

    # No file on disk or loader. getfile still supplies a name in the cache.
    source_file, name = None, "generated.py"
    cache = {name: "x=1"}
    try:
        if not source_file:
            raise IOError("source code not available")
        new_source = cache[source_file]
    except IOError:
        new_source = "IOError"
    record("P14", "getsourcefile(object) or getfile(object)", "raise IOError(",
           "Source stored only under generated.py in linecache",
           cache[source_file or name], new_source, ("x=1", "IOError"),
           "Python 2 lookup order modeled with a local cache and preset file results.")

    lines = ["  \ta", " \tb"]
    indents = [line[:line.index("\t") + 1] for line in lines]
    assert not any(a.startswith(b) for a, b in (indents, indents[::-1]))
    margin = commonprefix(indents)
    trimmed = [line.removeprefix(margin) for line in lines]
    record("P15", 'margin = ""', "margin = margin[:i]", repr("\n".join(lines)),
           repr("\n".join(lines)), repr("\n".join(trimmed)),
           (repr("  \ta\n \tb"), repr(" \ta\n\tb")),
           "Two mixed indents. commonprefix models the new first-mismatch loop.")

    class Descriptor:
        def __get__(self, obj, owner):
            return self

        def __delete__(self, obj):
            pass

    tp = type(Descriptor())
    previous = hasattr(tp, "__get__") and not hasattr(tp, "__set__")
    record("P18", 'and not hasattr(tp, "__set__")', 'and not hasattr(tp, "__delete__")',
           "Descriptor with __get__ and __delete__ only", previous,
           previous and not hasattr(tp, "__delete__"), (True, False),
           "Final method-descriptor predicate for an ordinary instance.")
    return results
