"""Run with an installed guarantee-lab wheel and the bundled demo only."""
import json
from pathlib import Path
from guarantee_lab import Review, check, validate

demo = Path(__file__).resolve().parents[2] / "v18" / "demo"
review = Review(demo / "before", demo / "after", "Simplify seat allocation")
plan = json.loads((demo / "plan.json").read_text())
assert review.brief()["pin"] == plan["pin"]
assert review.search("reserve")["total"] > 0
assert validate(review, plan)
assert check(review, plan)["status"] == "not_executed"

# This example explicitly trusts the repository's small seat demo.
report = check(review, plan, trusted=True)
assert [row["comparison"] for row in report["observations"]] == ["changed", "same", "same"]
assert report["releaseAuthorized"] is False
print(json.dumps(report["observations"][0], indent=2))
