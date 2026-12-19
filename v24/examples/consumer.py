"""One bounded session against the bundled lighting fixture. Run after installation."""
from pathlib import Path

from guarantee_lab import AgentSession, Review, verify_impact

fixture = Path(__file__).resolve().parents[1] / "fixtures" / "elm"
review = Review(fixture / "before", fixture / "after", "Update DMX footprints for the new fixture firmware")
leaf = dict(import_root=".", module="profiles", function="channel_count",
            args=["spot", "extended"], kwargs={})
rig = dict(import_root=".", module="patch", args=[["S2", "W1"], "tour"], kwargs={})
approved = {"probe":[leaf], "impact":[dict(rig, function=f) for f in ("bank_count", "addresses")]}


def allow(tool, request):
    # Restrict the demo to these exact inputs. This fixture only uses strings and lists.
    return request["pin"] == review.pin and request["probes"] == approved[tool]


session = AgentSession(review, trusted=True, approve=allow, budget=3)
print(session.invoke("brief")["changed"])
assert session.tools()["tools"]["probe"]["executes"]
direct = session.invoke("probe", {"probes":[leaf]})
plan = session.invoke("plan", {"run":direct["run"]})
open_calls = session.invoke("coverage", {"run":1})["untried"]
assert len(open_calls) == 3
candidates = {p["entry"]["function"] for p in plan["paths"]}
assert {"bank_count", "addresses"} <= candidates
batch = session.invoke("impact", dict(run=direct["run"], probe=1, probes=approved["impact"]))
report = batch["result"]
verify_impact(review, direct["result"], report)
assert batch["remaining"] == 0
assert [row["relation"] for row in report["rows"]] == ["matched_same", "matched_changed"]
for measurement, trace in zip(report["downstream"]["rows"], report["rows"]):
    print(measurement["call"]["function"], trace["relation"],
          measurement["before"]["value"], "->", measurement["after"]["value"])
untried = session.invoke("coverage", {"run":1})["untried"]
assert [entry["function"] for entry in untried] == ["house_capacity"]
print("Still untested", untried)
restored = AgentSession(review, budget=3, records=session.records())
assert restored.invoke("result", {"run":2}) == report
assert not restored.tools()["execution"]
