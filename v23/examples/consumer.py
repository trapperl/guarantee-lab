"""Trace a longer kiln hold into a studio's booking board using the installed package."""
from pathlib import Path

from guarantee_lab import Review, measure, plan_impact, impact_request, impact

fixture = Path(__file__).resolve().parents[1] / "fixtures" / "jade"
r = Review(fixture / "before", fixture / "after", "Extend the stoneware celadon hold by ten minutes")
target = dict(import_root=".", module="glazes", function="hold_minutes", args=["celadon"], kwargs={})
# The host approves this particular example and the bundled code.
packet = measure(r, dict(pin=r.pin, probes=[target]), trusted=True)
plan = plan_impact(r, packet)
path = next(p for p in plan["paths"] if p["side"] == "before" and
            p["entry"]["module"] == "studio" and p["entry"]["function"] == "unload_at")
for edge in path["edges"]:
    print(edge["caller"], "calls", edge["callee"], "at", edge["path"], edge["start"])

# Exercise the measured glaze, plus another glaze to test input matching.
calls = [dict(path["entry"], args=["08:30", finish], kwargs={}) for finish in ("celadon", "clear")]
request = impact_request(r, packet, 1, calls)
assert impact(r, packet, request)["status"] == "not_executed"
report = impact(r, packet, request, trusted=True)
assert [t["relation"] for t in report["rows"]] == ["matched_changed", "other_input"]
assert report["downstream"]["required"] == [1] and not report["releaseAuthorized"]
for trace, row in zip(report["rows"], report["downstream"]["rows"]):
    print(row["call"]["args"], trace["relation"], row["before"]["value"], "->", row["after"]["value"])
