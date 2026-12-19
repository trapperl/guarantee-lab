"""Use the installed package to evaluate the bundled timer fixture."""
import json
from pathlib import Path

from guarantee_lab import Review, assess, measure

here = Path(__file__).resolve().parent
source = here.parent / "fixtures" / "petal"
review = Review(source / "before", source / "after", "Accept minute strings for irrigation timers")
request = json.loads((here / "request.json").read_text())
assert measure(review, request)["status"] == "not_executed"

# The host explicitly approves these calls on this small fixture.
packet = measure(review, request, trusted=True)
assert packet["required"] == [1, 4, 5]

# In an integration, send the packet to a reviewer and keep the original here.
response = json.loads((here / "decisions.json").read_text())
report = assess(review, packet, response)
assert report["mixed"] and report["needs_review"]
assert not report["releaseAuthorized"]
assert [row["verdict"] for row in report["rows"]] == [
    "intended", "same", "same", "regression", "intended"]
for row in report["rows"]:
    print(row["probe"], row["verdict"], row["reason"] or "")
