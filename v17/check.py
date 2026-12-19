"""Static Python change triage and evidence checks. No project code is run."""
import difflib
import re

# Deliberately small, interpretable baseline. A changed branch or return policy
# merits inspection. It is not evidence that the change is accidental.
RISK = re.compile(r"^(?:(?:if|elif|else|except|case|assert|raise|return|yield)\b|.*(?:\bis (?:not )?None\b|\bisinstance\(|\bhasattr\(|\bgetattr\())")


def changed(case):
    def lines(side):
        return [s.strip() for s in case[side].splitlines()
                if s.strip() and not s.strip().startswith(("#", "..."))]
    left, right = lines("before"), lines("after")
    delta = difflib.SequenceMatcher(None, left, right, autojunk=False)
    return [s for op, a, b, c, d in delta.get_opcodes() if op != "equal"
            for s in left[a:b] + right[c:d]]


def risk(case):
    return [line for line in changed(case) if RISK.match(line)]


def check(case, finding):
    """A flag must point to an actual edit and predict a behavior change."""
    if finding["verdict"] != "flag":
        return finding["verdict"]
    if (not all(finding[k].strip() for k in ("input", "old", "new", "reason"))
            or finding["old"].strip() == finding["new"].strip()
            or finding["quote"].strip() not in changed(case)):
        return "unsure"
    return "flag"
