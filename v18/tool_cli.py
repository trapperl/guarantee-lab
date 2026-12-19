"""Serve one agent investigation over JSON lines. The default is read-only."""
import argparse
import json
from pathlib import Path
import sys

if __package__:
    from .discover import Review, require
    from .investigate import unique
    from .session import AgentSession
else:
    from discover import Review, require
    from investigate import unique
    from session import AgentSession

MAX_LINE = 262144


def serve(session, source, dest):
    """One request per line, preserving input order and the session's call budget."""
    while line := source.readline(MAX_LINE+1):
        try:
            if len(line) > MAX_LINE:
                while line and not line.endswith("\n"):
                    line = source.readline(MAX_LINE+1)
                raise ValueError("Request too large")
            item = json.loads(line, object_pairs_hook=unique)
            require(type(item) is dict and item.keys() in ({"tool"}, {"tool", "arguments"})
                    and type(item.get("arguments", {})) is dict,
                    "Expected tool and optional arguments object")
            args = item.get("arguments", {})
            if item["tool"] == "tools":
                require(not args, "tools takes no arguments")
                result = session.tools()
            else:
                result = session.invoke(item["tool"], args)
            response = dict(ok=True, result=result)
        except (OSError, ValueError, TypeError, KeyError, RecursionError) as error:
            response = dict(ok=False, error=str(error)[:400])
        print(json.dumps(response, allow_nan=False, separators=(",", ":")), file=dest, flush=True)


def cli():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--intent", required=True)
    parser.add_argument("--budget", type=int, default=8, help="Individual inputs across all execution requests")
    parser.add_argument("--trust-code", action="store_true",
                        help="Allow all valid calls in this session to run with host access. No sandbox.")
    options = parser.parse_args()
    try:
        review = Review(options.before, options.after, options.intent)
        session = AgentSession(review, budget=options.budget, trusted=options.trust_code)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    serve(session, sys.stdin, sys.stdout)


if __name__ == "__main__":
    cli()
