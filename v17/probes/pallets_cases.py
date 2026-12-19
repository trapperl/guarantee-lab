"""Five local Pallets reductions and two alternate path inputs."""
import io
import json
import os
import posixpath
from decimal import Decimal
from pathlib import Path


def stream(filename, decoded):
    name = os.fsdecode(filename) if decoded else filename
    return ("stdin", False) if name == "-" else ("file", True)


def folder(value, trim):
    try:
        if trim:
            value = value.rstrip("/\\")
        return posixpath.join("/srv/app", value)
    except AttributeError:
        return "AttributeError"


def run(packets):
    results = {}

    def probe(uid, prior, edit, example, pair, expected, scope):
        assert prior in packets[uid]["before"] and edit in packets[uid]["after"], uid
        assert pair == expected, uid
        results[uid] = dict(input=example, before=str(pair[0]), after=str(pair[1]), scope=scope)

    probe("P03", 'if filename == "-":', 'if os.fsdecode(filename) == "-":',
          "Path('-') in read mode", tuple(stream(Path("-"), flag) for flag in (False, True)),
          (("file", True), ("stdin", False)), "Stream selection and ownership, with a file called - assumed.")
    probe("P04", "self._static_folder = value", "value.rstrip(",
          "Path('static') on POSIX", tuple(folder(Path("static"), flag) for flag in (False, True)),
          ("/srv/app/static", "AttributeError"), "Folder setter and path join, before routing.")

    class NewInput(io.StringIO):
        def __next__(self):
            try:
                return super().__next__()
            except StopIteration as error:
                raise EOFError() from error

    def exhaust(cls):
        try:
            return list(cls("one\n"))
        except EOFError:
            return "EOFError"

    probe("P07", "text_input.readline()", "raise EOFError() from e", "list(stdin) with one line",
          (exhaust(io.StringIO), exhaust(NewInput)), (["one\n"], "EOFError"),
          "Ordinary iteration on an in-memory text stream using the changed exception rule.")
    value = Decimal("0.003")
    try:
        old = json.dumps(value)
    except TypeError:
        old = "TypeError"
    probe("P08", "isinstance(o, uuid.UUID)", "(decimal.Decimal, uuid.UUID)", "Decimal('0.003')",
          (old, json.dumps(str(value))), ("TypeError", '"0.003"'),
          "Standard JSON fallback compared with the new decimal-to-string dispatch.")

    def convert(errors):
        try:
            return int(None)
        except errors:
            return -1
        except TypeError:
            return "TypeError"

    probe("P19", "except ValueError:", "except (ValueError, TypeError):", "int conversion of None, default -1",
          (convert(ValueError), convert((ValueError, TypeError))), ("TypeError", -1),
          "Value conversion on a present key. No mapping lookup is simulated.")
    return results


def secondary():
    # Additional agent findings are outside the historical targets.
    literal = [stream(b"-", f) for f in (False, True)]
    root = [folder("/", f) for f in (False, True)]
    assert literal == [("file", True), ("stdin", False)]
    assert root == ["/", "/srv/app/"]
    return {"P03_bytes": literal, "P04_root": root}
