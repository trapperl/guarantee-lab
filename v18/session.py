"""A host-owned tool session. Pass only tools() and invoke() to the reviewer."""
from copy import deepcopy
from functools import partial
from inspect import signature

if __package__:
    from .callers import callers
    from .callgraph import trace_callers
    from .discover import dump, require
    from .discovery import challenge, suggest
    from .effects import _fresh, measure
    from .impact import impact, impact_request, plan_impact
    from .investigate import validate_probes
    from .navigation import definitions, files, grep
    from .obligations import contracts
    from .verification import verify_run
else:
    from callers import callers
    from callgraph import trace_callers
    from discover import dump, require
    from discovery import challenge, suggest
    from effects import _fresh, measure
    from impact import impact, impact_request, plan_impact
    from investigate import validate_probes
    from navigation import definitions, files, grep
    from obligations import contracts
    from verification import verify_run


def _packet(run):
    return run.get("downstream", run)


def _paths(review, module, function, import_root=".", depth=5, limit=20):
    target = dict(import_root=import_root, module=module, function=function, args=[], kwargs={})
    return trace_callers(review, target, depth=depth, limit=limit)


def _suggest(review, probes=None, limit=12):
    request = None if probes is None else dict(pin=review.pin, probes=probes)
    return suggest(review, request, limit=limit)


def _show(review, path, start, end, side="after"):
    item = review.excerpt(side, path, start, end)
    item["lines"] = [f"{i} {s}" for i,s in enumerate(item["lines"], start)]
    return item


class AgentSession:
    """One sequential investigation per immutable review. Never a sandbox.

    The host chooses the budget, execution policy and any previous records.
    Only pass records from your own trusted storage. Checksums bind records
    to a review but do not authenticate their author.
    """

    def __init__(self, review, *, trusted=False, budget=8, approve=None, records=()):
        require(type(trusted) is bool, "Set trust explicitly on the host")
        require(type(budget) is int and 0 <= budget <= 100, "Expected a budget from 0 to 100")
        require(approve is None or callable(approve), "Expected a host approval function")
        require(type(records) in (list, tuple) and len(records) <= budget, "Invalid session history")
        self._review = review
        self._trusted = trusted
        self._approve = approve
        self._remaining = budget
        self._runs = []
        for run in records:
            verify_run(review, self._runs, run)
            self._remaining -= len(_packet(run)["rows"])
            require(self._remaining >= 0, "Session exceeds the budget")
            self._runs.append(deepcopy(run))

    def records(self):
        """Export measurements for the host to save, verify or resume."""
        return deepcopy(self._runs)

    def _run(self, run):
        require(type(run) is int and 1 <= run <= len(self._runs), "Choose an existing run number")
        return self._runs[run-1]

    def _direct(self, run):
        result = self._run(run)
        require("downstream" not in result, "Select a direct probe run")
        return result

    def _status(self):
        return dict(pin=self._review.pin, remaining=self._remaining, execution=self._trusted,
                    runs=[dict(run=i, tool="impact" if "downstream" in r else "probe",
                               changed=list(_packet(r)["required"]), count=len(_packet(r)["rows"]))
                          for i,r in enumerate(self._runs, 1)], releaseAuthorized=False)

    def _plan(self, run, probe=1, depth=5, limit=20):
        return plan_impact(self._review, self._direct(run), probe, depth=depth, limit=limit)

    def _coverage(self, run, probe=1, depth=5, limit=50):
        """Join candidate entry points with attempts for this measured input only."""
        plan = self._plan(run, probe, depth, limit)
        entries = {}

        def entry(call):
            address = {k:call[k] for k in ("import_root", "module", "function")}
            return entries.setdefault(dump(address), dict(entry=address, sides=[], attempts=[]))

        for path in plan["paths"]:
            entry(path["entry"])["sides"].append(path["side"])
        for number, report in enumerate(self._runs, 1):
            if ("downstream" not in report or report["measurement"] != plan["measurement"]
                    or report["probe"] != probe):
                continue
            for row, trace in zip(report["downstream"]["rows"], report["rows"]):
                entry(row["call"])["attempts"].append(dict(
                    run=number, row=row["probe"], relation=trace["relation"]))
        rows = list(entries.values())
        untried = [row["entry"] for row in rows if not row["attempts"]]
        return dict(pin=plan["pin"], measurement=plan["measurement"], probe=probe,
                    depth=depth, limit=limit, truncated=plan["truncated"],
                    unparsed_count=plan["unparsed_count"], rows=rows, untried=untried,
                    remaining=self._remaining, releaseAuthorized=False,
                    limits="Static candidates can be missing or spurious. An attempt covers only its input.")

    def _contracts(self, run, limit=12):
        return contracts(self._review, _packet(self._run(run)), limit=limit)

    def _challenge(self, run, hypothesis, limit=12):
        return challenge(self._review, _packet(self._run(run)), hypothesis, limit=limit)

    def _probe(self, probes):
        validate_probes(probes)
        return self._execute(dict(pin=self._review.pin, probes=probes))

    def _impact(self, run, probe, probes):
        packet = self._direct(run)
        return self._execute(impact_request(self._review, packet, probe, probes), packet)

    def _execute(self, request, packet=None):
        require(self._trusted, "Host approval required to run code")
        cost = len(request["probes"])
        require(cost <= self._remaining, "Insufficient remaining calls")
        tool = "probe" if packet is None else "impact"
        if self._approve is not None:
            require(self._approve(tool, deepcopy(request)) is True, "Request declined by host")
        if packet is None:
            result = measure(self._review, request, trusted=True)
        else:
            result = impact(self._review, packet, request, trusted=True)
        # Charge recorded measurements, including unknowns, consistently on resume.
        self._remaining -= cost
        self._runs.append(result)
        return dict(run=len(self._runs), remaining=self._remaining, result=result)

    def _catalog(self):
        # Pre-bind only host-owned objects. Do not expose dynamic attribute access.
        def bound(fn):
            return partial(fn, self._review)

        return {
            "brief": (self._review.brief, "Change title, partial diff and source leads"),
            "files": (bound(files), "List snapshot files and line counts, including unchanged files"),
            "definitions": (bound(definitions), "Find definitions, signatures and import hints"),
            "grep": (bound(grep), "Search a revision or file for literal text, ignoring case"),
            "show": (bound(_show), "Read 1 to 80 numbered lines inclusive"),
            "callers": (bound(callers), "Look up a function name, aliases and literal uses"),
            "paths": (bound(_paths), "Find possible public callers up to five hops away"),
            "suggest": (bound(_suggest), "Propose inputs from source or supplied probes"),
            "plan": (self._plan, "Find caller paths and examples for a changed direct probe"),
            "coverage": (self._coverage, "See attempted and untried callers for a changed direct probe"),
            "challenge": (self._challenge, "Suggest follow-ups for a provisional hypothesis"),
            "contracts": (self._contracts, "Find documentation, tests and obligations for changes"),
            "status": (self._status, "Remaining call budget and run numbers"),
            "result": (self._run, "Read a previous measurement or impact report"),
            "probe": (self._probe, "Measure one to six public calls on both revisions"),
            "impact": (self._impact, "Trace callers against a changed direct probe"),
        }

    def tools(self):
        """A JSON-compatible catalog with keyword signatures and execution flags."""
        return dict(tools={name:dict(arguments=str(signature(fn)), description=doc,
                                     executes=name in ("probe", "impact"))
                           for name,(fn,doc) in self._catalog().items()},
                    probe_shape=dict(import_root=".", module="shop", function="total", args=[1], kwargs={}),
                    **self._status())

    def invoke(self, name, arguments=None):
        """Dispatch a named tool with a JSON object. Host options are never tool arguments."""
        catalog = self._catalog()
        require(type(name) is str and name in catalog, "Unknown tool")
        args = {} if arguments is None else arguments
        require(type(args) is dict and all(type(k) is str for k in args), "Expected keyword arguments")
        try:
            require(len(dump(args)) <= 262144, "Request too large")
            args = deepcopy(args)
        except (TypeError, RecursionError) as error:
            raise ValueError("Expected JSON arguments") from error
        fn = catalog[name][0]
        try:
            signature(fn).bind(**args)
        except TypeError as error:
            raise ValueError(f"{name}{signature(fn)}: {error}") from None
        _fresh(self._review)
        return deepcopy(fn(**args))
