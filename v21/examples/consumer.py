"""Find an edge case using the installed library and the bundled seats example."""
from pathlib import Path

from guarantee_lab import Review, callers, suggest, select_probes, measure, challenge

demo = Path(__file__).resolve().parents[2] / "v18" / "demo"
review = Review(demo / "before", demo / "after", "Simplify seat allocation")
assert callers(review, "reserve")["hits"]
plan = select_probes(review, suggest(review), [1, 2])
assert [p["args"] for p in plan["probes"]] == [[5, 3], [5, 7]]
assert measure(review, plan)["status"] == "not_executed"

# Only approve execution after inspecting these specific calls and fixture.
packet = measure(review, plan, trusted=True)
assert packet["required"] == []
proposal = challenge(review, packet, "The change keeps the same seat acceptance rule.")
followup = select_probes(review, proposal, [1])
assert followup["probes"][0]["args"] == [5, 5]
result = measure(review, followup, trusted=True)
row = result["rows"][0]
assert result["required"] == [1] and not result["releaseAuthorized"]
assert (row["before"]["value"], row["after"]["value"]) == (5, 0)
print("reserve(5, 5) changed from 5 to 0. A reviewer must decide whether this is intended.")
