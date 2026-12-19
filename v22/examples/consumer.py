"""A requested sorting change can still break the dispatch desk."""
from pathlib import Path

from guarantee_lab import Review, measure, contracts, assess_contracts

fixture = Path(__file__).resolve().parents[1] / "fixtures" / "alder"
r = Review(fixture / "before", fixture / "after", "Sort tied maintenance requests by ascending room number")
tickets = [{"number":"M31", "room":218, "priority":2}, {"number":"M32", "room":104, "priority":2}]
call = dict(import_root=".", module="workorders", function="dispatch_order", args=[tickets], kwargs={})
request = dict(pin=r.pin, probes=[call])
assert measure(r, request)["status"] == "not_executed"
# This host approves just this call on the inspected bundled fixture.
packet = measure(r, request, trusted=True)
leads = contracts(r, packet)["items"][0]["leads"]
assert any(x["path"] == "duty.py" and x["kind"] == "caller" for x in leads)
for lead in leads:
    print(lead["kind"], lead["side"], lead["path"], lead["start"], lead["end"])


def view(label, reason, side, path, start, end):
    return dict(label=label, reason=reason, evidence=[dict(side=side, path=path, start=start, end=end)])


# A reviewer inspects the original sources and supplies these judgments.
decision = dict(
    probe=1,
    documentation=view("prior", "The earlier request gets the only technician on a tie.",
                       "before", "README.md", 6, 8),
    goal=view("aligned", "Sorting ties by room puts 104 before 218 as requested.",
              "after", "workorders.py", 4, 8),
    compatibility=view("break", "The duty desk takes queue[0], so M32 displaces the earlier M31.",
                       "before", "duty.py", 4, 8))
response = dict(measurement=packet["measurement"], decisions=[decision])
report = assess_contracts(r, packet, response)
assert report["tensions"] == [1] and report["needs_review"] and not report["releaseAuthorized"]
print("The new order meets the goal and breaks the desk's allocation rule.")
