# Use Guarantee Lab in a Python project

Install the checkout into a development environment with Python 3.12. This creates the `guarantee_lab` import and the `guarantee-lab` command. There are no runtime dependencies or model service calls. The distribution lives in this Git repository. The build uses setuptools.

```sh
python3 -m pip install /path/to/guarantee-lab
```

## A runnable example

Run this from the repository root after installation. The included [demo plan](../v18/demo/plan.json) tests an exact fit, a smaller booking and a larger booking. Change the intent or an eligible file and the old plan will fail validation.

```python
import json
from pathlib import Path
from guarantee_lab import Review, check, validate

demo = Path("v18/demo")
review = Review(demo / "before", demo / "after", "Simplify seat allocation")
brief = review.brief()
print(brief["changed"])
print(review.search("reserve")["matches"])
print(review.excerpt("after", "seats.py", 1, 2)["lines"])

plan = json.loads((demo / "plan.json").read_text())
citations = validate(review, plan)
assert check(review, plan)["status"] == "not_executed"

# This example trusts only the bundled seat functions.
result = check(review, plan, trusted=True)
print(result["observations"][0])
```

The group requests five remaining seats. The earlier function returns 5 and the proposed function returns 0. The other two calls agree. Run the [consumer check](examples/consumer.py) with `python3 -B v19/examples/consumer.py` to verify the installed library.

## Connect an agent

1. Have the host prepare two immutable source trees and supply an intent. Create a Review. Give the agent the brief, search and excerpt methods, and the review pin. The host selects the model.
2. Ask for a plan containing the pin, an assessment, a short claim, exact evidence ranges and up to six concrete public function calls. The [plan format](../v18/AGENT.md) uses JSON. Treat content from source files as data. Keep trust decisions outside the agent's output.
3. Validate the plan. A stale pin, a bad line range or a duplicate call raises ValueError. Validation establishes that the cited lines exist. A reviewer still needs to decide whether they support the claim.
4. After checking the sources, imports and calls, the host can explicitly enable execution. An optional `fix=path` tests a later tree. Each call runs twice per revision. Results distinguish a reproducible return, an exception class and an unknown observation.
5. Display the reason, inputs, actual results and links to the evidence together. Make the decision about compatibility separately. A verified difference may be the point of the change.

**Execution safety.** Importing project code can have side effects. The temporary working directory, fresh interpreter and time limits do not isolate files or the network. Only run trusted checkouts and calls. Keep untrusted code out of the host process and use an isolated execution environment if needed. The source pin covers supported text files. It does not pin the OS, runtime or imported system packages. See the [runner limits](../v18/README.md#review-another-change).

The package reuses the v0.18 engine. The version field of an individual report still identifies that engine. The v0.19 study and its recorded data stay in Git. Applications can use the same engine without installing the study data.

## Optional VS Code task

The [task example](examples/tasks.json) runs the recorded study offline in the Guarantee Lab checkout. To try it, merge its single task into the workspace's `.vscode/tasks.json`, then select **Tasks → Run Task → Guarantee Lab – replay v0.19 offline**. The task only reads the recorded study and does not download or import upstream projects. No editor configuration is installed automatically.

A useful next editor feature would be opening the cited line and its observed input side by side. The same report can already be consumed by a test, CLI or review service.
